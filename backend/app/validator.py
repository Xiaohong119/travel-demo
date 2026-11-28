# 校验层（PRD 6.6四道防线的代码对应物）
# LLM输出必须通过：POI白名单校验 + 时间逻辑校验，才能作为草案返回或入库
import re

from .seed_pois import find_poi_by_title

_TIME_RE = re.compile(r"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})")


def _match_extra(title: str, extra_map: dict) -> dict | None:
    """实时候选匹配：精确→包含（与种子库同规则）"""
    if title in extra_map:
        return extra_map[title]
    for p in extra_map.values():
        core = p["title"].split("（")[0]
        if core and len(core) >= 2 and (core in title or title in core):
            return p
    return None


def _minutes(m: re.Match) -> tuple[int, int]:
    start = int(m.group(1)) * 60 + int(m.group(2))
    end = int(m.group(3)) * 60 + int(m.group(4))
    return start, end


def validate_plan(destination: str, days: list[dict],
                  extra_pois: list[dict] | None = None) -> tuple[list[dict], list[str]]:
    """校验并清洗行程。返回 (清洗后的days, 问题清单)
    extra_pois：高德实时检索候选（不在种子库），命中后同样回填坐标与poi_id"""
    issues: list[str] = []
    clean_days: list[dict] = []
    extra_map = {p["title"]: p for p in (extra_pois or [])}

    for day in days:
        clean_items: list[dict] = []
        prev_end = -1
        for item in day.get("items", []):
            title = str(item.get("title", "")).strip()
            if not title:
                continue

            # 防线一：POI白名单校验（种子库优先，其次实时检索候选；都不在即剔除）
            poi = find_poi_by_title(destination, title)
            if poi is None:
                poi = _match_extra(title, extra_map)
                if poi is None:
                    issues.append(f"已剔除未通过POI校验的项目：{title}")
                    continue
            item["title"] = poi["title"]
            item["poi_id"] = poi["poi_id"]
            item["lng"] = poi["lng"]
            item["lat"] = poi["lat"]

            # 防线二：时间逻辑校验
            m = _TIME_RE.search(str(item.get("time_slot", "")))
            if m:
                start, end = _minutes(m)
                if end <= start:
                    issues.append(f"「{title}」时段结束早于开始，已保留但标注待确认")
                    item["note"] = (item.get("note", "") + "（时段待确认）").strip()
                elif start < prev_end:
                    issues.append(f"「{title}」与上一项时段重叠，已保留但标注待确认")
                    item["note"] = (item.get("note", "") + "（时段重叠待确认）").strip()
                prev_end = max(prev_end, end)

            clean_items.append(item)

        if clean_items:
            clean_days.append({"day_index": day.get("day_index", len(clean_days) + 1),
                               "items": clean_items})

    return clean_days, issues
