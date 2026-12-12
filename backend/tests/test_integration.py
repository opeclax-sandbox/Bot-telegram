import asyncio
from datetime import datetime, timedelta, timezone

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.models import AdminUser, Bot, BotUser, Campaign, Delivery, RecoveryEmailVerification, TwoFactorBackupCode
from app import main, security, tasks, auth_hardening, provision_admin
from app.security import encrypt_secret

class FakeRedis:
    def __init__(self):
        self.values = {}
        self.expiries = {}
    def incr(self, key):
        self.values[key] = self.values.get(key, 0) + 1
        return self.values[key]
    def expire(self, key, seconds):
        self.expiries[key] = seconds
        return True
    def ttl(self, key):
        return self.expiries.get(key, 900)

@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(auth_hardening, "redis_client", FakeRedis())
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)
    monkeypatch.setattr(main, "SessionLocal", TestingSession)
    monkeypatch.setattr(security, "SessionLocal", TestingSession)
    monkeypatch.setattr(main.settings, "media_dir", str(tmp_path))
    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()
    main.app.dependency_overrides[get_db] = override_db
    with TestClient(main.app) as test_client:
        yield test_client
    main.app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()

def login(client, otp=None):
    response = client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long", "otp_code": otp
    })
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["access_token"]}

def test_api_login_bootstrap_and_dashboard(client):
    headers = login(client)
    assert client.get("/v1/auth/me", headers=headers).json()["role"] == "admin"
    assert client.get("/v1/dashboard", headers=headers).status_code == 200

def test_totp_enrollment_requires_valid_code(client):
    headers = login(client)
    setup = client.post("/v1/auth/2fa/setup", headers=headers)
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    code = pyotp.TOTP(secret).now()
    enabled = client.post("/v1/auth/2fa/enable", headers=headers, json={"code": code})
    assert enabled.status_code == 200
    assert client.post("/v1/auth/login", json={"username":"admin","password":"test-password-that-is-long"}).status_code == 401
    assert client.post("/v1/auth/login", json={"username":"admin","password":"test-password-that-is-long","otp_code":pyotp.TOTP(secret).now()}).status_code == 200

def test_viewer_cannot_list_admin_accounts(client):
    headers = login(client)
    created = client.post("/v1/admins", headers=headers, json={
        "username": "read_only", "password": "another-long-password-123", "role": "viewer"
    })
    assert created.status_code == 200
    viewer_login = client.post("/v1/auth/login", json={
        "username": "read_only", "password": "another-long-password-123"
    })
    viewer_headers = {"Authorization": "Bearer " + viewer_login.json()["access_token"]}
    assert client.get("/v1/admins", headers=viewer_headers).status_code == 403

def test_scheduled_campaign_is_persisted(client, monkeypatch):
    headers = login(client)
    db = main.SessionLocal()
    bot = Bot(name="test", token_encrypted=encrypt_secret("123456:fake-token-for-test"), enabled=True)
    db.add(bot)
    db.commit()
    db.refresh(bot)
    campaign = client.post("/v1/campaigns", headers=headers, json={
        "bot_id": bot.id, "title": "Later", "message": "Hello",
        "scheduled_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    })
    assert campaign.status_code == 200, campaign.text
    assert campaign.json()["status"] == "scheduled"
    assert client.post(f"/v1/campaigns/{campaign.json()['id']}/cancel", headers=headers).json()["status"] == "cancelled"
    db.close()

def test_campaign_sender_retries_transient_error_and_records_delivery(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)
    db = TestingSession()
    bot = Bot(name="test", token_encrypted=encrypt_secret("123456:fake-token"), enabled=True)
    db.add(bot); db.commit(); db.refresh(bot)
    user = BotUser(bot_id=bot.id, telegram_id=12345, status="active")
    db.add(user); db.commit(); db.refresh(user)
    campaign = Campaign(bot_id=bot.id, title="test", message="hello", status="queued")
    db.add(campaign); db.commit(); db.refresh(campaign)
    db.close()
    monkeypatch.setattr(tasks, "SessionLocal", TestingSession)
    monkeypatch.setattr(tasks.asyncio, "sleep", lambda *_: _noop())
    class FakeSession:
        async def close(self): pass
    class FakeTelegramBot:
        def __init__(self, token): self.session = FakeSession(); self.calls = 0
        async def send_message(self, chat_id, text):
            self.calls += 1
            if self.calls < 3: raise RuntimeError("temporary network error")
    async def _noop(): return None
    monkeypatch.setattr(tasks, "TgBot", FakeTelegramBot)
    asyncio.run(tasks._send(campaign.id))
    check = TestingSession()
    row = check.query(Delivery).one()
    final_campaign = check.get(Campaign, campaign.id)
    assert row.status == "sent"
    assert row.attempts == 3
    assert final_campaign.sent_count == 1
    assert final_campaign.status == "completed"
    check.close()
    Base.metadata.drop_all(engine)
    engine.dispose()

def test_login_rate_limit_returns_429(client, monkeypatch):
    monkeypatch.setattr(main.settings, "auth_login_username_limit", 1)
    assert client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long"
    }).status_code == 200
    limited = client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long"
    })
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) > 0

def test_account_lockout_after_repeated_bad_passwords(client, monkeypatch):
    monkeypatch.setattr(main.settings, "auth_login_username_limit", 100)
    monkeypatch.setattr(main.settings, "auth_login_ip_limit", 100)
    for _ in range(main.settings.auth_lockout_threshold):
        response = client.post("/v1/auth/login", json={
            "username": "admin", "password": "incorrect-password"
        })
        assert response.status_code == 401
    valid = client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long"
    })
    assert valid.status_code == 401

