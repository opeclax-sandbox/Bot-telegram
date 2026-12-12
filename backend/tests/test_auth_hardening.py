from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from app.auth_hardening import record_login_failure
from app.models import AdminUser
from app.config import settings

class FakeDB:
    def commit(self):
        pass

def test_lockout_after_configured_failed_attempts():
    user = AdminUser(username="test", password_hash="x", failed_login_attempts=settings.auth_lockout_threshold - 1, lockout_count=0)
    record_login_failure(user, FakeDB())
    assert user.failed_login_attempts == 0
    assert user.lockout_count == 1
    assert user.locked_until is not None
    assert user.locked_until > datetime.now(timezone.utc)

def test_lockout_backoff_is_capped():
    user = AdminUser(username="test", password_hash="x", failed_login_attempts=settings.auth_lockout_threshold - 1,
                     lockout_count=20)
    record_login_failure(user, FakeDB())
    assert user.locked_until <= datetime.now(timezone.utc) + timedelta(minutes=settings.auth_lockout_max_minutes, seconds=2)
