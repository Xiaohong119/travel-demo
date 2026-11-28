# 行程规划Agent：一句话→结构化行程（PRD 5.1），LLM优先生成+模板降级
# 流程：参数抽取 → 候选POI组装(grounding) → LLM从候选中选点 → 校验层 → 降级模板
# 原则：宁可少推荐不推荐不存在的地方；AI不可用时降级真实数据模板并明示
import asyncio
import re

from ..prompts import PLANNER_SYSTEM
from ..services.llm_service import gateway
from ..services.amap_service import amap_mcp
from ..safety import check_text
from ..seed_pois import CITIES, CITY_POIS
from ..validator import validate_plan

# 实时候选每个类型最多补充条数；并发增强限速
_AMAP_CANDIDATES_PER_TYPE = 8
_ENRICH_CONCURRENCY = 5


def extract_params(query: str) -> dict:
    """规则抽取：城市/天数/预算/同行人（规则兜底，PRD 6.3失败降级路径）"""
    city = next((c for c in CITIES if c in query), "")
    m = re.search(r"(\d+)\s*天", query)
    days = int(m.group(1)) if m else 3
    days = max(1, min(days, 30))

    budget = 0
    m = re.search(r"人均\s*(\d+)", query)
    if m:
        budget = int(m.group(1))
    else:
        m = re.search(r"预算\s*([\d,]+)", query)
        if m:
            budget = int(m.group(1).replace(",", ""))

    companions = "独自"
    if re.search(r"爸妈|父母|老人|带孩子|孩子|家庭|亲子", query):
        companions = "家庭"
    elif re.search(r"情侣|女朋友|男朋友|爱人", query):
        companions = "情侣"
    elif re.search(r"朋友|同事|同学", query):
        companions = "朋友"

    return {"destination": city, "days": days, "budget": budget, "companions": companions}


def _seed_candidates(city: str) -> list[dict]:
    return [{"poi_id": p["poi_id"], "title": p["title"], "type": p["type"],
             "lng": p["lng"], "lat": p["lat"], "open": p["open"],
             "est_cost": p["est_cost"], "est_cost_known": True,
             "tags": p.get("tags", [])} for p in CITY_POIS.get(city, [])]


async def _amap_candidates(city: str, known_titles: set[str]) -> list[dict]:
    """高德实时候选补充（grounding）：景点/美食并发检索top-N，补充种子库外真实地点"""
    if not amap_mcp.available:
        return []
    results = await asyncio.gather(*(
        amap_mcp.search_poi(city, kw, _AMAP_CANDIDATES_PER_TYPE)
        for kw, _ in (("景点", "sight"), ("美食", "meal"))
    ))
    out: list[dict] = []
    for pois, (_, ptype) in zip(results, (("景点", "sight"), ("美食", "meal"))):
        if not pois:
            continue
        for p in pois:
            name = str(p.get("name", "") or "")
            if not name or name in known_titles:
                continue
            loc = str(p.get("location", "")).split(",")
            try:
                lng, lat = float(loc[0]), float(loc[1])
            except (ValueError, IndexError):
                continue
            out.append({"poi_id": str(p.get("id", "")), "title": name, "type": ptype,
                        "lng": lng, "lat": lat, "open": "", "est_cost": 0,
                        "est_cost_known": False, "tags": []})
            known_titles.add(name)
    return out


def _candidate_lines(candidates: list[dict]) -> str:
    lines = []
    for p in candidates:
        fee = p["est_cost"] if p.get("est_cost_known", True) else "未知（按类型合理估计）"
        line = f"- {p['title']} | {p['type']} | 参考费用:{fee} | 营业:{p.get('open') or '未知'}"
        if p.get("tags"):
            line += f" | 标签:{','.join(p['tags'])}"
        lines.append(line)
    return "\n".join(lines)


