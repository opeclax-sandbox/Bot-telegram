import os
from cryptography.fernet import Fernet

os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough")
os.environ.setdefault("ADMIN_PASSWORD", "test-password")
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost:5432/test")
os.environ.setdefault("BOT_TOKEN_ENCRYPTION_KEY", Fernet.generate_key().decode())
