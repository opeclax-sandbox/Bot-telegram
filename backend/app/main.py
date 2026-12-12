import hashlib
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pyotp
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from aiogram import Bot as TgBot
from aiogram.exceptions import TelegramAPIError

from .config import settings
from .db import get_db, SessionLocal
from .models import AdminUser, Bot, BotUser, Campaign, Media, AuditLog, TwoFactorBackupCode
from .schemas import LoginIn, AdminIn, OtpIn, BotIn, CampaignIn, RecoveryEmailIn
from .security import current_admin, require_roles, issue_token, encrypt_secret, decrypt_secret, hash_password, verify_password
from .tasks import send_campaign
from .auth_hardening import router as auth_hardening_router, enforce_login_limits, record_login_failure, consume_backup_code, generate_backup_codes

app = FastAPI(title=settings.app_name, version="1.2.0")
app.include_router(auth_hardening_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[x.strip() for x in settings.cors_origins.split(",") if x.strip()],
    allow_credentials=True, allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
Path(settings.media_dir).mkdir(parents=True, exist_ok=True)

@app.on_event("startup")
def bootstrap_admin():
    db = SessionLocal()
    try:
        user = db.scalar(select(AdminUser).where(AdminUser.username == settings.admin_username))
        if user is None:
            db.add(AdminUser(
                username=settings.admin_username,
                password_hash=hash_password(settings.admin_password),
                recovery_email=settings.admin_recovery_email,
                role="admin",
                enabled=True,
            ))
            db.commit()
        elif not user.recovery_email and settings.admin_recovery_email:
            user.recovery_email = settings.admin_recovery_email
            db.commit()
    finally:
        db.close()

def audit(db: Session, action: str, detail: str = "", actor: str = "system"):
    db.add(AuditLog(action=action, detail=f"{actor}: {detail}"[:2000]))
    db.commit()

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/v1/auth/login")
def login(data: LoginIn, request: Request, db: Session = Depends(get_db)):
    enforce_login_limits(request, data.username)
    user = db.scalar(select(AdminUser).where(AdminUser.username == data.username))
    now = datetime.now(timezone.utc)
    if not user or not user.enabled:
        raise HTTPException(401, "Sai tài khoản hoặc mật khẩu")
    if user.locked_until:
        locked_until = user.locked_until
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)
        if locked_until > now:
            raise HTTPException(401, "Sai tài khoản hoặc mật khẩu")
        user.locked_until = None
        user.failed_login_attempts = 0
    if not verify_password(data.password, user.password_hash):
        record_login_failure(user, db)
        raise HTTPException(401, "Sai tài khoản hoặc mật khẩu")
    if user.totp_enabled:
        totp_ok = bool(data.otp_code and user.totp_secret and pyotp.TOTP(decrypt_secret(user.totp_secret)).verify(data.otp_code, valid_window=1))
        backup_ok = False if totp_ok else consume_backup_code(user, data.otp_code, db)
        if not (totp_ok or backup_ok):
            record_login_failure(user, db)
            raise HTTPException(401, "Sai tài khoản hoặc mật khẩu")
    user.failed_login_attempts = 0
    user.lockout_count = 0
    user.locked_until = None
    db.commit()
    return {"access_token": issue_token(user.username, user.id, user.role, user.token_version), "token_type": "bearer", "role": user.role}

@app.get("/v1/auth/me")
def auth_me(admin=Depends(current_admin)):
    return admin

@app.get("/v1/auth/recovery-email/status")
def recovery_email_status(admin=Depends(current_admin), db: Session = Depends(get_db)):
    user = db.get(AdminUser, admin["id"])
    return {"email": user.recovery_email, "verified": user.recovery_email_verified,
            "pending_email": user.pending_recovery_email}


@app.post("/v1/auth/2fa/setup")
def setup_2fa(admin=Depends(current_admin), db: Session = Depends(get_db)):
    user = db.get(AdminUser, admin["id"])
    if user.totp_enabled:
        raise HTTPException(409, "2FA đã được bật")
    secret = pyotp.random_base32()
    user.totp_secret = encrypt_secret(secret)
    db.commit()
    uri = pyotp.TOTP(secret).provisioning_uri(name=user.username, issuer_name=settings.admin_totp_issuer)
    return {"secret": secret, "otpauth_url": uri, "message": "Lưu secret an toàn, sau đó xác nhận bằng mã từ ứng dụng Authenticator."}