def build_template(city: str, params: dict) -> tuple[list[dict], float]:
    """真实数据模板行程：种子POI库轮转排布，绝不伪造坐标"""
    pois = CITY_POIS.get(city, [])
    sights = sorted([p for p in pois if p["type"] == "sight"], key=lambda p: p["priority"])
    meals = sorted([p for p in pois if p["type"] == "meal"], key=lambda p: p["priority"])
    if params["companions"] == "家庭":
        sights = sorted(sights, key=lambda p: (0 if "适老" in p["tags"] or "亲子" in p["tags"] else 1,
                                               p["priority"]))
    if not sights:
        return [], 0

    days_count = params["days"]
    days: list[dict] = []
    total = 0.0
    for d in range(days_count):
        morning = sights[(d * 2) % len(sights)]
        afternoon = sights[(d * 2 + 1) % len(sights)]
        lunch = meals[d % len(meals)] if meals else None
        dinner = meals[(d + 1) % len(meals)] if len(meals) > 1 else lunch

        items = [
            {"time_slot": "09:00-11:30", "title": morning["title"], "type": "sight",
             "est_cost": morning["est_cost"], "transport": "首日从住处出发，地铁或打车",
             "note": f"参考营业时间 {morning['open']}"},
        ]
        if lunch:
            items.append({"time_slot": "12:00-13:30", "title": lunch["title"], "type": "meal",
                          "est_cost": lunch["est_cost"], "transport": "步行或地铁前往",
                          "note": "人均参考"})
        items.append({"time_slot": "14:30-17:00", "title": afternoon["title"], "type": "sight",
                      "est_cost": afternoon["est_cost"], "transport": "地铁或打车前往",
                      "note": f"参考营业时间 {afternoon['open']}"})
        if dinner:
            items.append({"time_slot": "18:00-19:30", "title": dinner["title"], "type": "meal",
                          "est_cost": dinner["est_cost"], "transport": "步行或地铁前往",
                          "note": "人均参考"})

        day_cost = sum(i["est_cost"] for i in items)
        total += day_cost
        days.append({"day_index": d + 1, "items": items})

    return days, total


# 坐标增强采纳阈值（度）：约5km。种子坐标为近似值，真实坐标可能偏移，
# 阈值仅用于拦"检索到完全错误地点"的情况（如泛名匹配到异地同名POI）
_MAX_COORD_SHIFT = 0.05


def _names_match(title: str, amap_name: str) -> bool:
    """名称一致性校验：去括号副标题后互相包含即认为同一地点（与种子库匹配同规则）"""
    core_t = title.split("（")[0].strip()
    core_a = amap_name.split("(")[0].split("（")[0].strip()
    return bool(core_t) and bool(core_a) and len(core_t) >= 2 and len(core_a) >= 2 \
        and (core_t in core_a or core_a in core_t)


def _coord_trustworthy(item: dict, lng: float, lat: float) -> bool:
    """偏移校验：已有坐标时，新坐标偏移超阈值则不采纳（防把种子坐标"增强"成错误坐标）"""
    old_lng, old_lat = item.get("lng"), item.get("lat")
    if not old_lng or not old_lat:
        return True  # 无旧坐标可对照，只靠名称校验
    return abs(lng - old_lng) <= _MAX_COORD_SHIFT and abs(lat - old_lat) <= _MAX_COORD_SHIFT


async def enrich_with_amap(city: str, days: list[dict]) -> tuple[list[dict], bool]:
    """高德实时POI增强：并发检索替换poi_id与坐标（名称/偏移双校验不通过则保留原值）"""
    if not amap_mcp.available:
        return days, False
    sem = asyncio.Semaphore(_ENRICH_CONCURRENCY)
    enriched = False

    async def _enrich_one(it: dict) -> None:
        nonlocal enriched
        async with sem:
            try:
                pois = await amap_mcp.search_poi(city, it["title"], 1)
                if not pois:
                    return
                p = pois[0]
                if not _names_match(it["title"], str(p.get("name", "") or "")):
                    return  # 首条结果名称不一致，不信任
                loc = str(p.get("location", "")).split(",")
                if len(loc) != 2:
                    return
                lng, lat = float(loc[0]), float(loc[1])
                if not _coord_trustworthy(it, lng, lat):
                    return  # 与已知坐标偏差过大，不信任
                it["lng"], it["lat"] = lng, lat
                it["poi_id"] = str(p.get("id", it.get("poi_id", "")))
                enriched = True
            except Exception:
                return

    items = [it for day in days for it in day["items"]]
    await asyncio.gather(*(_enrich_one(it) for it in items))
    return days, enriched


