# 高德服务：MCP客户端封装（PRD 8.2地图选型"生产升级路径"的实现）
# 单实例共享一个 amap-mcp-server 子进程；调用失败永不抛出——返回None，由调用方兜底
import asyncio
import json
import os
import time
from contextlib import AsyncExitStack

from loguru import logger
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from ..config import settings

# 启动失败熔断冷却（秒）：冷却期内 available=False，过后允许重试连接，
# 避免首次网络抖动/子进程慢启动导致整个进程生命周期失去实时POI能力
_FAIL_COOLDOWN = 60.0


class AmapMCP:
    def __init__(self):
        self._session: ClientSession | None = None
        self._stack: AsyncExitStack | None = None
        self._lock = asyncio.Lock()
        self._tool_names: list[str] = []
        self._failed = False
        self._failed_at = 0.0

    @property
    def available(self) -> bool:
        if not settings.amap_key:
            return False
        # 熔断冷却中不可用；冷却过后放行，由 _ensure 重试连接
        if self._failed and time.monotonic() - self._failed_at < _FAIL_COOLDOWN:
            return False
        return True

    async def _ensure(self) -> None:
        if self._session is not None:
            return
        env = {**os.environ, "AMAP_MAPS_API_KEY": settings.amap_key}
        params = StdioServerParameters(command="uvx", args=["amap-mcp-server"], env=env)
        try:
            self._stack = AsyncExitStack()
            read, write = await self._stack.enter_async_context(stdio_client(params))
            session = await self._stack.enter_async_context(ClientSession(read, write))
            await session.initialize()
            listed = await session.list_tools()
            self._session = session
            self._tool_names = [t.name for t in listed.tools]
            self._failed = False
            logger.info("amap-mcp-server 启动成功, 工具数: {}", len(self._tool_names))
        except Exception as exc:
            self._failed = True
            self._failed_at = time.monotonic()
            # 清理半初始化的栈，保证冷却后的重试从干净状态开始
            if self._stack is not None:
                try:
                    await self._stack.aclose()
                except Exception:
                    pass
                self._stack = None
            logger.warning("amap-mcp-server 启动失败（{:.0f}s后允许重试，期间兜底种子库）: {}",
                           _FAIL_COOLDOWN, exc)

    async def call_tool(self, tool: str, args: dict):
        try:
            # 锁只保护子进程连接建立；call_tool 本身可并发（ClientSession 并发安全）
            async with self._lock:
                await self._ensure()
            if self._session is None or tool not in self._tool_names:
                return None
            result = await self._session.call_tool(tool, args)
        except Exception as exc:
            logger.warning("amap mcp 调用失败 {} {}: {}", tool, args, exc)
            # 会话异常（子进程崩溃/管道断开）：废弃旧会话并熔断，冷却后 _ensure 会重连
            await self._reset_session()
            return None
        try:
            texts = [c.text for c in result.content if hasattr(c, "text")]
            return json.loads("".join(texts))
        except Exception:
            return None

    async def _reset_session(self) -> None:
        """废弃当前会话（调用方持锁与否均安全，内部串行化清理）"""
        self._session = None
        self._tool_names = []
        self._failed = True
        self._failed_at = time.monotonic()
        if self._stack is not None:
            try:
                await self._stack.aclose()
            except Exception:
                pass
            self._stack = None

    async def search_poi(self, city: str, keywords: str, count: int = 5) -> list[dict] | None:
        """实时POI搜索：maps_text_search。失败返回None。"""
        data = await self.call_tool("maps_text_search",
                                    {"keywords": keywords, "city": city, "citylimit": True})
        if not data:
            return None
        pois = data.get("pois") or []
        return pois[:count]

    async def weather(self, city: str) -> dict | None:
        return await self.call_tool("maps_weather", {"city": city})


amap_mcp = AmapMCP()