@app.post("/v1/auth/2fa/enable")
def enable_2fa(data: OtpIn, admin=Depends(current_admin), db: Session = Depends(get_db)):
    user = db.get(AdminUser, admin["id"])
    if not user.totp_secret or not pyotp.TOTP(decrypt_secret(user.totp_secret)).verify(data.code, valid_window=1):
        raise HTTPException(400, "Mã 2FA không hợp lệ")
    user.totp_enabled = True
    codes = generate_backup_codes(db, user.id, settings.two_factor_backup_code_count)
    db.commit()
    audit(db, "auth.2fa_enabled", user.username, admin["username"])
    return {"enabled": True, "backup_codes": codes,
            "warning": "Mỗi mã chỉ dùng một lần. Hãy lưu bộ mã ngay; chúng sẽ không hiển thị lại."}

@app.post("/v1/auth/2fa/disable")
def disable_2fa(data: OtpIn, admin=Depends(require_roles("admin")), db: Session = Depends(get_db)):
    user = db.get(AdminUser, admin["id"])
    totp_ok = bool(user.totp_secret and pyotp.TOTP(decrypt_secret(user.totp_secret)).verify(data.code, valid_window=1))
    backup_ok = False if totp_ok else consume_backup_code(user, data.code, db)
    if not (totp_ok or backup_ok):
        raise HTTPException(400, "Mã 2FA hoặc mã dự phòng không hợp lệ")
    user.totp_enabled = False
    user.totp_secret = None
    db.query(TwoFactorBackupCode).filter(TwoFactorBackupCode.admin_id == user.id).delete()
    db.commit()
    audit(db, "auth.2fa_disabled", user.username, admin["username"])
    return {"enabled": False}

@app.post("/v1/auth/2fa/backup-codes/regenerate")
def regenerate_2fa_backup_codes(data: OtpIn, admin=Depends(current_admin), db: Session = Depends(get_db)):
    user = db.get(AdminUser, admin["id"])
    if not user.totp_enabled or not user.totp_secret or not pyotp.TOTP(decrypt_secret(user.totp_secret)).verify(data.code, valid_window=1):
        raise HTTPException(400, "Cần mã Authenticator hiện tại để tạo lại mã dự phòng")
    codes = generate_backup_codes(db, user.id, settings.two_factor_backup_code_count)
    db.commit()
    audit(db, "auth.2fa_backup_codes_regenerated", user.username, admin["username"])
    return {"backup_codes": codes, "warning": "Các mã cũ đã bị thu hồi. Mỗi mã mới chỉ dùng một lần."}

@app.get("/v1/auth/2fa/status")
def two_factor_status(admin=Depends(current_admin), db: Session = Depends(get_db)):
    user = db.get(AdminUser, admin["id"])
    remaining = db.query(TwoFactorBackupCode).filter(TwoFactorBackupCode.admin_id == user.id).count()
    return {"enabled": user.totp_enabled, "backup_codes_remaining": remaining}

@app.get("/v1/admins", dependencies=[Depends(require_roles("admin"))])
def list_admins(db: Session = Depends(get_db)):
    return [{"id": u.id, "username": u.username, "role": u.role, "enabled": u.enabled, "totp_enabled": u.totp_enabled}
            for u in db.scalars(select(AdminUser).order_by(AdminUser.id)).all()]

@app.post("/v1/admins", dependencies=[Depends(require_roles("admin"))])
def create_admin(data: AdminIn, admin=Depends(current_admin), db: Session = Depends(get_db)):
    if db.scalar(select(AdminUser).where(AdminUser.username == data.username)):
        raise HTTPException(409, "Tên đăng nhập đã tồn tại")
    user = AdminUser(username=data.username, password_hash=hash_password(data.password), role=data.role, recovery_email=str(data.recovery_email) if data.recovery_email else None)
    db.add(user)
    db.commit()
    db.refresh(user)
    audit(db, "admin.created", f"{user.username}:{user.role}", admin["username"])
    return {"id": user.id, "username": user.username, "role": user.role, "enabled": user.enabled}

