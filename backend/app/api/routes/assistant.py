# AI助手接口（PRD 6.1/5.1：一句话规划、选点组装、统一对话，含每日额度护栏）
import json
import math
from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from ...agents.trip_planner_agent import generate_plan
from ...database import SessionLocal
from ...models import (AssembleRequest, AssistantRequest, AssistantResponse,
                       Expense, ItineraryItem, PlanRequest, PlanResponse, Trip)
from ...prompts import ASSEMBLE_ENRICH_SYSTEM, ASSISTANT_SYSTEM, INTENT_SYSTEM
from ...safety import check_text
from ...seed_pois import CITY_POIS, find_poi_by_title
from ...services.llm_service import gateway
from .poi import rank

router = APIRouter()

# 助手每日免费额度（PRD 6.1成本护栏：生成类设额度，超限降级引导文案）
ASSISTANT_DAILY_LIMIT = 50
# demo内存态：仅当日键，多worker/重启即失效，生产需换共享存储（Redis/DB）
_assistant_quota: dict[str, int] = {}


def _bump_quota(today: str) -> None:
    """计入当日额度并顺手清理过期日期键，避免长期运行残留"""
    for k in [k for k in _assistant_quota if k != today]:
        _assistant_quota.pop(k, None)
    _assistant_quota[today] = _assistant_quota.get(today, 0) + 1


def _refund_quota(today: str) -> None:
    """回补额度：请求被拦截（未消耗LLM调用）时不应计费"""
    if _assistant_quota.get(today, 0) > 0:
        _assistant_quota[today] -= 1


def _quota_exceeded() -> bool:
    return _assistant_quota.get(date.today().isoformat(), 0) >= ASSISTANT_DAILY_LIMIT


def _assistant_quota_left() -> int:
    return max(0, ASSISTANT_DAILY_LIMIT - _assistant_quota.get(date.today().isoformat(), 0))


@router.post("/plan", response_model=PlanResponse)
async def plan(req: PlanRequest):
    """一句话生成行程（PRD 5.1）：计入每日额度，额度用完降级模板并明示（可用性优先）"""
    passed, reason = check_text(req.query)
    if not passed:
        raise HTTPException(400, reason)
    today = date.today().isoformat()
    allow_llm = not _quota_exceeded()
    if allow_llm:
        _bump_quota(today)
    result = await generate_plan(req.query, allow_llm=allow_llm)
    if allow_llm and result.get("source") == "blocked":
        _refund_quota(today)  # 未触达LLM的拦截（如未覆盖城市）不计费
    result["quota_left"] = _assistant_quota_left()
    return PlanResponse(**result)


# ───── 选点组装（PRD 5.1主路径：发现Tab/地图勾选POI → 组装 → AI补全衔接） ─────

ASSEMBLE_DEFAULT_SLOTS = ["09:00-11:30", "12:00-13:30", "14:30-17:00", "18:00-19:30"]


def _assemble_skeleton(req: AssembleRequest) -> tuple[list[dict], float]:
    """勾选POI → 规则排布：每天上午/下午各一个景点、中午/晚上各一餐，保持勾选顺序"""
    sights = []
    meals = []
    for p in req.pois:
        item = {"poi_id": p.poi_id, "title": p.title, "type": p.type,
                "est_cost": p.est_cost or 0, "open": p.open or "",
                "lng": p.lng or 0, "lat": p.lat or 0}
        if (not item["est_cost"] or not item["open"]):
            seed = find_poi_by_title(req.destination, p.title)
            if seed:
                item["est_cost"] = item["est_cost"] or seed["est_cost"]
                item["open"] = item["open"] or seed["open"]
        (meals if p.type != "sight" else sights).append(item)

    days_count = req.days or max(1, math.ceil(len(sights) / 2) if sights else len(meals))
    days: list[dict] = []
    total = 0.0
    si = mi = 0
    for d in range(days_count):
        if si >= len(sights) and mi >= len(meals):
            break
        items: list[dict] = []
        slot_idx = 0
        if si < len(sights):
            it = dict(sights[si]); si += 1
            items.append({**it, "time_slot": ASSEMBLE_DEFAULT_SLOTS[slot_idx],
                          "transport": "首日从住处出发，地铁或打车" if d == 0 else "地铁或打车前往",
                          "note": f"参考营业时间 {it['open']}" if it["open"] else "信息仅供参考"})
            slot_idx += 1
        if mi < len(meals):
            it = dict(meals[mi]); mi += 1
            items.append({**it, "time_slot": ASSEMBLE_DEFAULT_SLOTS[slot_idx],
                          "transport": "步行或地铁前往", "note": "人均参考"})
            slot_idx += 1
        if si < len(sights):
            it = dict(sights[si]); si += 1
            items.append({**it, "time_slot": ASSEMBLE_DEFAULT_SLOTS[slot_idx],
                          "transport": "地铁或打车前往",
                          "note": f"参考营业时间 {it['open']}" if it["open"] else "信息仅供参考"})
            slot_idx += 1
        if mi < len(meals):
            it = dict(meals[mi]); mi += 1
            items.append({**it, "time_slot": ASSEMBLE_DEFAULT_SLOTS[slot_idx],
                          "transport": "步行或地铁前往", "note": "人均参考"})
        day_cost = sum(i["est_cost"] for i in items)
        total += day_cost
        days.append({"day_index": d + 1, "items": items})
    return days, total


