from jose import jwt
from app.config import settings
from app.security import decrypt_secret, encrypt_secret, issue_token

def test_bot_token_encryption_round_trip():
    token = "123456:telegram-test-token"
    encrypted = encrypt_secret(token)
    assert encrypted != token
    assert decrypt_secret(encrypted) == token

def test_jwt_contains_admin_subject_and_expiry():
    encoded = issue_token("hub-admin")
    decoded = jwt.decode(encoded, settings.secret_key, algorithms=["HS256"])
    assert decoded["sub"] == "hub-admin"
    assert decoded["exp"] > 0
