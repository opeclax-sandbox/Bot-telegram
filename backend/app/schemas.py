from datetime import datetime
from pydantic import BaseModel, Field, EmailStr

class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=200)
    otp_code: str | None = None

class RecoveryEmailIn(BaseModel):
    email: EmailStr

class TokenIn(BaseModel):
    token: str = Field(min_length=32, max_length=256)

class PasswordResetRequestIn(BaseModel):
    username_or_email: str = Field(min_length=3, max_length=254)

class PasswordResetConfirmIn(BaseModel):
    token: str = Field(min_length=32, max_length=256)
    new_password: str = Field(min_length=12, max_length=200)

class AdminIn(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=12, max_length=200)
    role: str = Field(default="operator", pattern="^(admin|operator|viewer)$")
    recovery_email: EmailStr | None = None

class OtpIn(BaseModel):
    code: str = Field(min_length=6, max_length=32)

class BotIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    token: str = Field(min_length=20)

class CampaignIn(BaseModel):
    bot_id: int
    title: str = Field(min_length=1, max_length=180)
    message: str = Field(default="", max_length=4096)
    media_id: int | None = None
    scheduled_at: datetime | None = None