async def _assemble_enrich(req: AssembleRequest, days: list[dict],
                           allow_llm: bool = True) -> tuple[list[dict], bool]:
    """AI补全时段/交通/衔接说明；地点集合与顺序不得变化，校验失败回退骨架（降级可用）"""
    if not allow_llm or not gateway.available:
        return days, False
    titles = [(d["day_index"], i["title"]) for d in days for i in d["items"]]
    skeleton = json.dumps(days, ensure_ascii=False)
    resp = await gateway.chat_json(ASSEMBLE_ENRICH_SYSTEM, "行程骨架JSON：\n" + skeleton, timeout=25.0)
    if not resp["ok"]:
        return days, False
    data = resp["data"]
    out_days = data.get("days", []) if isinstance(data, dict) else []
    if not isinstance(out_days, list) or not out_days:
        return days, False
    enriched_titles = [(d.get("day_index"), i.get("title"))
                       for d in out_days for i in d.get("items", [])]
    if enriched_titles != titles:  # 地点集合或顺序被模型改动，拒绝
        return days, False
    # 只采纳 time_slot/transport/note 三个补全字段，title/type/est_cost 保持原值
    lookup = {(d["day_index"], i["title"]): i for d in out_days for i in d.get("items", [])}
    for d in days:
        for i in d["items"]:
            src = lookup.get((d["day_index"], i["title"]))
            if not src:
                return days, False
            for field in ("time_slot", "transport", "note"):
                v = str(src.get(field, "") or "")
                if v:
                    i[field] = v
    return days, True


@router.post("/itineraries/assemble", response_model=PlanResponse)
async def assemble(req: AssembleRequest):
    """选点组装（PRD 5.1主路径）：勾选POI→规则排布→AI补全衔接（降级规则补全并明示）"""
    passed, reason = check_text("".join(p.title for p in req.pois))
    if not passed:
        raise HTTPException(400, reason)
    known_cities = list(CITY_POIS.keys())
    destination = req.destination or (next((c for c in known_cities if c in "".join(p.title for p in req.pois)), ""))
    if not destination:
        raise HTTPException(400, "无法识别目的地城市，请传入destination")
    days, total = _assemble_skeleton(req)
    if not days:
        raise HTTPException(400, "勾选的地点未能组成行程")
    issues: list[str] = []
    # AI补全计入每日额度（与/plan同一护栏口径）；额度用完时规则补全，功能仍可用
    allow_llm = not _quota_exceeded()
    today = date.today().isoformat()
    if allow_llm:
        _bump_quota(today)
    days, enriched = await _assemble_enrich(req, days, allow_llm=allow_llm)
    if enriched:
        issues.append("时段与交通为AI补全，地点为你勾选的POI；关键信息以POI详情页为准")
    elif not allow_llm:
        issues.append("今日AI补全额度已用完，时段与交通为规则补全（明日0点恢复）；关键信息以POI详情页为准")
    else:
        issues.append("时段与交通为规则补全（未配置LLM或AI补全失败），关键信息以POI详情页为准")
    return {"ok": True, "source": "assemble", "degraded": not enriched,
            "params": {"destination": destination, "days": len(days),
                       "companions": req.companions, "budget": 0},
            "destination": destination, "days": days,
            "total_est_cost": round(total, 2), "issues": issues,
            "quota_left": _assistant_quota_left()}


# ───── 统一AI助手（PRD 6.1 A-08：唯一对话入口，意图路由+上下文+每日额度） ─────


def _rule_intent(msg: str) -> tuple[str, str]:
    """关键词意图规则（LLM分类失败时的降级路径）"""
    city = next((c for c in CITY_POIS if c in msg), "")
    if ("榜" in msg or "推荐" in msg) and city:
        return "rank", city
    if any(k in msg for k in ["花了", "账单", "花销", "消费", "支出"]):
        return "expenses", city
    if city and any(k in msg for k in ["去", "玩", "规划", "行程", "游"]):
        return "plan", city
    return "chat", city


async def classify_intent(msg: str) -> tuple[str, str]:
    """意图识别：LLM轻量分类优先（json_mode输出intent+city），失败回退关键词规则
    max_retries=0：轻量调用不重试，避免重试放大超时（8s→16s）拖慢聊天首响应"""
    if gateway.available:
        resp = await gateway.chat_json(INTENT_SYSTEM, msg, timeout=8.0, max_retries=0)
        if resp["ok"] and isinstance(resp["data"], dict):
            intent = str(resp["data"].get("intent", "") or "")
            if intent in ("rank", "expenses", "plan", "chat"):
                city = str(resp["data"].get("city", "") or "")
                if city not in CITY_POIS:  # LLM识别的城市不在覆盖库→回退文本匹配
                    city = next((c for c in CITY_POIS if c in msg), "")
                return intent, city
    return _rule_intent(msg)


