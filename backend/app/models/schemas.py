from typing import List, Optional

from pydantic import BaseModel, Field


class PlanRequest(BaseModel):
    query: str = Field(min_length=2, max_length=500)


class PlanItem(BaseModel):
    time_slot: str = ""
    title: str
    type: str = "sight"
    est_cost: float = 0
    transport: str = ""
    note: str = ""
    poi_id: str = ""
    lng: Optional[float] = None
    lat: Optional[float] = None


class PlanDay(BaseModel):
    day_index: int
    items: List[PlanItem] = []


class PlanResponse(BaseModel):
    source: str  # ai / template
    degraded: bool
    params: dict = {}
    destination: str = ""
    days: List[PlanDay] = []
    total_est_cost: float = 0
    issues: List[str] = []
    quota_left: Optional[int] = None  # 当日生成额度剩余（产品侧额度可见性）


class TripSaveRequest(BaseModel):
    destination: str
    start_date: str
    days: int = 1
    companions: str = "独自"
    total_budget: float = 0
    total_est_cost: float = 0
    source: str = "ai"
    plan: List[PlanDay] = []


class TripSummaryOut(BaseModel):
    id: int
    title: str
    destination: str
    start_date: str
    days: int
    companions: str
    status: str
    total_budget: float
    total_est_cost: float
    spent_cny: float = 0


class TripDetailOut(TripSummaryOut):
    diary_text: str = ""
    items: List[dict] = []
    checklist: List[dict] = []


class ExpenseIn(BaseModel):
    trip_id: Optional[int] = None
    amount: float = Field(gt=0)
    currency: str = "CNY"
    category: str = "其他"
    merchant: str = ""
    note: str = ""


class PhotoSuggestion(BaseModel):
    ok: bool
    message: str = ""
    merchant: str = ""
    amount: float = 0
    category: str = "餐饮"
    expense_date: str = ""


class GuideIn(BaseModel):
    """攻略笔记发布（PRD 5.9 GN-03/04：唯一入口中央+号的发布器；images为上传后URL，至多9张）"""
    title: str = Field(min_length=2, max_length=64)
    content: str = Field(min_length=5, max_length=3000)
    cover: str = "🏞️"
    images: List[str] = Field(default=[], max_length=9)
    poi_title: str = Field(default="", max_length=64)  # 选填：未关联则标记「用户自述」
    poi_city: str = Field(default="成都", max_length=32)
    author: str = Field(default="旅行者", max_length=32)


class GuideLikeIn(BaseModel):
    """笔记点赞（一个客户端client_id只能赞一次）"""
    client_id: str = Field(min_length=4, max_length=64)


class AssembleItem(BaseModel):
    """选点组装的候选POI（PRD 5.1主路径：从发现Tab/地图勾选）"""
    poi_id: str = ""
    title: str
    type: str = "sight"
    lng: float = 0
    lat: float = 0
    est_cost: float = 0
    open: str = ""


class AssembleRequest(BaseModel):
    destination: str
    days: int = 0  # 0=按景点数自动排
    companions: str = "独自"
    pois: List[AssembleItem] = Field(min_length=1)


class AssistantRequest(BaseModel):
    """统一AI助手对话（PRD 6.1 A-08：唯一对话入口，技能路由）"""
    message: str = Field(min_length=1, max_length=500)
    trip_id: Optional[int] = None


class AssistantResponse(BaseModel):
    ok: bool
    intent: str = "chat"  # plan/rank/expenses/chat/blocked/quota
    reply: str = ""
    plan: Optional[PlanResponse] = None
    rank: Optional[dict] = None
    expenses: Optional[dict] = None
    quota_left: int = 0


class RequestCodeIn(BaseModel):
    phone: str = Field(pattern=r"^1\d{10}$")


class LoginIn(BaseModel):
    phone: str = Field(pattern=r"^1\d{10}$")
    code: str = Field(min_length=4, max_length=6)


class UserOut(BaseModel):
    id: int
    phone: str
    nickname: str
    avatar_url: str
    token: Optional[str] = None  # 仅登录响应返回；生产换JWT


class NicknameIn(BaseModel):
    nickname: str = Field(min_length=1, max_length=32)


class GuideImagesIn(BaseModel):
    images: List[str] = Field(default=[], max_length=9)


class ChecklistEditIn(BaseModel):
    title: str = Field(min_length=1, max_length=60)


class TripItemIn(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    day_index: int = Field(ge=1, le=30)
    time_slot: str = ""
    type: str = "sight"
    lng: float = 0
    lat: float = 0
    est_cost: float = 0


class ChecklistAddIn(BaseModel):
    trip_id: int
    category: str = Field(min_length=1, max_length=16)  # 分组名：自由命名（自定义分组）
    title: str = Field(min_length=1, max_length=60)
    remind_days: int = 0


class ChecklistGroupRenameIn(BaseModel):
    from_name: str = Field(min_length=1, max_length=16)
    to_name: str = Field(min_length=1, max_length=16)
