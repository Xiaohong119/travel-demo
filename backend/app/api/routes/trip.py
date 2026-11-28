# 行程与清单接口（PRD 5.3/5.4：保存/明细/结束旅行/清单自定义分组）
from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select

from ...agents.trip_planner_agent import build_diary_template
from ...prompts import DIARY_SYSTEM
from ...database import SessionLocal
from ...models import (ChecklistAddIn, ChecklistEditIn, ChecklistGroupRenameIn,
                       ChecklistItem, Expense, ItineraryItem, Trip, TripDetailOut,
                       TripItemIn, TripSaveRequest, TripSummaryOut)
from ...services.llm_service import gateway

router = APIRouter()

@router.get("/checklists")
def get_checklists(trip_id: int):
    with SessionLocal() as db:
        rows = db.scalars(
            select(ChecklistItem)
            .where(ChecklistItem.trip_id == trip_id, ChecklistItem.deleted.is_(False))
            .order_by(ChecklistItem.category, ChecklistItem.id)
        ).all()
        return {"ok": True, "items": [
            {"id": c.id, "category": c.category, "title": c.title,
             "checked": c.checked, "remind_days": c.remind_days} for c in rows
        ]}


@router.put("/checklists/{item_id}/toggle")
def toggle_checklist(item_id: int):
    with SessionLocal() as db:
        c = db.scalar(select(ChecklistItem).where(ChecklistItem.id == item_id))
        if not c:
            raise HTTPException(404, "清单项不存在")
        c.checked = not c.checked
        db.commit()
        return {"ok": True, "id": c.id, "checked": c.checked}


@router.post("/checklists")
def add_checklist(req: ChecklistAddIn):
    """清单新增：用户自定义条目（首页/清单页＋号入口）"""
    title = req.title.strip()
    if not title:
        raise HTTPException(400, "标题不能为空")
    with SessionLocal() as db:
        t = db.scalar(select(Trip).where(Trip.id == req.trip_id, Trip.deleted.is_(False)))
        if not t:
            raise HTTPException(404, "行程不存在")
        c = ChecklistItem(trip_id=req.trip_id, category=req.category, title=title,
                          remind_days=max(0, min(30, req.remind_days)))
        db.add(c)
        db.commit()
        return {"ok": True, "id": c.id, "category": c.category, "title": c.title,
                "checked": False, "remind_days": c.remind_days}


@router.put("/checklists/{item_id}")
def edit_checklist(item_id: int, req: ChecklistEditIn):
    """清单改名：编辑态行内修改标题"""
    title = req.title.strip()
    if not title:
        raise HTTPException(400, "标题不能为空")
    with SessionLocal() as db:
        c = db.scalar(select(ChecklistItem).where(
            ChecklistItem.id == item_id, ChecklistItem.deleted.is_(False)))
        if not c:
            raise HTTPException(404, "清单项不存在")
        c.title = title
        db.commit()
        return {"ok": True, "id": c.id, "title": c.title}


@router.delete("/checklists/{item_id}")
def delete_checklist(item_id: int):
    """清单删除（软删除）：编辑态删除按钮入口"""
    with SessionLocal() as db:
        c = db.scalar(select(ChecklistItem).where(
            ChecklistItem.id == item_id, ChecklistItem.deleted.is_(False)))
        if not c:
            raise HTTPException(404, "清单项不存在")
        c.deleted = True
        db.commit()
        return {"ok": True, "id": item_id}


@router.put("/trips/{trip_id}/checklist-groups")
def rename_checklist_group(trip_id: int, req: ChecklistGroupRenameIn):
    """清单分组改名：该分组下全部条目的分类同步更新（分组名即分类名，支持自定义）"""
    from_name = req.from_name.strip()
    to_name = req.to_name.strip()
    if not to_name:
        raise HTTPException(400, "新分组名不能为空")
    # 旧分类可能是历史键（prep/plan/shopping），由前端先把显示名归一后再传入
    with SessionLocal() as db:
        rows = db.scalars(select(ChecklistItem).where(
            ChecklistItem.trip_id == trip_id, ChecklistItem.deleted.is_(False),
            ChecklistItem.category == from_name)).all()
        if not rows:
            raise HTTPException(404, "分组不存在")
        for c in rows:
            c.category = to_name
        db.commit()
        return {"ok": True, "updated": len(rows), "group": to_name}


@router.post("/trips")
def save_trip(req: TripSaveRequest):
    """保存行程为正式行程，并按PRD 5.3自动产出行前准备/行程安排/购物清单"""
    with SessionLocal() as db:
        trip = Trip(
            title=f"{req.destination}{req.days}日游",
            destination=req.destination,
            start_date=req.start_date,
            days=req.days,
            companions=req.companions,
            total_budget=req.total_budget,
            total_est_cost=req.total_est_cost,
            source=req.source,
        )
        db.add(trip)
        db.flush()

        for day in req.plan:
            for it in day.items:
                db.add(ItineraryItem(
                    trip_id=trip.id,
                    day_index=day.day_index,
                    time_slot=it.time_slot,
                    title=it.title,
                    type=it.type,
                    poi_id=it.poi_id,
                    lng=it.lng or 0,
                    lat=it.lat or 0,
                    est_cost=it.est_cost,
                    transport=it.transport,
                    note=it.note,
                ))

        # 自动清单（规则生成，AI清单生成的降级路径）
        prep = ["身份证/护照等证件", "充电器与充电宝", "常备药品"]
        if req.companions == "家庭":
            prep.append("老人常备药（降压/肠胃）")
        for t in prep:
            db.add(ChecklistItem(trip_id=trip.id, category="prep", title=t))
        for day in req.plan:
            for it in day.items:
                if it.type == "sight":
                    remind = 3 if "熊猫" in it.title else 0
                    db.add(ChecklistItem(trip_id=trip.id, category="plan",
                                         title=f"D{day.day_index} {it.title}", remind_days=remind))
        db.add(ChecklistItem(trip_id=trip.id, category="shopping", title="伴手礼备忘"))

        db.commit()
        return {"ok": True, "trip_id": trip.id, "title": trip.title}


