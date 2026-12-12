from pydantic_settings import BaseSettings,SettingsConfigDict
class Settings(BaseSettings):
 app_name:str='Telegram Hub'
 secret_key:str
 admin_username:str='admin'
 admin_password:str
 admin_totp_issuer:str='Telegram Hub'
 database_url:str
 redis_url:str='redis://localhost:6379/0'
 bot_token_encryption_key:str
 media_dir:str='/app/media'
 max_upload_mb:int=100
 cors_origins:str='http://localhost:8080'
 model_config=SettingsConfigDict(env_file='.env',extra='ignore')
settings=Settings()
