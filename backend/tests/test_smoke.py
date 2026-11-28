# 冒烟测试：不起服务、不调外部API，覆盖核心纯函数与校验层
import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents import trip_planner_agent as tpa  # noqa: E402
from app.agents.trip_planner_agent import (  # noqa: E402
    _budget_check, _coord_trustworthy, _names_match, build_template,
    enrich_with_amap, extract_params, generate_plan,
)
from app.api.routes import assistant as assistant_route  # noqa: E402
from app.api.routes.assistant import _rule_intent  # noqa: E402
from app.config import settings  # noqa: E402
from app.safety import check_text  # noqa: E402
from app.seed_pois import CITY_POIS  # noqa: E402
from app.services.amap_service import AmapMCP  # noqa: E402
from app.services.llm_service import AIGateway  # noqa: E402
from app.validator import validate_plan  # noqa: E402


# ── extract_params ──

def test_extract_params_full():
    p = extract_params("带爸妈成都玩三天，人均800")
    assert p == {"destination": "成都", "days": 3, "budget": 800, "companions": "家庭"}


def test_extract_params_budget_comma():
    p = extract_params("北京5天 预算2,500")
    assert p["destination"] == "北京" and p["days"] == 5 and p["budget"] == 2500


def test_extract_params_unknown_city_and_defaults():
    p = extract_params("去厦门玩")
    assert p["destination"] == "" and p["days"] == 3 and p["budget"] == 0
    assert p["companions"] == "独自"


def test_extract_params_days_clamped():
    assert extract_params("成都99天")["days"] == 30
    assert extract_params("成都0天")["days"] == 1  # 0天被钳到下限1
    assert extract_params("成都玩")["days"] == 3  # 无匹配回退默认3


# ── validate_plan ──

def _day(items):
    return {"day_index": 1, "items": items}


def test_validate_plan_keeps_seed_poi_and_fills_fields():
    days = [_day([{"title": "宽窄巷子", "type": "sight", "time_slot": "09:00-11:30",
                   "est_cost": 0}])]
    clean, issues = validate_plan("成都", days)
    assert not issues
    assert clean[0]["items"][0]["poi_id"] == "cd-002"
    assert clean[0]["items"][0]["lng"] == 104.0532


def test_validate_plan_drops_unknown_poi():
    days = [_day([{"title": "不存在的梦幻乐园", "type": "sight"}])]
    clean, issues = validate_plan("成都", days)
    assert not clean
    assert any("已剔除" in i for i in issues)


def test_validate_plan_overlap_marked():
    days = [_day([
        {"title": "武侯祠", "type": "sight", "time_slot": "09:00-18:00"},
        {"title": "锦里", "type": "sight", "time_slot": "10:00-12:00"},
    ])]
    clean, issues = validate_plan("成都", days)
    assert len(clean[0]["items"]) == 2
    assert any("重叠" in i for i in issues)
    assert "时段重叠待确认" in clean[0]["items"][1]["note"]


def test_validate_plan_accepts_extra_realtime_poi():
    extra = [{"poi_id": "amap-1", "title": "东郊记忆", "type": "sight",
              "lng": 104.11, "lat": 30.66}]
    days = [_day([{"title": "东郊记忆", "type": "sight"}])]
    clean, issues = validate_plan("成都", days, extra_pois=extra)
    assert not any("已剔除" in i for i in issues)
    assert clean[0]["items"][0]["poi_id"] == "amap-1"
    assert clean[0]["items"][0]["lng"] == 104.11


# ── check_text ──

def test_check_text_passes_normal():
    passed, reason = check_text("带爸妈成都玩三天")
    assert passed and reason == ""


def test_check_text_blocks_sensitive():
    passed, reason = check_text("组织赌博活动")
    assert not passed and "赌博" in reason


def test_check_text_empty_passes():
    passed, _ = check_text("")
    assert passed


# ── extract_json ──

def test_extract_json_code_block():
    text = '前言```json\n{"a": 1}\n```后记'
    assert AIGateway.extract_json(text) == {"a": 1}


def test_extract_json_bare():
    assert AIGateway.extract_json('{"a": {"b": 2}}') == {"a": {"b": 2}}


def test_extract_json_none_cases():
    assert AIGateway.extract_json("") is None
    assert AIGateway.extract_json("不是JSON") is None


# ── build_template ──

def test_build_template_rotates_days():
    params = {"days": 3, "companions": "独自"}
    days, total = build_template("成都", params)
    assert len(days) == 3
    titles = [i["title"] for d in days for i in d["items"] if i["type"] == "sight"]
    assert len(titles) == 6  # 每天上午+下午各一个
    assert total > 0


def test_build_template_family_prefers_senior_friendly():
    params = {"days": 1, "companions": "家庭"}
    days, _ = build_template("成都", params)
    morning = days[0]["items"][0]["title"]
    assert morning == "成都大熊猫繁育研究基地"  # 亲子+适老优先


def test_build_template_unknown_city_empty():
    days, total = build_template("厦门", {"days": 2, "companions": "独自"})
    assert days == [] and total == 0


# ── 预算闭环 / 意图规则 ──

def test_budget_check_over():
    params = {"budget": 100}
    issues = _budget_check(params, 300)
    assert issues and params.get("over_budget") is True


def test_budget_check_within():
    params = {"budget": 800}
    assert _budget_check(params, 300) == []
    assert "over_budget" not in params


def test_budget_check_no_budget():
    assert _budget_check({"budget": 0}, 999) == []


def test_rule_intent_keywords():
    assert _rule_intent("成都有什么推荐")[0] == "rank"
    assert _rule_intent("我花了多少钱")[0] == "expenses"
    assert _rule_intent("带爸妈成都玩三天")[0] == "plan"
    assert _rule_intent("今天天气不错")[0] == "chat"


