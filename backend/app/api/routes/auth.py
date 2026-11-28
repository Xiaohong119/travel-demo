# 登录与用户接口（PRD 5.7：手机号+验证码；Demo为模拟验证码+内存token，生产换JWT+短信服务）
import secrets
import time
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from sqlalchemy import select

from ...database import SessionLocal
from ...models import LoginIn, NicknameIn, RequestCodeIn, User, UserOut

router = APIRouter()

# 登录会话（Demo为内存token+模拟验证码）
_CODE_TTL = 300  # 验证码5分钟有效
_sms_codes: dict[str, dict] = {}   # phone -> {code, expires}
_sessions: dict[str, int] = {}     # token -> user_id

UPLOAD_DIR = Path("data") / "uploads"
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}

def _current_user(db, token: Optional[str]) -> User | None:
    if not token or token not in _sessions:
        return None
    return db.scalar(select(User).where(User.id == _sessions[token], User.deleted.is_(False)))


@router.post("/auth/request-code")
def auth_request_code(req: RequestCodeIn):
    """请求验证码。演示模式直接返回验证码（生产接短信服务，前端仅提示已发送）"""
    code = f"{secrets.randbelow(1000000):06d}"
    _sms_codes[req.phone] = {"code": code, "expires": time.time() + _CODE_TTL}
    return {"ok": True, "message": "验证码已发送（演示模式直接显示）", "demo_code": code}


@router.post("/auth/login", response_model=UserOut)
def auth_login(req: LoginIn):
    record = _sms_codes.get(req.phone)
    if not record or record["expires"] < time.time():
        raise HTTPException(400, "验证码已过期，请重新获取")
    if record["code"] != req.code:
        raise HTTPException(400, "验证码错误")
    del _sms_codes[req.phone]
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.phone == req.phone, User.deleted.is_(False)))
        if not u:
            u = User(phone=req.phone, nickname=f"旅行者{req.phone[-4:]}")
            db.add(u)
            db.commit()
        token = secrets.token_hex(16)
        _sessions[token] = u.id
        return UserOut(id=u.id, phone=u.phone, nickname=u.nickname, avatar_url=u.avatar_url, token=token)


@router.get("/auth/me", response_model=UserOut)
def auth_me(token: str = ""):
    with SessionLocal() as db:
        u = _current_user(db, token)
        if not u:
            raise HTTPException(401, "未登录或登录已过期")
        return UserOut(id=u.id, phone=u.phone, nickname=u.nickname, avatar_url=u.avatar_url)


@router.post("/auth/logout")
def auth_logout(token: str = ""):
    _sessions.pop(token, None)
    return {"ok": True}


@router.put("/users/me", response_model=UserOut)
def update_me(req: NicknameIn, token: str = ""):
    with SessionLocal() as db:
        u = _current_user(db, token)
        if not u:
            raise HTTPException(401, "未登录或登录已过期")
        u.nickname = req.nickname
        db.commit()
        return UserOut(id=u.id, phone=u.phone, nickname=u.nickname, avatar_url=u.avatar_url)


async def _save_image(file: UploadFile, subdir: str, user_label: str = "") -> str:
    """通用图片保存：校验类型与大小，存 data/uploads/{subdir}，返回可访问URL"""
    if file.content_type not in IMAGE_TYPES:
        raise HTTPException(400, "仅支持 jpg/png/webp 图片")
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(400, "图片超过5MB限制")
    out_dir = UPLOAD_DIR / subdir
    out_dir.mkdir(parents=True, exist_ok=True)
    name = f"{user_label}{int(time.time()*1000)}_{secrets.token_hex(4)}.{IMAGE_TYPES[file.content_type]}"
    (out_dir / name).write_bytes(data)
    return f"/uploads/{subdir}/{name}"


@router.post("/users/avatar", response_model=UserOut)
async def upload_avatar(avatar: UploadFile = File(...), token: str = ""):
    """头像上传（PRD 5.7个人资料）：存 data/uploads/avatars，更新用户头像"""
    with SessionLocal() as db:
        u = _current_user(db, token)
        if not u:
            raise HTTPException(401, "未登录或登录已过期")
        url = await _save_image(avatar, "avatars", f"u{u.id}_")
        u.avatar_url = url
        db.commit()
        return UserOut(id=u.id, phone=u.phone, nickname=u.nickname, avatar_url=u.avatar_url)


@router.post("/upload")
async def upload_image(file: UploadFile = File(...)):
    """笔记图片上传（PRD 5.9 GN-04：发布器选图，至多9张由前端控制）"""
    url = await _save_image(file, "guides")
    return {"ok": True, "url": url}
