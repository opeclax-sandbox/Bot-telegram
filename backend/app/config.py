from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_name: str = "Telegram Hub"
    secret_key: str
    admin_username: str = "admin"
    admin_password: str
    admin_recovery_email: str | None = None
    admin_totp_issuer: str = "Telegram Hub"
    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    bot_token_encryption_key: str
    media_dir: str = "/app/media"
    max_upload_mb: int = 100
    cors_origins: str = "http://localhost:8080"
    auth_login_ip_limit: int = 10
    auth_login_username_limit: int = 5
    auth_login_window_seconds: int = 900
    auth_lockout_threshold: int = 5
    auth_lockout_base_minutes: int = 15
    auth_lockout_max_minutes: int = 1440
    password_reset_ttl_minutes: int = 30
    recovery_email_verification_ttl_minutes: int = 30
    two_factor_backup_code_count: int = 10
    public_base_url: str = "http://localhost:8080"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_starttls: bool = True
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
