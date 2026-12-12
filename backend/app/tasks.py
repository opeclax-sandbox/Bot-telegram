import asyncio
from celery import Celery
from aiogram import Bot as TgBot
from aiogram.exceptions import TelegramRetryAfter,TelegramForbiddenError,TelegramAPIError
from sqlalchemy import select
from .config import settings
from .db import SessionLocal
from .models import Bot,BotUser,Campaign,Delivery
from .security import decrypt_secret
celery_app=Celery('telegram_hub',broker=settings.redis_url,backend=settings.redis_url)
celery_app.conf.update(task_acks_late=True,worker_prefetch_multiplier=1)
@celery_app.task(name='send_campaign')
def send_campaign(campaign_id:int): asyncio.run(_send(campaign_id))
async def _send(campaign_id):
 db=SessionLocal()
 try:
  c=db.get(Campaign,campaign_id); b=db.get(Bot,c.bot_id) if c else None
  if not c or not b or not b.enabled: return
  c.status='sending'; db.commit(); tg=TgBot(decrypt_secret(b.token_encrypted))
  try:
   for u in db.scalars(select(BotUser).where(BotUser.bot_id==b.id,BotUser.status=='active')).all():
    d=db.scalar(select(Delivery).where(Delivery.campaign_id==c.id,Delivery.user_id==u.id))
    if d and d.status=='sent': continue
    if not d: d=Delivery(campaign_id=c.id,user_id=u.id); db.add(d); db.commit()
    try:
     await tg.send_message(u.telegram_id,c.message); d.status='sent'; c.sent_count+=1; db.commit(); await asyncio.sleep(1.05)
    except TelegramRetryAfter as e:
     await asyncio.sleep(e.retry_after+1)
     try: await tg.send_message(u.telegram_id,c.message); d.status='sent'; c.sent_count+=1
     except TelegramAPIError as x: d.status='failed'; d.error=str(x)[:500]; c.failed_count+=1
     db.commit()
    except TelegramForbiddenError as e: u.status='blocked'; d.status='failed'; d.error=str(e)[:500]; c.failed_count+=1; db.commit()
    except TelegramAPIError as e: d.status='failed'; d.error=str(e)[:500]; c.failed_count+=1; db.commit()
   c.status='completed'; db.commit()
  finally: await tg.session.close()
 finally: db.close()