def _expense_summary(db) -> dict:
    rows = db.scalars(
        select(Expense).where(Expense.deleted.is_(False)).order_by(Expense.id.desc())
    ).all()
    cat_sums: dict[str, float] = {}
    for r in rows:
        cat_sums[r.category] = cat_sums.get(r.category, 0) + r.amount_cny
    return {"total_cny": round(sum(cat_sums.values()), 2),
            "category_sums": {k: round(v, 2) for k, v in cat_sums.items()}}


def _trip_context(db, trip_id: Optional[int]) -> str:
    if trip_id is None:
        return ""
    t = db.scalar(select(Trip).where(Trip.id == trip_id, Trip.deleted.is_(False)))
    if not t:
        return ""
    return f"用户当前行程：{t.title}（{t.destination}，{t.days}天，状态{t.status}，预估¥{t.total_est_cost:.0f}）。"


@router.post("/assistant/chat", response_model=AssistantResponse)
async def assistant_chat(req: AssistantRequest):
    """统一AI助手：LLM意图路由（查榜/查账/规划/闲聊兜底，关键词降级），上下文注入，每日额度护栏"""
    # 安全闸在计费之前：被拦截的消息不消耗额度
    passed, reason = check_text(req.message)
    if not passed:
        return AssistantResponse(ok=False, intent="blocked", reply=reason,
                                 quota_left=_assistant_quota_left())
    today = date.today().isoformat()
    if _quota_exceeded():
        return AssistantResponse(ok=False, intent="quota",
                                 reply="今天的助手免费额度已用完，明天再来吧（生成与问答均计入额度）",
                                 quota_left=0)
    _bump_quota(today)
    quota_left = _assistant_quota_left()

    msg = req.message
    intent, city = await classify_intent(msg)

    if intent == "rank":
        if not city:
            return AssistantResponse(ok=True, intent="rank", quota_left=quota_left,
                                     reply="想看哪个城市的榜单？告诉我城市名（当前支持：成都/北京/杭州/上海）。")
        want_food = "美食" in msg or "吃" in msg or "餐" in msg
        rank_data = await rank(city=city, type="美食" if want_food else "景点", count=5)
        names = "、".join(it["name"] for it in rank_data["items"][:5])
        reply = (f"{city}{'美食' if want_food else '景点'}榜前五：{names}。"
                 f"完整榜单和攻略笔记在发现Tab，可以直接勾选组进行程。")
        return AssistantResponse(ok=True, intent="rank", reply=reply, rank=rank_data,
                                 quota_left=quota_left)

    if intent == "expenses":
        with SessionLocal() as db:
            summary = _expense_summary(db)
        if summary["total_cny"] > 0:
            top = sorted(summary["category_sums"].items(), key=lambda x: -x[1])[:3]
            detail = "、".join(f"{k}¥{v}" for k, v in top)
            reply = f"目前累计支出 ¥{summary['total_cny']}，大头是{detail}。明细在记账Tab看。"
        else:
            reply = "账本还是空的，去记账Tab记一笔吧，支持拍小票自动识别。"
        return AssistantResponse(ok=True, intent="expenses", reply=reply, expenses=summary,
                                 quota_left=quota_left)

    if intent == "plan":
        plan_result = await generate_plan(msg)
        if plan_result.get("ok"):
            reply = (f"已按你的需求生成{plan_result['destination']}行程草案，"
                     f"下方可逐项调整后保存为正式行程。")
            return AssistantResponse(ok=True, intent="plan", reply=reply,
                                     plan=PlanResponse(**plan_result), quota_left=quota_left)
        reply = plan_result.get("message", "生成失败，请换个说法再试试")
        return AssistantResponse(ok=False, intent="plan", reply=reply, quota_left=quota_left)

    # 闲聊兜底（LLM可用则对话，注入当前行程上下文；否则技能引导）
    reply = ""
    if gateway.available:
        with SessionLocal() as db:
            context = _trip_context(db, req.trip_id)
        resp = await gateway.chat(
            messages=[
                {"role": "system", "content": ASSISTANT_SYSTEM + context},
                {"role": "user", "content": msg},
            ],
            timeout=20.0,
        )
        if resp["ok"]:
            reply = resp["content"].strip()
    if not reply:
        reply = ("我是途伴助手，可以帮你：规划行程（如“带爸妈成都玩三天”）、"
                 "查目的地榜单、查账单花销。试试看？")
    return AssistantResponse(ok=True, intent="chat", reply=reply, quota_left=quota_left)
