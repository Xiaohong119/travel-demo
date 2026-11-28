<div align="center">

# 途伴 · 一站式 AI 旅行助手

**一句话生成行程 → 保存 → 地图看路线 → 快捷记账 → 旅行回忆**

[![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-FF7F50?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![License](https://img.shields.io/badge/License-MIT-yellow)](#license)

按 PRD V1.2 企业级纪律实现的 P0 主线 Demo。
后端 FastAPI + SQLAlchemy 2.0（SQLite），前端 React TSX PWA，模型调用走 OpenAI 兼容协议（默认 DashScope/qwen），实时 POI 走高德 MCP。

</div>

---

## 目录

- [功能特性](#功能特性)
- [技术栈](#技术栈)
- [系统架构](#系统架构)
- [快速开始](#快速开始)
- [环境变量](#环境变量)
- [API 一览](#api-一览)
- [项目结构](#项目结构)
- [AI 架构：三道防线 + Grounding](#ai-架构三道防线--grounding)
- [降级策略](#降级策略)
- [企业纪律](#企业纪律)
- [测试](#测试)
- [生产升级路径](#生产升级路径)
- [明确不做（Demo 范围纪律）](#明确不做demo-范围纪律)
- [License](#license)

## 功能特性

| 模块 | 说明 |
|---|---|
| 🗺️ **一句话生成行程** | 自然语言输入 → 参数抽取 → LLM 规划 → 校验 → 结构化行程 JSON |
| 📍 **地图路线可视化** | 高德 JS API 渲染行程路线，未配置 Key 自动降级为路线列表模式 |
| 💰 **快捷记账** | 手动/拍照记账，多币种换算，按行程聚合统计 |
| 🧭 **统一助手** | 单入口 `POST /api/assistant/chat`：LLM 意图分类 → 查榜/查账/规划/闲聊四路分发 |
| 📖 **旅行攻略** | 城市攻略种子库 + POI 详情检索 |
| 📱 **PWA** | React TSX + Vite，手机浏览器「添加到主屏幕」即得 App 级体验 |
| 🔐 **内容安全** | 敏感词过滤（Demo 词表，生产可接内容安全云服务） |
| 🧾 **AI 审计** | 每次 LLM 调用记录模型/耗时/token/成败到按日轮转的 JSONL 日志 |

<!-- 截图区：把截图放到 docs/screenshots/ 后取消注释 -->
<!-- <p align="center">
  <img src="docs/screenshots/home.png" width="45%" alt="首页" />
  <img src="docs/screenshots/map.png" width="45%" alt="地图路线" />
</p> -->

## 技术栈

| 层 | 技术 |
|---|---|
| 后端框架 | FastAPI + Uvicorn |
| ORM / 数据库 | SQLAlchemy 2.0 + SQLite（Schema 与 PostgreSQL 同构，可零改代码迁移） |
| 配置管理 | pydantic-settings（环境变量优先，`.env` 文件兜底） |
| LLM 接入 | OpenAI 兼容协议（默认阿里云 DashScope qwen 系列，可换智谱 GLM / DeepSeek） |
| 实时 POI | 高德 MCP（amap-mcp-server 子进程客户端） |
| 前端 | React 18 + TypeScript + Vite（PWA） |
| 日志 | loguru + 自研 AI 调用审计日志（按日轮转 JSONL） |
| 测试 | pytest 冒烟测试（不起服务、不调外部 API） |

## 系统架构

```
┌─────────────────────────┐         ┌──────────────────────────────┐
│  React TSX PWA (Vite)   │  HTTP   │  FastAPI 后端 (port 8000)    │
│  行程/地图/记账/助手      │ ◄─────► │  CORS 白名单 + 静态托管        │
└─────────────────────────┘         └──────────┬───────────────────┘
                                               │
                    ┌──────────────────────────┼──────────────────────┐
                    ▼                          ▼                      ▼
             ┌─────────────┐          ┌────────────────┐     ┌─────────────┐
             │ AI 网关      │          │ AmapMCP 客户端  │     │ SQLite      │
             │ llm_service │          │ amap_service   │     │ SQLAlchemy  │
             │ 重试/审计/降级│          │ 熔断/自愈       │     │ 2.0         │
             └──────┬──────┘          └───────┬────────┘     └─────────────┘
                    ▼                         ▼
             OpenAI 兼容 LLM            高德 amap-mcp-server
             (DashScope/GLM/DeepSeek)   实时 POI 检索
```

## 快速开始

### 环境要求

- Python ≥ 3.10
- Node.js ≥ 18（仅前端开发/构建需要）
- Git

### 1. 克隆并安装

```bash
git clone <your-repo-url>
cd tuban-demo

# 后端依赖
pip install -r backend/requirements.txt

# 前端依赖（可选：开发模式需要，纯体验可跳过，用后端托管的构建产物）
cd frontend && npm install
```

### 2. 配置环境变量（可选，不配置也能跑）

```bash
cd backend
cp .env.example .env   # Windows: copy .env.example .env
# 编辑 .env，填入 LLM_API_KEY / AMAP_KEY
```

### 3. 启动

```bash
# 方式一：一条命令（推荐）
python run.py

# 方式二：uvicorn 开发模式（热重载）
cd backend && uvicorn app.main:app --reload --port 8000
```

打开 <http://127.0.0.1:8000> 即可体验；接口文档：<http://127.0.0.1:8000/docs>

前端开发模式（可选）：

```bash
cd frontend
npm run dev    # http://localhost:5173，已配置 CORS 白名单
npm run build  # 构建产物由后端静态托管
```

健康检查：`GET /api/health`（回显各依赖配置状态，AMAP_KEY 为公开设计的 Web 端 JS Key）。

## 环境变量

所有密钥只经环境变量注入，代码库零密钥。复制 `backend/.env.example` 为 `backend/.env` 后填写：

| 变量 | 必填 | 默认值 | 说明 |
|---|---|---|---|
| `LLM_API_KEY` | ❌ | 空 | 阿里云 DashScope API Key；留空则 AI 全部走模板降级 |
| `LLM_BASE_URL` | ❌ | DashScope 兼容地址 | 换智谱 GLM / DeepSeek 只需改此项与 `LLM_MODEL` |
| `LLM_MODEL` | ❌ | `qwen-turbo` | 想要更强规划质量可换 `qwen-plus` / `glm-4.6` |
| `LLM_VISION_MODEL` | ❌ | `qwen-vl-plus` | 拍照记账用的视觉模型 |
| `LLM_TEMPERATURE` | ❌ | `0.3` | 模型温度 |
| `AMAP_KEY` | ❌ | 空 | 高德 Web 端 JS Key；留空时地图降级为路线列表模式 |
| `AMAP_WEB_KEY` | ❌ | 空 | 高德 Web 服务 Key（REST 取 POI 图片/详情；与 JS Key 类型不通用） |
| `DB_URL` | ❌ | SQLite | 上线改 PostgreSQL 连接串即可，ORM 同构零改代码 |

## API 一览

六个领域路由，全部挂在 `/api` 前缀下：

| 路由 | 前缀 | 职责 |
|---|---|---|
| `assistant.py` | `/api/assistant` | 统一助手：意图分类（LLM json_mode，8s 超时）→ 查榜/查账/规划/闲聊四路分发，分类失败回退关键词规则 |
| `trip.py` | `/api/trip` | 行程生成 `/plan`、行程组装 AI 补全、行程管理 |
| `expense.py` | `/api/expense` | 记账、多币种换算、行程账单聚合 |
| `guide.py` | `/api/guide` | 城市攻略 |
| `poi.py` | `/api/poi` | POI 检索（种子库 + 高德 MCP 实时） |
| `auth.py` | `/api/auth` | 账号体系（Demo 期单用户起步） |

额度护栏：每日 50 次额度统一护住所有触发 LLM 的入口（`/assistant/chat`、`/plan`、`/itineraries/assemble`）；敏感词拦截不计费，未触达 LLM 的请求自动回补；额度用完时降级为真实数据模板并明示「明日恢复」。Demo 内存态，重启清零。

## 项目结构

```
tuban-demo/
├── run.py                          # 一条命令启动入口
├── backend/
│   ├── requirements.txt
│   ├── .env.example                # 环境变量模板（.env 不入库）
│   ├── app/
│   │   ├── main.py                 # FastAPI 装配：CORS + 路由 + 静态托管 + lifespan（建表/种子仅启动一次）
│   │   ├── config.py               # pydantic-settings 配置（backend/.env → 根 .env，环境变量优先）
│   │   ├── prompts.py              # 所有 system 提示词集中管理
│   │   ├── database.py             # engine/SessionLocal + init_db（建表、轻量列迁移、种子攻略）
│   │   ├── safety.py               # 内容安全：敏感词过滤
│   │   ├── validator.py            # 校验层：POI 白名单 + 时间逻辑（四道防线代码对应物）
│   │   ├── seed_pois.py            # 种子 POI 库（成都/北京/杭州/上海，真实知名地点）
│   │   ├── seed_guides.py          # 种子攻略库
│   │   ├── models/                 # SQLAlchemy 2.0 实体 + Pydantic Schema
│   │   ├── agents/
│   │   │   └── trip_planner_agent.py  # 行程规划 Agent：抽取→组装→LLM选点→校验→增强→模板降级
│   │   ├── services/
│   │   │   ├── llm_service.py      # AI 网关：连接复用、退避重试、JSON 抽取、审计落盘
│   │   │   └── amap_service.py     # 高德 MCP 子进程客户端：熔断 60s 冷却重试、永不抛出
│   │   └── api/routes/             # assistant / trip / expense / guide / poi / auth 六个领域路由
│   └── tests/
│       └── test_smoke.py           # 冒烟测试（31 个用例，不起服务、不调外部 API）
├── frontend/                       # React TSX PWA（Vite）
│   ├── src/
│   ├── public/
│   └── package.json
├── logs/                           # AI 审计日志 ai_audit-YYYYMMDD.jsonl（运行时生成，不入库）
└── data/                           # SQLite 库与上传文件（运行时生成，不入库）
```

## AI 架构：三道防线 + Grounding

```
一句话需求
   │
   ▼
参数抽取（规则：城市/天数/人均预算/同行人）
   │
   ▼
候选 POI 组装（grounding）：种子库全量 + 高德 MCP 实时检索 top-N 补充
   │  ← prompt 明令：title 只能从候选清单逐字选择，禁止编造
   ▼
LLM 生成（JSON 模式）──失败/未配置──► 模板降级（种子库轮转排布，绝不伪造坐标）
   │
   ▼
校验层 validate_plan：① POI 白名单 ② 时间逻辑（重叠/倒序标注）
                       ③ 预算闭环（超出人均预算显式标注，不静默）
   ▼
高德实时增强（并发限速；名称一致性 + 坐标偏移双校验，不通过保留原值）
   │
   ▼
响应带 source=ai|template、degraded、issues、quota_left（逐条明示降级原因）
```

## 降级策略

| 场景 | 无 Key / 超限时的行为 |
|---|---|
| 生成行程 | 返回**真实数据模板行程**（种子 POI 库排布），绝不伪造坐标，明确标注「模板行程」 |
| 拍照记账 | 返回明确提示「未配置视觉模型 Key，请手动录入」 |
| 助手意图分类 | 回退关键词规则路由 |
| 当日额度用完 | `/plan` 与组装补全降级为模板/规则补全并明示「明日恢复」；chat 返回额度提示文案 |
| 地图 | 显示路线列表 + 配置指引 |

## 企业纪律

- **AI 网关层**（`services/llm_service.py`）：所有模型调用统一走网关，连接复用 + 网络异常/5xx 退避重试，记录模型/耗时/token 到审计日志，失败自动降级并在响应中明示
- **校验层**（`validator.py`）：LLM 输出必须通过 POI 白名单 + 时间逻辑校验才能成为草案——PRD 四道防线的代码对应物
- **Prompt 集中管理**（`prompts.py`）：所有 system 提示词唯一来源，业务代码只引用不内联
- **数据模型按上线标准**（`models/`）：SQLAlchemy 2.0 实体，字段与 PostgreSQL 同构，含时间戳与软删除，SQLite→PG 迁移零改表结构
- **分层装配**（`main.py`）：CORS 白名单、路由注册、静态托管分离；建表/种子只在 lifespan 启动时执行一次，路由处理器不逐请求建表

## 测试

```bash
cd backend
python -m pytest tests/ -q
```

31 个冒烟测试用例：不起服务、不调外部 API、不依赖密钥，CI 友好。

## 生产升级路径

1. **数据库**：改 `.env` 的 `DB_URL` 为 PostgreSQL 连接串（ORM 同构，零改代码）
2. **前端部署**：`npm run build` 后把 `dist/` 部署到 Vercel/Netlify，后端部署到 Render/Railway 免费档，前端 `.env` 填 `VITE_API_BASE` 指向公网后端
3. **POI 数据**：种子库 → 高德 MCP 实时检索已内置（`.env` 填 `AMAP_KEY` 启用）
4. **Agent 深度**：可升级为 OpenAI tools 协议的流式 tool-loop，让模型直接调 `search_poi`/`weather` 等工具
5. **助手额度**：进程内存态换 Redis 共享存储（支持多 worker、重启不失效）
6. **汇率**：演示固定汇率替换为汇率 API 每日更新
7. **强模型**：`LLM_MODEL` 换 `qwen-plus` / `glm-4.6` 提升规划质量
8. **账号体系**：手机号验证码登录——Demo 期单用户起步
9. **原生 App**（远期可选）：Expo（React Native，TSX 语法延续），预览用 Expo Go 免 Android Studio

## 明确不做（Demo 范围纪律）

多人协同、支付、语音输入、榜单 UGC 社区、离线地图。

## License

[MIT](LICENSE)（如需其他协议请自行替换）
