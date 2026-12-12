from datetime import datetime, timedelta, timezone
from jose import jwt, JWTError
from passlib.context import CryptContext
from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from .config import settings
from .db import SessionLocal
from .models import AdminUser

pwd = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
oauth2 = OAuth2PasswordBearer(tokenUrl="/v1/auth/login")

def hash_password(raw: str) -> str:
    return pwd.hash(raw)

def verify_password(raw: str, hashed: str) -> bool:
    try:
        return pwd.verify(raw, hashed)
    except Exception:
        return False

def issue_token(subject: str, admin_id: int = 0, role: str = "admin", token_version: int = 0) -> str:
    return jwt.encode({"sub": subject, "uid": admin_id, "role": role, "tv": token_version,
                       "exp": datetime.now(timezone.utc) + timedelta(hours=8)},
                      settings.secret_key, algorithm="HS256")

def current_admin(token: str = Depends(oauth2)):
    try:
        data = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
        admin_id = int(data.get("uid", 0))
        if not admin_id:
            raise ValueError()
    except (JWTError, ValueError, TypeError):
        raise HTTPException(401, "Phiên đăng nhập không hợp lệ")
    db = SessionLocal()
    try:
        user = db.get(AdminUser, admin_id)
        if (not user or not user.enabled or user.username != data.get("sub")
                or int(data.get("tv", -1)) != user.token_version):
            raise HTTPException(401, "Phiên đăng nhập đã hết hiệu lực")
        return {"id": user.id, "username": user.username, "role": user.role}
    finally:
        db.close()

def require_roles(*roles):
    def dependency(admin=Depends(current_admin)):
        if admin["role"] not in roles:
            raise HTTPException(403, "Bạn không có quyền thực hiện thao tác này")
        return admin
    return dependency

def encrypt_secret(value: str) -> str:
    return Fernet(settings.bot_token_encryption_key.encode()).encrypt(value.encode()).decode()

def decrypt_secret(value: str) -> str:
    return Fernet(settings.bot_token_encryption_key.encode()).decrypt(value.encode()).decode()
