from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Trip(Base, TimestampMixin):
    __tablename__ = "trips"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(128))
    destination: Mapped[str] = mapped_column(String(64))
    start_date: Mapped[str] = mapped_column(String(16))
    days: Mapped[int] = mapped_column(Integer, default=1)
    companions: Mapped[str] = mapped_column(String(32), default="独自")
    total_budget: Mapped[float] = mapped_column(Float, default=0)
    total_est_cost: Mapped[float] = mapped_column(Float, default=0)
    status: Mapped[str] = mapped_column(String(16), default="confirmed")  # confirmed/finished
    source: Mapped[str] = mapped_column(String(16), default="ai")  # ai/template/manual
    diary_text: Mapped[str] = mapped_column(Text, default="")

    items: Mapped[list["ItineraryItem"]] = relationship(back_populates="trip")
    expenses: Mapped[list["Expense"]] = relationship(back_populates="trip")


class ItineraryItem(Base, TimestampMixin):
    __tablename__ = "itinerary_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id"))
    day_index: Mapped[int] = mapped_column(Integer, default=1)
    time_slot: Mapped[str] = mapped_column(String(32), default="")
    title: Mapped[str] = mapped_column(String(128))
    type: Mapped[str] = mapped_column(String(16), default="sight")  # sight/meal/hotel
    poi_id: Mapped[str] = mapped_column(String(64), default="")
    lng: Mapped[float] = mapped_column(Float, default=0)
    lat: Mapped[float] = mapped_column(Float, default=0)
    est_cost: Mapped[float] = mapped_column(Float, default=0)
    transport: Mapped[str] = mapped_column(String(128), default="")
    note: Mapped[str] = mapped_column(String(255), default="")

    trip: Mapped["Trip"] = relationship(back_populates="items")


class Expense(Base, TimestampMixin):
    __tablename__ = "expenses"

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id"))
    amount: Mapped[float] = mapped_column(Float, default=0)
    currency: Mapped[str] = mapped_column(String(8), default="CNY")
    amount_cny: Mapped[float] = mapped_column(Float, default=0)
    category: Mapped[str] = mapped_column(String(16), default="其他")
    merchant: Mapped[str] = mapped_column(String(128), default="")
    poi_title: Mapped[str] = mapped_column(String(128), default="")
    note: Mapped[str] = mapped_column(String(255), default="")

    trip: Mapped["Trip"] = relationship(back_populates="expenses")


class ChecklistItem(Base, TimestampMixin):
    __tablename__ = "checklist_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id"))
    category: Mapped[str] = mapped_column(String(16), default="prep")  # prep/plan/shopping
    title: Mapped[str] = mapped_column(String(128))
    checked: Mapped[bool] = mapped_column(Boolean, default=False)
    remind_days: Mapped[int] = mapped_column(Integer, default=0)  # 提前提醒天数，0为不提醒


class Guide(Base, TimestampMixin):
    """攻略笔记（PRD 5.9 GN：UGC发布，唯一入口中央+号；先审后发+信任分级）"""
    __tablename__ = "guides"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(128))
    content: Mapped[str] = mapped_column(Text, default="")
    cover: Mapped[str] = mapped_column(String(16), default="🏞️")  # 无图时的emoji兜底封面
    images: Mapped[str] = mapped_column(Text, default="")  # JSON数组：上传图片URL（至多9张）
    poi_title: Mapped[str] = mapped_column(String(128), default="")
    poi_city: Mapped[str] = mapped_column(String(32), default="")
    author: Mapped[str] = mapped_column(String(32), default="旅行者")
    status: Mapped[str] = mapped_column(String(16), default="published")  # published/blocked（先审后发）
    verified: Mapped[bool] = mapped_column(Boolean, default=False)  # 信任分级：系统数据验证到访（PRD 5.8）
    likes: Mapped[int] = mapped_column(Integer, default=0)


class GuideLike(Base, TimestampMixin):
    """笔记点赞记录：一个客户端(client_id)对一篇笔记只能点赞一次"""
    __tablename__ = "guide_likes"
    __table_args__ = (UniqueConstraint("guide_id", "client_id", name="uq_guide_client"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    guide_id: Mapped[int] = mapped_column(ForeignKey("guides.id"))
    client_id: Mapped[str] = mapped_column(String(64))


class User(Base, TimestampMixin):
    """用户（PRD 5.7：手机号+验证码主账号；Demo为内存token，生产换JWT）"""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    phone: Mapped[str] = mapped_column(String(16), unique=True)
    nickname: Mapped[str] = mapped_column(String(32), default="")
    avatar_url: Mapped[str] = mapped_column(String(255), default="")
