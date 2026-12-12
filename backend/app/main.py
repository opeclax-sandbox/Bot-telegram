import uuid,hashlib
from pathlib import Path
from fastapi import FastAPI,Depends,HTTPException,UploadFile,File
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select,func
from sqlalchemy.orm import Session
from aiogram import Bot as TgBot
from aiogram.exceptions import TelegramAPIError
from .config import settings
from .db import Base,engine,get_db
from .models import Bot,BotUser,Campaign,Media,AuditLog
from .schemas import LoginIn,BotIn,CampaignIn
from .security import current_admin,issue_token,encrypt_secret
from .tasks import send_campaign
app=FastAPI(title=settings.app_name,version='1.0.0')
app.add_middleware(CORSMiddleware,allow_origins=[x.strip() for x in settings.cors_origins.split(',')],allow_credentials=True,allow_methods=['*'],allow_headers=['*'])
Base.metadata.create_all(bind=engine); Path(settings.media_dir).mkdir(parents=True,exist_ok=True)
def audit(db,action,detail=''): db.add(AuditLog(action=action,detail=detail)); db.commit()
@app.get('/health')
def health(): return {'status':'ok'}
@app.post('/v1/auth/login')
def login(data:LoginIn):
 if data.username!=settings.admin_username or data.password!=settings.admin_password: raise HTTPException(401,'Sai tài khoản hoặc mật khẩu')
 return {'access_token':issue_token(data.username),'token_type':'bearer'}
@app.get('/v1/dashboard',dependencies=[Depends(current_admin)])
def dashboard(db:Session=Depends(get_db)): return {k:db.scalar(select(func.count(m.id))) or 0 for k,m in [('bots',Bot),('users',BotUser),('campaigns',Campaign),('media',Media)]}
@app.get('/v1/bots',dependencies=[Depends(current_admin)])
def bots(db:Session=Depends(get_db)): return [{'id':b.id,'name':b.name,'username':b.username,'enabled':b.enabled} for b in db.scalars(select(Bot)).all()]
@app.post('/v1/bots',dependencies=[Depends(current_admin)])
async def add_bot(data:BotIn,db:Session=Depends(get_db)):
 tg=TgBot(data.token)
 try: me=await tg.get_me()
 except TelegramAPIError: raise HTTPException(400,'Token Telegram không hợp lệ')
 finally: await tg.session.close()
 b=Bot(name=data.name,token_encrypted=encrypt_secret(data.token),username=me.username); db.add(b); db.commit(); db.refresh(b); audit(db,'bot.created',str(b.id)); return {'id':b.id,'name':b.name,'username':b.username,'enabled':b.enabled}
@app.patch('/v1/bots/{bot_id}',dependencies=[Depends(current_admin)])
def toggle_bot(bot_id:int,db:Session=Depends(get_db)):
 b=db.get(Bot,bot_id)
 if not b: raise HTTPException(404,'Không tìm thấy bot')
 b.enabled=not b.enabled; db.commit(); audit(db,'bot.toggled',str(bot_id)); return {'id':b.id,'enabled':b.enabled}
@app.delete('/v1/bots/{bot_id}',dependencies=[Depends(current_admin)])
def delete_bot(bot_id:int,db:Session=Depends(get_db)):
 b=db.get(Bot,bot_id)
 if not b: raise HTTPException(404,'Không tìm thấy bot')
 db.delete(b); db.commit(); audit(db,'bot.deleted',str(bot_id)); return {'ok':True}
@app.get('/v1/users',dependencies=[Depends(current_admin)])
def users(db:Session=Depends(get_db)): return [{'id':u.id,'bot_id':u.bot_id,'telegram_id':u.telegram_id,'username':u.username,'first_name':u.first_name,'status':u.status} for u in db.scalars(select(BotUser).limit(500)).all()]
@app.post('/v1/campaigns',dependencies=[Depends(current_admin)])
def create_campaign(data:CampaignIn,db:Session=Depends(get_db)):
 if not db.get(Bot,data.bot_id): raise HTTPException(404,'Bot không tồn tại')
 c=Campaign(bot_id=data.bot_id,title=data.title,message=data.message); db.add(c); db.commit(); db.refresh(c); send_campaign.delay(c.id); audit(db,'campaign.queued',str(c.id)); return {'id':c.id,'status':c.status}
@app.get('/v1/campaigns',dependencies=[Depends(current_admin)])
def campaigns(db:Session=Depends(get_db)): return [{'id':c.id,'bot_id':c.bot_id,'title':c.title,'status':c.status,'sent_count':c.sent_count,'failed_count':c.failed_count} for c in db.scalars(select(Campaign).order_by(Campaign.id.desc())).all()]
@app.post('/v1/media',dependencies=[Depends(current_admin)])
async def upload(file:UploadFile=File(...),db:Session=Depends(get_db)):
 raw=await file.read(settings.max_upload_mb*1024*1024+1)
 if len(raw)>settings.max_upload_mb*1024*1024: raise HTTPException(413,'File quá lớn')
 if not raw: raise HTTPException(400,'File rỗng')
 name=uuid.uuid4().hex; (Path(settings.media_dir)/name).write_bytes(raw); m=Media(filename=Path(file.filename or 'upload').name,storage_name=name,mime_type=file.content_type or 'application/octet-stream',size=len(raw),sha256=hashlib.sha256(raw).hexdigest()); db.add(m); db.commit(); db.refresh(m); audit(db,'media.uploaded',str(m.id)); return {'id':m.id,'filename':m.filename,'size':m.size,'sha256':m.sha256}
@app.get('/v1/media',dependencies=[Depends(current_admin)])
def media(db:Session=Depends(get_db)): return [{'id':m.id,'filename':m.filename,'mime_type':m.mime_type,'size':m.size} for m in db.scalars(select(Media).order_by(Media.id.desc())).all()]
@app.get('/v1/media/{mid}/download',dependencies=[Depends(current_admin)])
def download(mid:int,db:Session=Depends(get_db)):
 from fastapi.responses import FileResponse
 m=db.get(Media,mid)
 if not m: raise HTTPException(404,'Không tìm thấy file')
 p=Path(settings.media_dir)/m.storage_name
 if not p.is_file(): raise HTTPException(404,'File không tồn tại')
 return FileResponse(p,media_type=m.mime_type,filename=m.filename)
@app.get('/v1/audit',dependencies=[Depends(current_admin)])
def logs(db:Session=Depends(get_db)): return [{'id':x.id,'action':x.action,'detail':x.detail,'created_at':x.created_at} for x in db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(200)).all()]
