"""One-time CLI to create or rotate the real database-backed administrator.

Run inside the API container after migrations:
    docker compose exec api python -m app.provision_admin

Credentials are read from the container environment (.env); never commit them.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import SessionLocal
from .models import AdminUser, AuditLog
from .security import hash_password


def provision_admin_account(
    db: Session,
    username: str,
    password: str,
    recovery_email: str | None = None,
) -> tuple[AdminUser, bool]:
    if not username.strip():
        raise ValueError("ADMIN_USERNAME must not be empty")
    if len(password) < 8:
        raise ValueError("ADMIN_PASSWORD must contain at least 8 characters")

    user = db.scalar(select(AdminUser).where(AdminUser.username == username))
    created = user is None
    if created:
        user = AdminUser(
            username=username,
            password_hash=hash_password(password),
            role="admin",
            enabled=True,
            recovery_email=recovery_email,
            recovery_email_verified=False,
        )
        db.add(user)
        db.flush()
    else:
        user.password_hash = hash_password(password)
        user.role = "admin"
        user.enabled = True
        user.failed_login_attempts = 0
        user.lockout_count = 0
        user.locked_until = None
        user.token_version += 1
        if recovery_email and not user.recovery_email_verified:
            user.pending_recovery_email = recovery_email

    db.add(AuditLog(
        action="admin.provisioned" if created else "admin.password_rotated",
        detail=f"system: administrator account {username} {'created' if created else 'updated'}",
    ))
    db.commit()
    db.refresh(user)
    return user, created


def main() -> None:
    db = SessionLocal()
    try:
        user, created = provision_admin_account(
            db,
            settings.admin_username,
            settings.admin_password,
            settings.admin_recovery_email,
        )
        action = "created" if created else "updated; previous sessions revoked"
        print(f"Administrator account '{user.username}' {action}. Password was not printed.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
