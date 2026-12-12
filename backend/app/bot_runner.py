import asyncio,logging
from aiogram import Bot,Dispatcher,Router,F
from aiogram.filters import CommandStart,Command
from sqlalchemy import select
from .db import SessionLocal
from .models import Bot as BotRow,BotUser
from .security import decrypt_secret
logging.basicConfig(level=logging.INFO)
async def poll(bot_id,token):
 bot=Bot(token); dp=Dispatcher(); r=Router()
 @r.message(CommandStart())
 async def start(m):
  db=SessionLocal()
  try:
   u=db.scalar(select(BotUser).where(BotUser.bot_id==bot_id,BotUser.telegram_id==m.from_user.id))
   if u: u.status='active'; u.username=m.from_user.username; u.first_name=m.from_user.first_name
   else: db.add(BotUser(bot_id=bot_id,telegram_id=m.from_user.id,username=m.from_user.username,first_name=m.from_user.first_name))
   db.commit()
  finally: db.close()
  await m.answer('Xin chào! Bạn đã đăng ký. Gửi /stop để ngừng nhận tin.')
 @r.message(Command('stop'))
 async def stop(m):
  db=SessionLocal()
  try:
   u=db.scalar(select(BotUser).where(BotUser.bot_id==bot_id,BotUser.telegram_id==m.from_user.id))
   if u: u.status='unsubscribed'; db.commit()
  finally: db.close()
  await m.answer('Đã ngừng nhận tin. Gửi /start để đăng ký lại.')
 @r.message(F.text)
 async def reply(m): await m.answer('Telegram Hub đã nhận tin nhắn của bạn.')
 dp.include_router(r)
 try: await dp.start_polling(bot)
 finally: await bot.session.close()
async def guarded_poll(bot_id,token):
 try: await poll(bot_id,token)
 except asyncio.CancelledError: raise
 except Exception: logging.exception('Bot %s polling stopped; will retry',bot_id)
async def main():
 running={}
 while True:
  db=SessionLocal()
  try: rows=db.scalars(select(BotRow).where(BotRow.enabled.is_(True))).all(); desired={b.id:decrypt_secret(b.token_encrypted) for b in rows}
  finally: db.close()
  for bot_id,task in list(running.items()):
   if bot_id not in desired or task.done():
    if not task.done(): task.cancel()
    running.pop(bot_id,None)
  for bot_id,token in desired.items():
   if bot_id not in running: running[bot_id]=asyncio.create_task(guarded_poll(bot_id,token))
  await asyncio.sleep(10)
if __name__=='__main__': asyncio.run(main())
