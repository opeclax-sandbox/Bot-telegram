import hashlib
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hmac

from fastapi import APIRouter, Depends, HTTPException, Request
from redis import Redis
from redis.exceptions import RedisError
from sqlalchemy import select, delete, update
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import AdminUser, PasswordResetToken, RecoveryEmailVerification, AuditLog, TwoFactorBackupCode
from .schemas import PasswordResetRequestIn, PasswordResetConfirmIn, RecoveryEmailIn, TokenIn
from .security import current_admin
from .security import hash_password

router = APIRouter(prefix="/v1/auth", tags=["authentication"])
redis_client = Redis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=2, socket_timeout=2)

def _rate_limit(key: str, limit: int, window: int) -> None:
    try:
        count = redis_client.incr(key)
        if count == 1:
            redis_client.expire(key, window)
        if count > limit:
            ttl = max(redis_client.ttl(key), 1)
            raise HTTPException(429, "Quá nhiều yêu cầu. Vui lòng thử lại sau.", headers={"Retry-After": str(ttl)})
    except RedisError:
        # Fail closed: authentication controls must not silently become unprotected.
        raise HTTPException(503, "Dịch vụ bảo mật tạm thời không khả dụng. Vui lòng thử lại.")

def enforce_login_limits(request: Request, username: str) -> None:
    ip = request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")
    ip_digest = hashlib.sha256(ip.encode()).hexdigest()
    user_digest = hashlib.sha256(username.strip().lower().encode()).hexdigest()
    window = settings.auth_login_window_seconds
    _rate_limit(f"auth:login:ip:{ip_digest}", settings.auth_login_ip_limit, window)
    _rate_limit(f"auth:login:user:{user_digest}", settings.auth_login_username_limit, window)

def enforce_recovery_limit(request: Request, action: str, limit: int, window: int) -> None:
    ip = request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")
    digest = hashlib.sha256(ip.encode()).hexdigest()
    _rate_limit(f"auth:{action}:ip:{digest}", limit, window)

def record_login_failure(user: AdminUser, db: Session) -> None:
    user.failed_login_attempts += 1
    if user.failed_login_attempts >= settings.auth_lockout_threshold:
        user.lockout_count += 1
        minutes = min(settings.auth_lockout_base_minutes * (2 ** min(user.lockout_count - 1, 10)),
                      settings.auth_lockout_max_minutes)
        user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=minutes)
        user.failed_login_attempts = 0
    db.commit()


def _token_digest(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()

def _backup_digest(raw: str) -> str:
    return hmac.new(settings.secret_key.encode(), raw.replace("-", "").upper().encode(), hashlib.sha256).hexdigest()

def generate_backup_codes(db: Session, admin_id: int, count: int = 10) -> list[str]:
    db.execute(delete(TwoFactorBackupCode).where(TwoFactorBackupCode.admin_id == admin_id))
    codes = [f"{secrets.token_hex(4).upper()}-{secrets.token_hex(4).upper()}" for _ in range(count)]
    for code in codes:
        db.add(TwoFactorBackupCode(admin_id=admin_id, code_hash=_backup_digest(code)))
    db.flush()
    return codes

def consume_backup_code(user: AdminUser, supplied: str | None, db: Session) -> bool:
    if not supplied:
        return False
    digest = _backup_digest(supplied.strip())
    row = db.scalar(select(TwoFactorBackupCode).where(
        TwoFactorBackupCode.admin_id == user.id,
        TwoFactorBackupCode.code_hash == digest,
        TwoFactorBackupCode.used_at.is_(None)
    ))
    if not row:
        return False
    result = db.execute(delete(TwoFactorBackupCode).where(
        TwoFactorBackupCode.id == row.id,
        TwoFactorBackupCode.used_at.is_(None)
    ))
    return result.rowcount == 1

def send_recovery_email_verification(recipient: str, token: str) -> None:
    if not all([settings.smtp_host, settings.smtp_from_email, settings.smtp_starttls]):
        raise RuntimeError("SMTP host, sender and STARTTLS are required for recovery email")
    url = f"{settings.public_base_url.rstrip('/')}/#verify_recovery={token}"
    message = EmailMessage()
    message["Subject"] = "Telegram Hub – Xác minh email khôi phục"
    message["From"] = settings.smtp_from_email
    message["To"] = recipient
    message.set_content(
        "Bạn đã yêu cầu dùng địa chỉ này làm email khôi phục Telegram Hub.\n\n"
        f"Xác minh trong vòng {settings.recovery_email_verification_ttl_minutes} phút bằng liên kết sau:\n{url}\n\n"
        "Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email."
    )
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password or "")
        smtp.send_message(message)

