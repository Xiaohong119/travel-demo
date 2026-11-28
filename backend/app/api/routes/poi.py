# POI与榜单接口（PRD 5.9发现Tab：实时搜索、同类型替换、评分×热度排行榜）
import httpx

from fastapi import APIRouter, HTTPException

from ...services.amap_service import amap_mcp
from ...config import settings
from ...seed_pois import CITY_POIS, find_poi_by_title

router = APIRouter()

@router.get("/poi/search")
async def poi_search(city: str, keyword: str, count: int = 6):
    """手动替换的POI搜索（PRD 5.1.2）：高德MCP实时优先，种子库模糊兜底"""
    realtime = False
    results: list[dict] = []
    if amap_mcp.available:
        pois = await amap_mcp.search_poi(city, keyword, count)
        if pois:
            realtime = True
            for p in pois:
                loc = str(p.get("location", "")).split(",")
                results.append({
                    "poi_id": str(p.get("id", "")),
                    "title": str(p.get("name", "")),
                    "lng": float(loc[0]) if len(loc) == 2 else 0,
                    "lat": float(loc[1]) if len(loc) == 2 else 0,
                    "open": "", "est_cost": 0, "source": "amap",
                })
    if not results:
        for p in CITY_POIS.get(city, []):
            core = p["title"].split("（")[0]
            if keyword in p["title"] or (len(core) >= 2 and core in keyword):
                results.append({"poi_id": p["poi_id"], "title": p["title"], "lng": p["lng"],
                                "lat": p["lat"], "open": p["open"], "est_cost": p["est_cost"],
                                "source": "seed"})
    return {"ok": True, "realtime": realtime, "items": results[:count]}


@router.get("/poi/alternatives")
async def poi_alternatives(city: str, type: str = "sight", exclude: str = "", count: int = 5):
    """换一个：同类型候选（PRD 5.1.2）。高德MCP实时优先，种子库轮转兜底"""
    realtime = False
    items: list[dict] = []
    if amap_mcp.available:
        kw = {"sight": "景点", "meal": "餐厅 美食", "hotel": "酒店"}.get(type, "景点")
        pois = await amap_mcp.search_poi(city, kw, count + 3)
        if pois:
            realtime = True
            for p in pois:
                name = str(p.get("name", ""))
                if name == exclude:
                    continue
                loc = str(p.get("location", "")).split(",")
                items.append({"poi_id": str(p.get("id", "")), "title": name,
                              "lng": float(loc[0]) if len(loc) == 2 else 0,
                              "lat": float(loc[1]) if len(loc) == 2 else 0,
                              "open": "", "est_cost": 0, "source": "amap"})
                if len(items) >= count:
                    break
    if not items:
        pool = [p for p in CITY_POIS.get(city, []) if p["type"] == type and p["title"] != exclude]
        items = [{"poi_id": p["poi_id"], "title": p["title"], "lng": p["lng"], "lat": p["lat"],
                  "open": p["open"], "est_cost": p["est_cost"], "source": "seed"}
                 for p in pool[:count]]
    return {"ok": True, "realtime": realtime, "items": items}


def _parse_amap_pois(pois: list) -> list[dict]:
    """高德POI → 榜单项（景点图取photos字段，RNK-02）"""
    items: list[dict] = []
    for p in pois:
        name = str(p.get("name", "") or "")
        if not name:
            continue
        addr = p.get("address", "")
        addr = addr if isinstance(addr, str) else ""
        biz = p.get("biz_ext") or {}
        rating = None
        if isinstance(biz, dict):
            raw = biz.get("rating")
            try:
                rating = float(raw) if raw else None
            except (TypeError, ValueError):
                rating = None
        loc = str(p.get("location", "")).split(",")
        image = ""
        photos = p.get("photos")
        if isinstance(photos, list) and photos:
            first = photos[0]
            if isinstance(first, dict):
                image = str(first.get("url", "") or "")
        items.append({
            "name": name, "address": addr, "rating": rating,
            "lng": float(loc[0]) if len(loc) == 2 else 0,
            "lat": float(loc[1]) if len(loc) == 2 else 0,
            "image": image,
        })
    return items


async def _amap_rest_pois(city: str, keywords: str, count: int) -> list | None:
    """高德REST直连兜底（Web服务Key）：MCP子进程不可用时取实时POI。失败返回None。"""
    key = settings.amap_web_key or settings.amap_key
    if not key:
        return None
    try:
        async with httpx.AsyncClient(timeout=6) as client:
            r = await client.get("https://restapi.amap.com/v3/place/text", params={
                "key": key, "keywords": keywords, "city": city,
                "citylimit": "true", "offset": count, "page": 1,
            })
            data = r.json()
    except Exception:
        return None
    # status=0多为Key类型不匹配（REST需Web服务类型Key）
    if str(data.get("status")) != "1":
        return None
    return data.get("pois") or []


@router.get("/rank")
async def rank(city: str, type: str = "景点", count: int = 6):
    """目的地排行榜展示层（PRD 5.9发现Tab上半屏：评分×热度聚合、非AI生成、榜单项带景点图）"""
    items: list[dict] = []
    realtime = False
    if amap_mcp.available:
        pois = await amap_mcp.search_poi(city, type, count + 4)
        if pois:
            realtime = True
            items = _parse_amap_pois(pois)
            items.sort(key=lambda x: (x["rating"] is None, -(x["rating"] or 0)))
            items = items[:count]
    if not items:
        pois = await _amap_rest_pois(city, type, count + 4)
        if pois:
            realtime = True
            items = _parse_amap_pois(pois)
            items.sort(key=lambda x: (x["rating"] is None, -(x["rating"] or 0)))
            items = items[:count]
    if not items:
        want = "meal" if type == "美食" else "sight"
        pool = [p for p in CITY_POIS.get(city, []) if p["type"] == want]
        items = [{"name": p["title"], "address": "", "rating": None,
                  "lng": p["lng"], "lat": p["lat"], "image": ""} for p in pool[:count]]
    return {"ok": True, "realtime": realtime, "city": city, "type": type, "items": items}