def _budget_check(params: dict, total: float) -> list[str]:
    """预算校验闭环：预估人均合计超出预算时显式标注，不静默"""
    budget = params.get("budget") or 0
    if budget > 0 and total > budget:
        params["over_budget"] = True
        return [f"预估人均总花费¥{total:.0f}超出预算¥{budget}，可在下方删减项目"]
    return []


async def generate_plan(query: str, allow_llm: bool = True) -> dict:
    """一句话生成行程。allow_llm=False（如当日额度用完）时跳过LLM直接走模板降级"""
    passed, reason = check_text(query)
    if not passed:
        return {"ok": False, "message": reason, "source": "blocked", "degraded": True,
                "params": {}, "destination": "", "days": [], "total_est_cost": 0, "issues": []}

    params = extract_params(query)
    city = params["destination"]
    issues: list[str] = []

    if not city:
        return {"ok": False,
                "message": "暂未识别到已覆盖城市（当前支持：成都/北京/杭州/上海），请更换目的地或等待城市库扩展",
                "source": "blocked", "degraded": True, "params": params,
                "destination": "", "days": [], "total_est_cost": 0, "issues": []}

    # 优先LLM生成：候选POI清单注入prompt（grounding），模型只从清单中选点
    if gateway.available and allow_llm:
        candidates = _seed_candidates(city)
        extra = await _amap_candidates(city, {p["title"] for p in candidates})
        candidates += extra
        user = (f"用户需求：{query}\n"
                f"已识别参数：城市={city}，天数={params['days']}，"
                f"人均预算={params['budget'] or '未给出'}，同行人={params['companions']}\n"
                f"候选地点清单（title必须逐字从此清单选择）：\n{_candidate_lines(candidates)}")
        resp = await gateway.chat_json(PLANNER_SYSTEM, user, timeout=25.0)
        if resp["ok"]:
            data = resp["data"]
            days = data.get("days", [])
            if isinstance(days, list) and days:
                clean_days, v_issues = validate_plan(city, days, extra_pois=extra)
                if clean_days:
                    clean_days, _ = await enrich_with_amap(city, clean_days)
                    total = sum(i.get("est_cost", 0) or 0
                                for day in clean_days for i in day["items"])
                    issues.extend(v_issues)
                    issues.extend(_budget_check(params, total))
                    return {"ok": True, "source": "ai", "degraded": False, "params": params,
                            "destination": city, "days": clean_days,
                            "total_est_cost": round(total, 2), "issues": issues}
            issues.append("模型输出未通过校验")
        else:
            issues.append(f"模型调用失败：{resp.get('error', '未知')}")

    # 降级：真实数据模板行程（同样过校验层，补充poi_id与坐标）
    days, total = build_template(city, params)
    days, v_issues = validate_plan(city, days)
    issues.extend(v_issues)
    days, _ = await enrich_with_amap(city, days)
    issues.extend(_budget_check(params, total))
    if not allow_llm and gateway.available:
        issues.append("今日AI生成额度已用完，已返回真实数据模板行程（明日0点恢复额度）")
    else:
        issues.append("LLM未配置或生成失败，已返回真实数据模板行程（可在 .env 配置 LLM_API_KEY 启用AI生成）")
    return {"ok": True, "source": "template", "degraded": True, "params": params,
            "destination": city, "days": days, "total_est_cost": total, "issues": issues}


def build_diary_template(title: str, destination: str, days: int,
                         category_sums: dict) -> str:
    parts = [f"这{days}天的{destination}之行结束了。"]
    sights = [s for s in category_sums.items()]
    if sights:
        detail = "、".join(f"{k}{v:.0f}元" for k, v in sights)
        parts.append(f"一共花销：{detail}。")
    parts.append("脚步丈量过的城市，比攻略里的更生动。下一次，去看看别的风景。")
    return f"【{title}】\n" + "".join(parts)