@router.post("/recovery-email/request")
def request_recovery_email_verification(data: RecoveryEmailIn, request: Request,
                                         admin=Depends(current_admin), db: Session = Depends(get_db)):
    enforce_recovery_limit(request, "recovery-email", 3, 3600)
    email = str(data.email).strip().lower()
    _rate_limit(f"auth:recovery-email-target:{hashlib.sha256(email.encode()).hexdigest()}", 3, 3600)
    user = db.get(AdminUser, admin["id"])
    existing = db.scalar(select(AdminUser).where(
        AdminUser.id != user.id,
        (AdminUser.recovery_email == email) | (AdminUser.pending_recovery_email == email)
    ))
    if existing:
        raise HTTPException(409, "Email này đã được gắn với một tài khoản quản trị khác.")
    raw_token = secrets.token_urlsafe(40)
    db.execute(delete(RecoveryEmailVerification).where(RecoveryEmailVerification.admin_id == user.id))
    user.pending_recovery_email = email
    db.add(RecoveryEmailVerification(
        admin_id=user.id, email=email, token_hash=_token_digest(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.recovery_email_verification_ttl_minutes)
    ))
    db.commit()
    try:
        send_recovery_email_verification(email, raw_token)
    except Exception:
        db.add(AuditLog(action="auth.recovery_email_delivery_failed", detail=f"admin_id={user.id}"))
        db.commit()
        raise HTTPException(503, "Không gửi được email xác minh. Kiểm tra cấu hình SMTP rồi thử lại.")
    return {"message": "Đã gửi liên kết xác minh. Email chỉ được kích hoạt sau khi xác minh thành công."}

@router.post("/recovery-email/verify")
def verify_recovery_email(data: TokenIn, request: Request, admin=Depends(current_admin), db: Session = Depends(get_db)):
    enforce_recovery_limit(request, "recovery-email-verify", 10, 3600)
    verification = db.scalar(select(RecoveryEmailVerification).where(
        RecoveryEmailVerification.admin_id == admin["id"],
        RecoveryEmailVerification.token_hash == _token_digest(data.token),
        RecoveryEmailVerification.used_at.is_(None)
    ))
    now = datetime.now(timezone.utc)
    if not verification:
        raise HTTPException(400, "Liên kết xác minh không hợp lệ hoặc đã hết hạn.")
    expires = verification.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires <= now:
        raise HTTPException(400, "Liên kết xác minh không hợp lệ hoặc đã hết hạn.")
    user = db.get(AdminUser, admin["id"])
    if user.pending_recovery_email != verification.email:
        raise HTTPException(400, "Liên kết xác minh không hợp lệ hoặc đã hết hạn.")
    claimed = db.execute(update(RecoveryEmailVerification).where(
        RecoveryEmailVerification.id == verification.id,
        RecoveryEmailVerification.used_at.is_(None)
    ).values(used_at=now))
    if claimed.rowcount != 1:
        raise HTTPException(400, "Liên kết xác minh không hợp lệ hoặc đã hết hạn.")
    user.recovery_email = verification.email
    user.recovery_email_verified = True
    user.pending_recovery_email = None
    db.execute(delete(RecoveryEmailVerification).where(
        RecoveryEmailVerification.admin_id == user.id,
        RecoveryEmailVerification.id != verification.id
    ))
    db.add(AuditLog(action="auth.recovery_email_verified", detail=f"admin_id={user.id}"))
    db.commit()
    return {"verified": True, "recovery_email": user.recovery_email}

