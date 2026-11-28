# 内容安全：敏感词过滤（PRD 6.6，Demo用基础词表，生产接入内容安全云服务）
SENSITIVE_WORDS = [
    "枪支", "毒品", "赌博", "诈骗", "色情",
    "爆炸物", "自杀", "代开发票", "洗钱",
]


def check_text(text: str) -> tuple[bool, str]:
    """返回 (是否通过, 拦截原因)。命中任一敏感词即拦截。"""
    if not text:
        return True, ""
    for w in SENSITIVE_WORDS:
        if w in text:
            return False, f"内容包含敏感词「{w}」，已拦截"
    return True, ""
