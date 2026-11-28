import pathlib

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from .config import settings

pathlib.Path("data").mkdir(exist_ok=True)
pathlib.Path("logs").mkdir(exist_ok=True)

engine = create_engine(
    settings.db_url,
    connect_args={"check_same_thread": False}
    if settings.db_url.startswith("sqlite")
    else {},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def init_db() -> None:
    from .models import Base, Guide

    Base.metadata.create_all(engine)
    # 轻量列迁移（Demo/SQLite）：create_all不会给已有表加新列
    from sqlalchemy import func, select, text

    if settings.db_url.startswith("sqlite"):
        with engine.begin() as conn:
            cols = [r[1] for r in conn.execute(text("PRAGMA table_info(guides)"))]
            if "images" not in cols:
                conn.execute(text("ALTER TABLE guides ADD COLUMN images TEXT DEFAULT ''"))
    # 种子攻略笔记：仅首次播种（GN-08 冷启动，运营后台发布形态）
    with SessionLocal() as db:
        count = db.scalar(select(func.count(Guide.id))) or 0
        if count == 0:
            from .seed_guides import SEED_GUIDES
            from .models import Guide as G

            for s in SEED_GUIDES:
                db.add(G(**s))
            db.commit()