def send_recovery_email(recipient: str, token: str) -> None:
    if not all([settings.smtp_host, settings.smtp_from_email, settings.smtp_starttls]):
        raise RuntimeError("SMTP host, sender and STARTTLS are required for recovery email")
    url = f"{settings.public_base_url.rstrip('/')}/#reset_token={token}"
    message = EmailMessage()
    message["Subject"] = "Telegram Hub – Khôi phục mật khẩu"
    message["From"] = settings.smtp_from_email
    message["To"] = recipient
    message.set_content(
        "Bạn đã yêu cầu đặt lại mật khẩu Telegram Hub.\n\n"
        f"Mở liên kết sau trong vòng {settings.password_reset_ttl_minutes} phút:\n{url}\n\n"
        "Liên kết chỉ sử dụng được một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này."
    )
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password or "")
        smtp.send_message(message)

@router.post("/password-reset/request")
def request_password_reset(data: PasswordResetRequestIn, request: Request, db: Session = Depends(get_db)):
    enforce_recovery_limit(request, "reset-request", 3, 3600)
    lookup = data.username_or_email.strip()
    lookup_digest = hashlib.sha256(lookup.lower().encode()).hexdigest()
    _rate_limit(f"auth:reset-target:{lookup_digest}", 3, 3600)
    user = db.scalar(select(AdminUser).where(
        (AdminUser.username == lookup) | (AdminUser.recovery_email == lookup)
    ))
    # Always return the same response; never disclose whether an account exists.
    if user and user.enabled and user.recovery_email and user.recovery_email_verified:
        raw_token = secrets.token_urlsafe(48)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        db.execute(delete(PasswordResetToken).where(PasswordResetToken.admin_id == user.id))
        db.add(PasswordResetToken(
            admin_id=user.id,
            token_hash=token_hash,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.password_reset_ttl_minutes),
        ))
        db.commit()
        try:
            send_recovery_email(user.recovery_email, raw_token)
        except Exception:
            # Do not reveal delivery/configuration state to unauthenticated callers.
            db.add(AuditLog(action="auth.password_reset_delivery_failed", detail=f"admin_id={user.id}"))
            db.commit()
    return {"message": "Nếu tài khoản có email khôi phục hợp lệ, hướng dẫn sẽ được gửi đến email đó."}

@router.post("/password-reset/confirm")
def confirm_password_reset(data: PasswordResetConfirmIn, request: Request, db: Session = Depends(get_db)):
    enforce_recovery_limit(request, "reset-confirm", 5, 3600)
    token_hash = hashlib.sha256(data.token.encode()).hexdigest()
    reset = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash))
    now = datetime.now(timezone.utc)
    if not reset or reset.used_at is not None:
        raise HTTPException(400, "Liên kết khôi phục không hợp lệ hoặc đã hết hạn.")
    expires = reset.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires <= now:
        raise HTTPException(400, "Liên kết khôi phục không hợp lệ hoặc đã hết hạn.")
    user = db.get(AdminUser, reset.admin_id)
    if not user or not user.enabled:
        raise HTTPException(400, "Liên kết khôi phục không hợp lệ hoặc đã hết hạn.")
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1
    user.failed_login_attempts = 0
    user.lockout_count = 0
    user.locked_until = None
    reset.used_at = now
    db.execute(delete(PasswordResetToken).where(
        PasswordResetToken.admin_id == user.id,
        PasswordResetToken.id != reset.id
    ))
    db.add(AuditLog(action="auth.password_reset_completed", detail=f"admin_id={user.id}"))
    db.commit()
    return {"message": "Mật khẩu đã được đặt lại. Vui lòng đăng nhập lại."}
