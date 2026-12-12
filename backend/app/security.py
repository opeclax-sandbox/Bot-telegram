from datetime import datetime,timedelta,timezone
from jose import jwt,JWTError
from passlib.context import CryptContext
from cryptography.fernet import Fernet
from fastapi import Depends,HTTPException
from fastapi.security import OAuth2PasswordBearer
from .config import settings
pwd=CryptContext(schemes=['bcrypt'],deprecated='auto')
oauth2=OAuth2PasswordBearer(tokenUrl='/v1/auth/login')
def hash_password(raw): return pwd.hash(raw)
def verify_password(raw,hashed): return pwd.verify(raw,hashed)
def issue_token(subject): return jwt.encode({'sub':subject,'exp':datetime.now(timezone.utc)+timedelta(hours=12)},settings.secret_key,algorithm='HS256')
def current_admin(token:str=Depends(oauth2)):
 try:
  data=jwt.decode(token,settings.secret_key,algorithms=['HS256'])
  if not data.get('sub'): raise ValueError()
  return data['sub']
 except (JWTError,ValueError): raise HTTPException(401,'Phiên đăng nhập không hợp lệ')
def encrypt_secret(value): return Fernet(settings.bot_token_encryption_key.encode()).encrypt(value.encode()).decode()
def decrypt_secret(value): return Fernet(settings.bot_token_encryption_key.encode()).decrypt(value.encode()).decode()
