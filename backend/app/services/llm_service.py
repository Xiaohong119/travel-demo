# LLM服务：所有模型调用统一走此层（PRD 8.1 AI服务层）
# 记录模型/耗时/token用量，失败自动降级，审计日志落盘
import asyncio
import json
import re
import time
from pathlib import Path
from typing import Optional

import httpx
from loguru import logger

from ..config import settings

_LOG_DIR = Path(__file__).resolve().parents[2] / "logs"


def _audit_log_path() -> Path:
    """审计日志按日轮转（ai_audit-YYYYMMDD.jsonl），避免单文件无限增长"""
    return _LOG_DIR / f"ai_audit-{time.strftime('%Y%m%d')}.jsonl"


# 进程级连接复用；请求级 timeout 覆盖默认值
_client = httpx.AsyncClient(timeout=30.0)


async def close_client() -> None:
    """lifespan 关闭阶段调用，释放连接池"""
    await _client.aclose()

# 网络异常/5xx 时的退避重试（指数退避间隔秒）
_RETRY_BACKOFF = (0.5, 1.5)


class AIGateway:
    @property
    def available(self) -> bool:
        return bool(settings.llm_api_key)

    @property
    def vision_available(self) -> bool:
        return self.available  # 同厂商多模态模型共享Key（PRD 6.2）

    async def chat(
        self,
        messages: list[dict],
        model: Optional[str] = None,
        json_mode: bool = False,
        timeout: float = 30.0,
        max_retries: int = 1,
    ) -> dict:
        """统一对话调用。返回 {ok, content?, usage?, elapsed_ms?, error?}
        网络异常/5xx 自动退避重试 max_retries 次；其余（4xx等）不重试。"""
        if not self.available:
            return {"ok": False, "error": "LLM未配置（.env中LLM_API_KEY为空）"}

        payload = {
            "model": model or settings.llm_model,
            "messages": messages,
            "temperature": settings.llm_temperature,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        started = time.monotonic()
        resp: Optional[httpx.Response] = None
        last_error = ""
        for attempt in range(max_retries + 1):
            req_timeout = timeout * (2 ** attempt)
            try:
                resp = await _client.post(
                    f"{settings.llm_base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.llm_api_key}"},
                    json=payload,
                    timeout=req_timeout,
                )
            except Exception as exc:  # 网络/超时异常
                last_error = f"调用异常: {exc}"
                resp = None
                if attempt < max_retries:
                    await asyncio.sleep(_RETRY_BACKOFF[min(attempt, len(_RETRY_BACKOFF) - 1)])
                    continue
                break
            if resp.status_code >= 500 and attempt < max_retries:
                last_error = f"HTTP {resp.status_code}"
                await asyncio.sleep(_RETRY_BACKOFF[min(attempt, len(_RETRY_BACKOFF) - 1)])
                continue
            break

        elapsed = int((time.monotonic() - started) * 1000)
        if resp is None:
            self._audit(model=payload["model"], elapsed_ms=elapsed, ok=False, error=last_error)
            return {"ok": False, "error": last_error, "elapsed_ms": elapsed}
        if resp.status_code != 200:
            self._audit(model=payload["model"], elapsed_ms=elapsed, ok=False,
                        error=f"HTTP {resp.status_code}")
            return {"ok": False, "error": f"HTTP {resp.status_code}", "elapsed_ms": elapsed}

        try:
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            if not isinstance(content, str) or not content.strip():
                raise ValueError("content为空")
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            self._audit(model=payload["model"], elapsed_ms=elapsed, ok=False,
                        error=f"响应结构异常: {exc}")
            return {"ok": False, "error": f"模型响应结构异常: {exc}", "elapsed_ms": elapsed}
        usage = data.get("usage", {})
        self._audit(model=payload["model"], elapsed_ms=elapsed, ok=True,
                    prompt_tokens=usage.get("prompt_tokens", 0),
                    completion_tokens=usage.get("completion_tokens", 0))
        return {"ok": True, "content": content, "usage": usage, "elapsed_ms": elapsed}

    async def chat_json(self, system: str, user: str, **kw) -> dict:
        """JSON模式调用并解析，失败返回 ok=False"""
        resp = await self.chat(
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            json_mode=True,
            **kw,
        )
        if not resp["ok"]:
            return resp
        parsed = self.extract_json(resp["content"])
        if parsed is None:
            self._audit(model="json-parse", elapsed_ms=0, ok=False, error="JSON解析失败")
            return {"ok": False, "error": "模型输出无法解析为JSON"}
        return {"ok": True, "data": parsed, "usage": resp.get("usage", {}),
                "elapsed_ms": resp.get("elapsed_ms", 0)}

    async def vision_json(self, system: str, image_b64: str, mime: str = "jpeg") -> dict:
        """多模态调用（小票识别管线，PRD 6.5）"""
        messages = [
            {"role": "system", "content": system},
            {"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": f"data:image/{mime};base64,{image_b64}"}},
                {"type": "text", "text": "识别这张小票"},
            ]},
        ]
        resp = await self.chat(messages, model=settings.llm_vision_model, json_mode=True)
        if not resp["ok"]:
            return resp
        parsed = self.extract_json(resp["content"])
        if parsed is None:
            return {"ok": False, "error": "小票识别结果解析失败"}
        return {"ok": True, "data": parsed, "usage": resp.get("usage", {})}

    @staticmethod
    def extract_json(text: str) -> Optional[dict]:
        """从 ```json / ``` / 裸{} 中抽取JSON"""
        if not text:
            return None
        m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
        candidates = [m.group(1)] if m else []
        m2 = re.search(r"(\{.*\})", text, re.S)
        if m2:
            candidates.append(m2.group(1))
        for c in candidates:
            try:
                return json.loads(c)
            except Exception:
                continue
        return None

    @staticmethod
    def _audit(model: str, elapsed_ms: int, ok: bool, **extra) -> None:
        record = {"ts": time.strftime("%Y-%m-%dT%H:%M:%S"), "model": model,
                  "elapsed_ms": elapsed_ms, "ok": ok, **extra}
        logger.info("AI_AUDIT {}", json.dumps(record, ensure_ascii=False))
        log_path = _audit_log_path()
        try:
            log_path.parent.mkdir(parents=True, exist_ok=True)
            with open(log_path, "a", encoding="utf-8") as f:
                f.write(json.dumps(record, ensure_ascii=False) + "\n")
        except Exception as exc:
            logger.warning("AI审计日志落盘失败（{}）: {}", log_path, exc)


gateway = AIGateway()
