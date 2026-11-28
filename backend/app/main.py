# FastAPI装配：CORS白名单 + 路由注册 + 静态前端托管（PRD 8.1接入纪律）
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .api.main import router
from .database import init_db
from .services.amap_service import amap_mcp
from .services.llm_service import close_client

_ROOT = Path(__file__).resolve().parents[2]
_DIST = _ROOT / "frontend" / "dist"  # React TSX PWA 构建产物
_UPLOADS = _ROOT / "data" / "uploads"  # 上传文件（头像/笔记图片），绝对路径防CWD漂移


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # 建表/轻量迁移/种子数据只在启动时执行一次，路由处理器不再逐请求调用
    init_db()
    # 预热高德MCP子进程（后台任务不阻塞启动）：避免首个规划请求承担进程拉起延迟
    if amap_mcp.available:
        asyncio.create_task(amap_mcp.call_tool("maps_weather", {"city": "成都"}))
    mode = "TSX PWA" if (_DIST / "index.html").exists() else "前端未构建"
    print(f"途伴Demo已启动：http://127.0.0.1:8000 （前端模式：{mode}，接口文档 /docs）")
    yield
    # 关闭阶段：释放LLM网关连接池
    await close_client()


app = FastAPI(title="途伴Demo", version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

# 上传文件静态托管：data/uploads -> /uploads
_UPLOADS.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(_UPLOADS)), name="uploads")

if (_DIST / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(_DIST), html=True), name="web")
else:
    @app.get("/", include_in_schema=False)
    def index():
        return {"ok": False, "message": "前端未构建：cd frontend && npm run build"}
