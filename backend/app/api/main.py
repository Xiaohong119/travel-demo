# API聚合入口：健康检查 + 各领域子路由（参考hello-agents工程分层）
from fastapi import APIRouter

from ..config import settings
from .routes import assistant, auth, expense, guide, poi, trip
from ..services.amap_service import amap_mcp
from ..services.llm_service import gateway

router = APIRouter(prefix="/api")


@router.get("/health")
def health():
    return {
        "status": "ok",
        "app": settings.app_name,
        "llm_configured": gateway.available,
        "amap_configured": bool(settings.amap_key),
        "amap_key": settings.amap_key,  # Web端JS Key为公开设计（限域名白名单），供前端画图
        "amap_web_configured": bool(settings.amap_web_key or settings.amap_key),  # Web服务Key：REST取POI图片用
        "db": settings.db_url.split("///")[-1],
    }


for _m in (poi, guide, trip, expense, assistant, auth):
    router.include_router(_m.router)