@router.get("/trips", response_model=list[TripSummaryOut])
def list_trips():
    with SessionLocal() as db:
        trips = db.scalars(
            select(Trip).where(Trip.deleted.is_(False)).order_by(Trip.id.desc())
        ).all()
        out = []
        for t in trips:
            spent = db.scalar(
                select(func.coalesce(func.sum(Expense.amount_cny), 0))
                .where(Expense.trip_id == t.id, Expense.deleted.is_(False))
            ) or 0
            out.append(TripSummaryOut(
                id=t.id, title=t.title, destination=t.destination,
                start_date=t.start_date, days=t.days, companions=t.companions,
                status=t.status, total_budget=t.total_budget,
                total_est_cost=t.total_est_cost, spent_cny=spent,
            ))
        return out


@router.get("/trips/{trip_id}", response_model=TripDetailOut)
def trip_detail(trip_id: int):
    with SessionLocal() as db:
        t = db.scalar(select(Trip).where(Trip.id == trip_id, Trip.deleted.is_(False)))
        if not t:
            raise HTTPException(404, "行程不存在")
        items = db.scalars(
            select(ItineraryItem)
            .where(ItineraryItem.trip_id == trip_id, ItineraryItem.deleted.is_(False))
            .order_by(ItineraryItem.day_index, ItineraryItem.id)
        ).all()
        checklist = db.scalars(
            select(ChecklistItem)
            .where(ChecklistItem.trip_id == trip_id, ChecklistItem.deleted.is_(False))
            .order_by(ChecklistItem.id)
        ).all()
        spent = db.scalar(
            select(func.coalesce(func.sum(Expense.amount_cny), 0))
            .where(Expense.trip_id == trip_id, Expense.deleted.is_(False))
        ) or 0
        return TripDetailOut(
            id=t.id, title=t.title, destination=t.destination,
            start_date=t.start_date, days=t.days, companions=t.companions,
            status=t.status, total_budget=t.total_budget,
            total_est_cost=t.total_est_cost, spent_cny=spent,
            diary_text=t.diary_text,
            items=[{"day_index": i.day_index, "time_slot": i.time_slot, "title": i.title,
                    "type": i.type, "est_cost": i.est_cost, "transport": i.transport,
                    "note": i.note, "lng": i.lng, "lat": i.lat} for i in items],
            checklist=[{"id": c.id, "category": c.category, "title": c.title,
                        "checked": c.checked, "remind_days": c.remind_days} for c in checklist],
        )


@router.post("/trips/{trip_id}/finish")
async def finish_trip(trip_id: int):
    """结束旅行：生成AI旅行日记草稿（降级模板），标记finished（PRD 5.5）"""
    with SessionLocal() as db:
        t = db.scalar(select(Trip).where(Trip.id == trip_id))
        if not t:
            raise HTTPException(404, "行程不存在")

        rows = db.execute(
            select(Expense.category, func.sum(Expense.amount_cny))
            .where(Expense.trip_id == trip_id, Expense.deleted.is_(False))
            .group_by(Expense.category)
        ).all()
        category_sums = {c: s or 0 for c, s in rows}

        diary = ""
        if gateway.available:
            sight_titles = [r[0] for r in db.execute(
                select(ItineraryItem.title).where(
                    ItineraryItem.trip_id == trip_id, ItineraryItem.type == "sight")
            ).all()]
            summary = (f"目的地：{t.destination}，{t.days}天，同行人：{t.companions}。"
                       f"去过：{'、'.join(sight_titles[:8])}。"
                       f"消费：{category_sums or '无记录'}。")
            resp = await gateway.chat(
                messages=[
                    {"role": "system", "content": DIARY_SYSTEM},
                    {"role": "user", "content": summary},
                ],
                timeout=25.0,
            )
            if resp["ok"]:
                diary = resp["content"].strip()
        if not diary:
            diary = build_diary_template(t.title, t.destination, t.days, category_sums)

        t.diary_text = diary
        t.status = "finished"
        db.commit()
        return {"ok": True, "status": "finished", "diary_text": diary}


@router.post("/trips/{trip_id}/items")
def add_trip_item(trip_id: int, req: TripItemIn):
    """选点直接加入行程（发现页+选点）：写入行程明细，地图路线/清单联动"""
    with SessionLocal() as db:
        t = db.scalar(select(Trip).where(Trip.id == trip_id, Trip.deleted.is_(False)))
        if not t:
            raise HTTPException(404, "行程不存在")
        if req.day_index > t.days:
            raise HTTPException(400, f"该行程共{t.days}天，无法加入第{req.day_index}天")
        item = ItineraryItem(
            trip_id=trip_id, day_index=req.day_index, time_slot=req.time_slot,
            title=req.title, type=req.type if req.type in ("sight", "meal", "hotel") else "sight",
            lng=req.lng, lat=req.lat, est_cost=req.est_cost,
        )
        db.add(item)
        db.commit()
        return {"ok": True, "item_id": item.id, "trip_id": trip_id,
                "day_index": item.day_index, "time_slot": item.time_slot, "title": item.title}
