# 记账接口（PRD 5.2：快捷记账/币种折算/小票识别/软删除）
import base64
from typing import Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from sqlalchemy import select

from ...database import SessionLocal
from ...models import Expense, ExpenseIn, ItineraryItem, PhotoSuggestion, Trip
from ...prompts import RECEIPT_SYSTEM
from ...safety import check_text
from ...seed_pois import DEMO_RATES
from ...services.llm_service import gateway

router = APIRouter()

@router.post("/expenses")
def add_expense(req: ExpenseIn):
    """快捷记账（PRD 5.2.1）：币种折算+自动关联当前行程最近景点"""
    passed, reason = check_text(req.note + req.merchant)
    if not passed:
        raise HTTPException(400, reason)
    with SessionLocal() as db:
        if req.trip_id is not None:
            t = db.scalar(select(Trip).where(Trip.id == req.trip_id))
            if not t:
                raise HTTPException(404, "行程不存在")
        rate = DEMO_RATES.get(req.currency)
        if rate is None:
            raise HTTPException(400, f"暂不支持的币种：{req.currency}（演示汇率表：{list(DEMO_RATES)}）")
        # 自动关联：该行程最后一个景点标签（EXP-04）
        poi_title = ""
        if req.trip_id is not None:
            last = db.scalar(
                select(ItineraryItem.title)
                .where(ItineraryItem.trip_id == req.trip_id, ItineraryItem.type == "sight")
                .order_by(ItineraryItem.day_index.desc(), ItineraryItem.id.desc())
            )
            poi_title = last or ""
        exp = Expense(
            trip_id=req.trip_id or 0,
            amount=req.amount,
            currency=req.currency,
            amount_cny=round(req.amount * rate, 2),
            category=req.category,
            merchant=req.merchant,
            poi_title=poi_title,
            note=req.note,
        )
        db.add(exp)
        db.commit()
        return {"ok": True, "expense_id": exp.id, "amount_cny": exp.amount_cny,
                "associated_poi": poi_title}


@router.get("/expenses")
def list_expenses(trip_id: Optional[int] = None):
    with SessionLocal() as db:
        stmt = select(Expense).where(Expense.deleted.is_(False))
        if trip_id is not None:
            stmt = stmt.where(Expense.trip_id == trip_id)
        rows = db.scalars(stmt.order_by(Expense.id.desc())).all()
        cat_sums: dict[str, float] = {}
        for r in rows:
            cat_sums[r.category] = cat_sums.get(r.category, 0) + r.amount_cny
        return {"ok": True, "total_cny": round(sum(cat_sums.values()), 2),
                "category_sums": {k: round(v, 2) for k, v in cat_sums.items()},
                "items": [{"id": r.id, "trip_id": r.trip_id, "amount": r.amount,
                           "currency": r.currency, "amount_cny": r.amount_cny,
                           "category": r.category, "merchant": r.merchant,
                           "poi_title": r.poi_title, "note": r.note,
                           "created_at": str(r.created_at)} for r in rows]}


@router.delete("/expenses/{expense_id}")
def delete_expense(expense_id: int):
    """删除账单（软删除）：账单列表左滑删除入口"""
    with SessionLocal() as db:
        exp = db.scalar(
            select(Expense).where(Expense.id == expense_id, Expense.deleted.is_(False))
        )
        if not exp:
            raise HTTPException(404, "账单不存在或已删除")
        exp.deleted = True
        db.commit()
        return {"ok": True, "id": expense_id}


@router.post("/expenses/photo", response_model=PhotoSuggestion)
async def photo_expense(photo: UploadFile = File(...)):
    """拍照记账（PRD 5.2.2）：VLM识别生成待确认建议，用户确认后走 /api/expenses 入账"""
    if not gateway.vision_available:
        return PhotoSuggestion(ok=False,
                               message="未配置视觉模型Key（.env中LLM_API_KEY），请手动录入")
    data = await photo.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(400, "图片超过5MB限制")
    image_b64 = base64.b64encode(data).decode()
    resp = await gateway.vision_json(RECEIPT_SYSTEM, image_b64,
                                     mime="png" if photo.content_type == "image/png" else "jpeg")
    if not resp["ok"]:
        return PhotoSuggestion(ok=False, message=f"识别失败：{resp.get('error', '未知')}")
    d = resp["data"]
    return PhotoSuggestion(
        ok=True,
        message="识别成功，请确认后入账",
        merchant=str(d.get("merchant", "")),
        amount=float(d.get("amount", 0) or 0),
        category=str(d.get("category", "餐饮") or "餐饮"),
        expense_date=str(d.get("expense_date", "") or ""),
    )