def test_seed_pois_cities_consistent():
    for city, pois in CITY_POIS.items():
        assert pois, f"{city} 种子库为空"
        for p in pois:
            assert p["poi_id"] and p["title"] and p["type"] in ("sight", "meal", "hotel")


# ── 坐标增强双校验 ──

def test_names_match_basic():
    assert _names_match("成都特色火锅（春熙路）", "成都特色火锅")
    assert _names_match("宽窄巷子", "宽窄巷子")
    assert not _names_match("宽窄巷子", "井巷子")
    assert not _names_match("锦里", "")


def test_coord_trustworthy_threshold():
    item = {"lng": 104.05, "lat": 30.66}
    assert _coord_trustworthy(item, 104.06, 30.67)          # 偏移在阈值内
    assert not _coord_trustworthy(item, 104.20, 30.66)      # 经度偏移超阈值
    assert not _coord_trustworthy(item, 104.05, 31.00)      # 纬度偏移超阈值
    assert _coord_trustworthy({"lng": 0, "lat": 0}, 999, 999)  # 无旧坐标可对照时放行


class _FakeAmap:
    """可控假高德：available=True，search_poi 返回预设结果"""
    available = True

    def __init__(self, pois):
        self._pois = pois

    async def search_poi(self, city, keywords, count=5):
        return self._pois


def _one_day():
    return [{"day_index": 1, "items": [
        {"title": "宽窄巷子", "type": "sight", "poi_id": "cd-002",
         "lng": 104.0532, "lat": 30.6697}]}]


def test_enrich_replaces_coords_when_trusted(monkeypatch):
    fake = _FakeAmap([{"name": "宽窄巷子", "id": "amap-x",
                       "location": "104.0540,30.6700"}])  # 偏移极小，应采纳
    monkeypatch.setattr(tpa, "amap_mcp", fake)
    days, enriched = asyncio.run(enrich_with_amap("成都", _one_day()))
    assert enriched
    assert days[0]["items"][0]["poi_id"] == "amap-x"
    assert days[0]["items"][0]["lng"] == 104.0540


def test_enrich_rejects_name_mismatch(monkeypatch):
    fake = _FakeAmap([{"name": "完全无关的火锅店", "id": "amap-y",
                       "location": "104.0600,30.6700"}])
    monkeypatch.setattr(tpa, "amap_mcp", fake)
    days, enriched = asyncio.run(enrich_with_amap("成都", _one_day()))
    assert not enriched
    assert days[0]["items"][0]["poi_id"] == "cd-002"  # 保留种子值
    assert days[0]["items"][0]["lng"] == 104.0532


def test_enrich_rejects_coord_drift(monkeypatch):
    fake = _FakeAmap([{"name": "宽窄巷子", "id": "amap-z",
                       "location": "114.3000,39.9000"}])  # 名称对但坐标飞到外地
    monkeypatch.setattr(tpa, "amap_mcp", fake)
    days, enriched = asyncio.run(enrich_with_amap("成都", _one_day()))
    assert not enriched
    assert days[0]["items"][0]["lng"] == 104.0532  # 不被"增强"成错误坐标


# ── 高德熔断冷却 ──

def test_amap_circuit_breaker_cooldown(monkeypatch):
    monkeypatch.setattr(settings, "amap_key", "test-key")
    mcp = AmapMCP()
    assert mcp.available  # 初始可用
    mcp._failed = True
    mcp._failed_at = time.monotonic()
    assert not mcp.available  # 冷却期内熔断
    mcp._failed_at = time.monotonic() - 120  # 模拟冷却已过
    assert mcp.available      # 冷却过后允许重试
    monkeypatch.setattr(settings, "amap_key", "")
    mcp2 = AmapMCP()
    assert not mcp2.available  # 无Key恒不可用


# ── 额度护栏 ──

def test_quota_bump_exceed_refund():
    today = time.strftime("%Y-%m-%d")  # 与 date.today().isoformat() 同格式
    assistant_route._assistant_quota.clear()
    assert not assistant_route._quota_exceeded()
    assistant_route._bump_quota(today)
    assert assistant_route._assistant_quota_left() == assistant_route.ASSISTANT_DAILY_LIMIT - 1
    assistant_route._refund_quota(today)
    assert assistant_route._assistant_quota_left() == assistant_route.ASSISTANT_DAILY_LIMIT
    # 打满后超限，refund 不会扣成负数
    assistant_route._assistant_quota[today] = assistant_route.ASSISTANT_DAILY_LIMIT
    assert assistant_route._quota_exceeded()
    assistant_route._assistant_quota.clear()
    assistant_route._refund_quota(today)
    assert assistant_route._assistant_quota.get(today, 0) == 0


def test_quota_cleans_stale_dates():
    assistant_route._assistant_quota.clear()
    assistant_route._assistant_quota["2020-01-01"] = 10
    assistant_route._bump_quota(time.strftime("%Y-%m-%d"))
    assert "2020-01-01" not in assistant_route._assistant_quota
    assistant_route._assistant_quota.clear()


# ── generate_plan 额度降级路径 ──

def test_generate_plan_quota_degraded(monkeypatch):
    """额度用完（allow_llm=False）时跳过LLM走模板，issue明示额度原因"""
    monkeypatch.setattr(AIGateway, "available", property(lambda self: True))
    monkeypatch.setattr(tpa, "amap_mcp", _FakeAmap(None))  # 高德返回空，不影响路径
    result = asyncio.run(generate_plan("成都玩三天", allow_llm=False))
    assert result["ok"] and result["source"] == "template" and result["degraded"]
    assert result["days"]  # 模板仍有真实行程
    assert any("额度已用完" in i for i in result["issues"])