@app.patch("/v1/admins/{admin_id}/role", dependencies=[Depends(require_roles("admin"))])
def change_admin_role(admin_id: int, role: str, admin=Depends(current_admin), db: Session = Depends(get_db)):
    if role not in ("admin", "operator", "viewer"):
        raise HTTPException(422, "Role không hợp lệ")
    user = db.get(AdminUser, admin_id)
    if not user:
        raise HTTPException(404, "Không tìm thấy admin")
    if user.id == admin["id"] and role != "admin":
        raise HTTPException(400, "Không thể tự hạ quyền admin đang đăng nhập")
    user.role = role
    db.commit()
    audit(db, "admin.role_changed", f"{user.username}:{role}", admin["username"])
    return {"id": user.id, "role": user.role}

@app.patch("/v1/admins/{admin_id}/disable", dependencies=[Depends(require_roles("admin"))])
def disable_admin(admin_id: int, admin=Depends(current_admin), db: Session = Depends(get_db)):
    user = db.get(AdminUser, admin_id)
    if not user:
        raise HTTPException(404, "Không tìm thấy admin")
    if user.id == admin["id"]:
        raise HTTPException(400, "Không thể tự vô hiệu hóa tài khoản đang đăng nhập")
    user.enabled = False
    db.commit()
    audit(db, "admin.disabled", user.username, admin["username"])
    return {"id": user.id, "enabled": False}

@app.get("/v1/dashboard", dependencies=[Depends(current_admin)])
def dashboard(db: Session = Depends(get_db)):
    return {k: db.scalar(select(func.count(m.id))) or 0 for k, m in
            [("bots", Bot), ("users", BotUser), ("campaigns", Campaign), ("media", Media)]}

@app.get("/v1/bots", dependencies=[Depends(current_admin)])
def bots(db: Session = Depends(get_db)):
    return [{"id": b.id, "name": b.name, "username": b.username, "enabled": b.enabled}
            for b in db.scalars(select(Bot)).all()]

@app.post("/v1/bots", dependencies=[Depends(require_roles("admin", "operator"))])
async def add_bot(data: BotIn, admin=Depends(current_admin), db: Session = Depends(get_db)):
    tg = TgBot(data.token)
    try:
        me = await tg.get_me()
    except TelegramAPIError:
        raise HTTPException(400, "Token Telegram không hợp lệ")
    finally:
        await tg.session.close()
    bot = Bot(name=data.name, token_encrypted=encrypt_secret(data.token), username=me.username)
    db.add(bot)
    db.commit()
    db.refresh(bot)
    audit(db, "bot.created", str(bot.id), admin["username"])
    return {"id": bot.id, "name": bot.name, "username": bot.username, "enabled": bot.enabled}

@app.patch("/v1/bots/{bot_id}", dependencies=[Depends(require_roles("admin", "operator"))])
def toggle_bot(bot_id: int, admin=Depends(current_admin), db: Session = Depends(get_db)):
    bot = db.get(Bot, bot_id)
    if not bot:
        raise HTTPException(404, "Không tìm thấy bot")
    bot.enabled = not bot.enabled
    db.commit()
    audit(db, "bot.toggled", str(bot_id), admin["username"])
    return {"id": bot.id, "enabled": bot.enabled}

@app.delete("/v1/bots/{bot_id}", dependencies=[Depends(require_roles("admin"))])
def delete_bot(bot_id: int, admin=Depends(current_admin), db: Session = Depends(get_db)):
    bot = db.get(Bot, bot_id)
    if not bot:
        raise HTTPException(404, "Không tìm thấy bot")
    db.delete(bot)
    db.commit()
    audit(db, "bot.deleted", str(bot_id), admin["username"])
    return {"ok": True}

@app.get("/v1/users", dependencies=[Depends(current_admin)])
def users(db: Session = Depends(get_db)):
    return [{"id": u.id, "bot_id": u.bot_id, "telegram_id": u.telegram_id, "username": u.username,
             "first_name": u.first_name, "status": u.status}
            for u in db.scalars(select(BotUser).order_by(BotUser.id.desc()).limit(500)).all()]

