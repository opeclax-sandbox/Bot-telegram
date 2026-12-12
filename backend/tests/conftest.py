import os
from cryptography.fernet import Fernet

os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough")
os.environ.setdefault("ADMIN_USERNAME", "admin")
os.environ.setdefault("ADMIN_PASSWORD", "test-password-that-is-long")
os.environ.setdefault("ADMIN_TOTP_ISSUER", "Telegram Hub Tests")
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost:5432/test")
os.environ.setdefault("BOT_TOKEN_ENCRYPTION_KEY", Fernet.generate_key().decode())
os.environ.setdefault("MEDIA_DIR", "/tmp/telegram-hub-test-media")
