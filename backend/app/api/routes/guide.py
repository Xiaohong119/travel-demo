# 攻略笔记接口（PRD 5.9：UGC发布先审后发+信任分级+点赞）
import json
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from ...database import SessionLocal
from ...models import Expense, Guide, GuideIn, GuideLike, GuideLikeIn, ItineraryItem, Trip
from ...safety import check_text
from ...seed_pois import find_poi_by_title

router = APIRouter()

def _guide_verified(db, poi_title: str, poi_city: str) -> bool:
    """信任分级（PRD 5.8）：近三个月内系统数据验证到访——行程景点或关联消费"""
    if not poi_title:
        return False
    since = (date.today() - timedelta(days=90)).isoformat()
    trip_ids = list(db.scalars(
        select(Trip.id).where(Trip.deleted.is_(False), Trip.start_date >= since)
    ))
    if not trip_ids:
        return False
    core = poi_title.split("（")[0]
    sight_hit = db.scalar(
        select(ItineraryItem.id).where(
            ItineraryItem.trip_id.in_(trip_ids),
            ItineraryItem.title.contains(core[:20]) if core else ItineraryItem.title == poi_title,
        )
    )
    if sight_hit:
        return True
    return bool(db.scalar(
        select(Expense.id).where(
            Expense.trip_id.in_(trip_ids),
            Expense.poi_title.contains(core[:20]) if core else Expense.poi_title == poi_title,
        )
    ))


@router.get("/guides")
def list_guides(city: str = ""):
    """攻略笔记流（PRD 5.9 GN-01：发现Tab下半屏，验证档优先排序；封面取第一张上传图）"""
    with SessionLocal() as db:
        stmt = select(Guide).where(Guide.status == "published", Guide.deleted.is_(False))
        if city:
            stmt = stmt.where(Guide.poi_city == city)
        rows = db.scalars(
            stmt.order_by(Guide.verified.desc(), Guide.likes.desc(), Guide.id.desc())
        ).all()
        return {"ok": True, "items": [
            {"id": g.id, "title": g.title,
             "summary": (g.content[:60] + "…") if len(g.content) > 60 else g.content,
             "cover": g.cover, "images": json.loads(g.images) if g.images else [],
             "poi_title": g.poi_title, "poi_city": g.poi_city,
             "author": g.author, "verified": g.verified, "likes": g.likes,
             "created_at": str(g.created_at)[:10]} for g in rows
        ]}


@router.get("/guides/{guide_id}")
def guide_detail(guide_id: int):
    """笔记详情（PRD 5.9 GN-02：图文正文+全部图片+关联POI卡片）"""
    with SessionLocal() as db:
        g = db.scalar(select(Guide).where(
            Guide.id == guide_id, Guide.status == "published", Guide.deleted.is_(False)))
        if not g:
            raise HTTPException(404, "笔记不存在或未通过审核")
        poi = find_poi_by_title(g.poi_city, g.poi_title)
        return {"ok": True, "id": g.id, "title": g.title, "content": g.content,
                "cover": g.cover, "images": json.loads(g.images) if g.images else [],
                "poi_title": g.poi_title, "poi_city": g.poi_city,
                "author": g.author, "verified": g.verified, "likes": g.likes,
                "poi": {"lng": poi["lng"], "lat": poi["lat"]} if poi else None,
                "report": "如内容不实或违规，请通过举报通道反馈（Demo版为演示入口）"}


@router.post("/guides")
def publish_guide(req: GuideIn):
    """发布攻略笔记（PRD 5.9 GN-05：先审后发——敏感词过滤，命中即拦截）"""
    passed, reason = check_text(req.title + req.content)
    status = "published" if passed else "blocked"
    with SessionLocal() as db:
        g = Guide(
            title=req.title, content=req.content, cover=req.cover[:8] or "🏞️",
            images=json.dumps(req.images[:9]),
            poi_title=req.poi_title, poi_city=req.poi_city,
            author=req.author[:32] or "旅行者", status=status,
            verified=_guide_verified(db, req.poi_title, req.poi_city),
        )
        db.add(g)
        db.commit()
        message = ("发布成功，已通过审核" if status == "published"
                   else f"发布被拦截：{reason}（先审后发）")
        return {"ok": status == "published", "guide_id": g.id, "status": status,
                "verified": g.verified, "message": message}


@router.post("/guides/{guide_id}/like")
def like_guide(guide_id: int, req: GuideLikeIn):
    """点赞/取消点赞（切换式：一个客户端同一笔记仅一条记录）"""
    with SessionLocal() as db:
        g = db.scalar(select(Guide).where(Guide.id == guide_id, Guide.deleted.is_(False)))
        if not g:
            raise HTTPException(404, "笔记不存在")
        liked = db.scalar(select(GuideLike).where(
            GuideLike.guide_id == guide_id, GuideLike.client_id == req.client_id))
        if liked:
            db.delete(liked)
            g.likes = max(0, g.likes - 1)
            db.commit()
            return {"ok": True, "liked": False, "likes": g.likes}
        db.add(GuideLike(guide_id=guide_id, client_id=req.client_id))
        g.likes += 1
        db.commit()
        return {"ok": True, "liked": True, "likes": g.likes}