@app.post("/v1/campaigns", dependencies=[Depends(require_roles("admin", "operator"))])
def create_campaign(data: CampaignIn, admin=Depends(current_admin), db: Session = Depends(get_db)):
    if not db.get(Bot, data.bot_id):
        raise HTTPException(404, "Bot không tồn tại")
    media = db.get(Media, data.media_id) if data.media_id else None
    if data.media_id and not media:
        raise HTTPException(404, "Media không tồn tại")
    if not data.message.strip() and not media:
        raise HTTPException(422, "Chiến dịch cần nội dung hoặc media")
    scheduled_at = data.scheduled_at
    if scheduled_at and scheduled_at.tzinfo is None:
        raise HTTPException(422, "scheduled_at phải có múi giờ, ví dụ +07:00")
    now = datetime.now(timezone.utc)
    if scheduled_at and scheduled_at.astimezone(timezone.utc) <= now:
        raise HTTPException(422, "Thời gian lên lịch phải ở tương lai")
    campaign = Campaign(
        bot_id=data.bot_id, title=data.title, message=data.message,
        media_id=data.media_id, scheduled_at=scheduled_at,
        status="scheduled" if scheduled_at else "queued",
    )
    db.add(campaign)
    db.commit()
    db.refresh(campaign)
    if not scheduled_at:
        send_campaign.delay(campaign.id)
    audit(db, "campaign.created", f"{campaign.id}:{campaign.status}", admin["username"])
    return {"id": campaign.id, "status": campaign.status, "scheduled_at": campaign.scheduled_at}

@app.get("/v1/campaigns", dependencies=[Depends(current_admin)])
def campaigns(db: Session = Depends(get_db)):
    return [{"id": c.id, "bot_id": c.bot_id, "title": c.title, "status": c.status,
             "sent_count": c.sent_count, "failed_count": c.failed_count,
             "scheduled_at": c.scheduled_at, "media_id": c.media_id}
            for c in db.scalars(select(Campaign).order_by(Campaign.id.desc())).all()]

@app.post("/v1/campaigns/{campaign_id}/cancel", dependencies=[Depends(require_roles("admin", "operator"))])
def cancel_campaign(campaign_id: int, admin=Depends(current_admin), db: Session = Depends(get_db)):
    campaign = db.get(Campaign, campaign_id)
    if not campaign:
        raise HTTPException(404, "Không tìm thấy chiến dịch")
    if campaign.status not in ("queued", "scheduled", "sending"):
        raise HTTPException(409, "Chiến dịch đã kết thúc")
    campaign.status = "cancelled"
    db.commit()
    audit(db, "campaign.cancelled", str(campaign_id), admin["username"])
    return {"id": campaign.id, "status": campaign.status}

@app.post("/v1/media", dependencies=[Depends(require_roles("admin", "operator"))])
async def upload(file: UploadFile = File(...), admin=Depends(current_admin), db: Session = Depends(get_db)):
    raw = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    if len(raw) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, "File quá lớn")
    if not raw:
        raise HTTPException(400, "File rỗng")
    storage_name = uuid.uuid4().hex
    (Path(settings.media_dir) / storage_name).write_bytes(raw)
    media = Media(filename=Path(file.filename or "upload").name, storage_name=storage_name,
                  mime_type=file.content_type or "application/octet-stream", size=len(raw),
                  sha256=hashlib.sha256(raw).hexdigest())
    db.add(media)
    db.commit()
    db.refresh(media)
    audit(db, "media.uploaded", str(media.id), admin["username"])
    return {"id": media.id, "filename": media.filename, "size": media.size, "sha256": media.sha256}

@app.get("/v1/media", dependencies=[Depends(current_admin)])
def media_list(db: Session = Depends(get_db)):
    return [{"id": m.id, "filename": m.filename, "mime_type": m.mime_type, "size": m.size}
            for m in db.scalars(select(Media).order_by(Media.id.desc())).all()]

@app.get("/v1/media/{media_id}/download", dependencies=[Depends(current_admin)])
def download(media_id: int, db: Session = Depends(get_db)):
    from fastapi.responses import FileResponse
    item = db.get(Media, media_id)
    if not item:
        raise HTTPException(404, "Không tìm thấy file")
    path = Path(settings.media_dir) / item.storage_name
    if not path.is_file():
        raise HTTPException(404, "File không tồn tại")
    return FileResponse(path, media_type=item.mime_type, filename=item.filename)

@app.get("/v1/audit", dependencies=[Depends(current_admin)])
def logs(db: Session = Depends(get_db)):
    return [{"id": x.id, "action": x.action, "detail": x.detail, "created_at": x.created_at}
            for x in db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(200)).all()]