def test_password_recovery_requires_verified_email_and_revokes_sessions(client, monkeypatch):
    headers = login(client)
    delivered = {}
    monkeypatch.setattr(auth_hardening, "send_recovery_email_verification",
                        lambda recipient, token: delivered.update({"recipient": recipient, "token": token}))
    pending = client.post("/v1/auth/recovery-email/request", headers=headers,
                          json={"email": "admin-recovery@example.com"})
    assert pending.status_code == 200
    assert delivered["recipient"] == "admin-recovery@example.com"
    db = main.SessionLocal()
    stored_verification = db.query(RecoveryEmailVerification).one()
    assert stored_verification.token_hash != delivered["token"]
    assert len(stored_verification.token_hash) == 64
    db.close()
    # Pending, unverified addresses cannot receive password reset links.
    client.post("/v1/auth/password-reset/request", json={"username_or_email": "admin"})
    assert "reset_token" not in delivered
    assert client.post("/v1/auth/recovery-email/verify", headers=headers,
                       json={"token": "invalid-verification-token-value-123456"}).status_code == 400
    verified = client.post("/v1/auth/recovery-email/verify", headers=headers,
                           json={"token": delivered["token"]})
    assert verified.status_code == 200
    assert verified.json()["verified"] is True
    # The verification token is single-use.
    assert client.post("/v1/auth/recovery-email/verify", headers=headers,
                       json={"token": delivered["token"]}).status_code == 400
    monkeypatch.setattr(auth_hardening, "send_recovery_email",
                        lambda recipient, token: delivered.update({"reset_recipient": recipient, "reset_token": token}))
    requested = client.post("/v1/auth/password-reset/request",
                            json={"username_or_email": "admin"})
    assert requested.status_code == 200
    assert delivered["reset_recipient"] == "admin-recovery@example.com"
    reset = client.post("/v1/auth/password-reset/confirm",
                        json={"token": delivered["reset_token"], "new_password": "new-secure-password-456"})
    assert reset.status_code == 200
    assert client.get("/v1/auth/me", headers=headers).status_code == 401
    reused = client.post("/v1/auth/password-reset/confirm",
                         json={"token": delivered["reset_token"], "new_password": "another-secure-password-789"})
    assert reused.status_code == 400
    assert client.post("/v1/auth/login", json={
        "username": "admin", "password": "new-secure-password-456"
    }).status_code == 200

def test_2fa_backup_code_is_single_use_and_regeneration_revokes_old_codes(client, monkeypatch):
    monkeypatch.setattr(main.settings, "auth_login_username_limit", 100)
    monkeypatch.setattr(main.settings, "auth_login_ip_limit", 100)
    headers = login(client)
    setup = client.post("/v1/auth/2fa/setup", headers=headers)
    secret = setup.json()["secret"]
    enabled = client.post("/v1/auth/2fa/enable", headers=headers,
                          json={"code": pyotp.TOTP(secret).now()})
    assert enabled.status_code == 200
    codes = enabled.json()["backup_codes"]
    assert len(codes) == main.settings.two_factor_backup_code_count
    assert len(set(codes)) == len(codes)
    db = main.SessionLocal()
    stored_codes = db.query(TwoFactorBackupCode).all()
    assert len(stored_codes) == len(codes)
    assert all(row.code_hash not in codes for row in stored_codes)
    assert all(len(row.code_hash) == 64 for row in stored_codes)
    db.close()
    # A backup code is accepted as the second factor and consumed on successful login.
    first_login = client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long", "otp_code": codes[0]
    })
    assert first_login.status_code == 200
    assert client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long", "otp_code": codes[0]
    }).status_code == 401
    # Generate a fresh set with TOTP; all previously issued codes become invalid.
    regenerated = client.post("/v1/auth/2fa/backup-codes/regenerate", headers=headers,
                              json={"code": pyotp.TOTP(secret).now()})
    assert regenerated.status_code == 200
    new_codes = regenerated.json()["backup_codes"]
    assert codes[1] not in new_codes
    assert client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long", "otp_code": codes[1]
    }).status_code == 401
    assert client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long", "otp_code": new_codes[0]
    }).status_code == 200
    # A remaining backup code can also be used to disable 2FA from an admin session.
    disabled = client.post("/v1/auth/2fa/disable", headers=headers, json={"code": new_codes[1]})
    assert disabled.status_code == 200
    assert client.post("/v1/auth/login", json={
        "username": "admin", "password": "test-password-that-is-long"
    }).status_code == 200


def test_real_admin_provisioning_creates_and_rotates_database_account():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)
    db = TestingSession()
    try:
        user, created = provision_admin.provision_admin_account(
            db, "admin", "25052002t", "owner@example.com"
        )
        assert created is True
        assert user.role == "admin"
        assert user.enabled is True
        assert security.verify_password("25052002t", user.password_hash)
        assert user.recovery_email_verified is False

        user.role = "viewer"
        user.enabled = False
        user.failed_login_attempts = 5
        user.lockout_count = 2
        user.token_version = 7
        db.commit()

        updated, created = provision_admin.provision_admin_account(
            db, "admin", "new-strong-admin-password", "owner@example.com"
        )
        assert created is False
        assert updated.role == "admin"
        assert updated.enabled is True
        assert updated.failed_login_attempts == 0
        assert updated.lockout_count == 0
        assert updated.token_version == 8
        assert security.verify_password("new-strong-admin-password", updated.password_hash)
        assert not security.verify_password("25052002t", updated.password_hash)
    finally:
        db.close()
        Base.metadata.drop_all(engine)
        engine.dispose()
