import asyncio
from datetime import datetime, timezone
from pathlib import Path

from aiogram import Bot as TgBot
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter, TelegramBadRequest
from aiogram.types import FSInputFile
from celery import Celery
from sqlalchemy import select, func

from .config import settings
from .db import SessionLocal
from .models import Bot, BotUser, Campaign, Delivery, Media
from .security import decrypt_secret

celery_app = Celery("telegram_hub", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.update(
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    beat_schedule={
        "dispatch-due-campaigns-every-20-seconds": {
            "task": "dispatch_due_campaigns", "schedule": 20.0
        }
    },
    timezone="UTC",
)

@celery_app.task(name="send_campaign", bind=True, max_retries=5)
def send_campaign(self, campaign_id: int):
    try:
        asyncio.run(_send(campaign_id))
    except Exception as exc:
        raise self.retry(exc=exc, countdown=min(300, 2 ** self.request.retries * 5))

@celery_app.task(name="dispatch_due_campaigns")
def dispatch_due_campaigns():
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        due = db.scalars(select(Campaign).where(
            Campaign.status == "scheduled",
            Campaign.scheduled_at <= now
        ).order_by(Campaign.scheduled_at).limit(100)).all()
        ids = [c.id for c in due]
        for c in due:
            c.status = "queued"
        db.commit()
        for campaign_id in ids:
            send_campaign.delay(campaign_id)
        return len(ids)
    finally:
        db.close()

async def _send(campaign_id: int):
    db = SessionLocal()
    tg = None
    try:
        campaign = db.get(Campaign, campaign_id)
        if not campaign or campaign.status in ("completed", "cancelled"):
            return
        bot_row = db.get(Bot, campaign.bot_id)
        if not bot_row or not bot_row.enabled:
            campaign.status = "failed"
            db.commit()
            return
        media = db.get(Media, campaign.media_id) if campaign.media_id else None
        media_path = Path(settings.media_dir) / media.storage_name if media else None
        if media and (not media_path or not media_path.is_file()):
            campaign.status = "failed"
            db.commit()
            return

        campaign.status = "sending"
        db.commit()
        tg = TgBot(decrypt_secret(bot_row.token_encrypted))
        recipients = db.scalars(select(BotUser).where(
            BotUser.bot_id == bot_row.id, BotUser.status == "active"
        ).order_by(BotUser.id)).all()

        for user in recipients:
            db.refresh(campaign)
            if campaign.status == "cancelled":
                break
            delivery = db.scalar(select(Delivery).where(
                Delivery.campaign_id == campaign.id, Delivery.user_id == user.id
            ))
            if delivery and delivery.status == "sent":
                continue
            if delivery is None:
                delivery = Delivery(campaign_id=campaign.id, user_id=user.id, status="pending")
                db.add(delivery)
                db.commit()

            delivered = False
            for attempt in range(1, 6):
                delivery.attempts = attempt
                try:
                    if media and media_path:
                        upload = FSInputFile(media_path, filename=media.filename)
                        caption = campaign.message or None
                        if media.mime_type.startswith("image/"):
                            await tg.send_photo(user.telegram_id, upload, caption=caption)
                        elif media.mime_type.startswith("video/"):
                            await tg.send_video(user.telegram_id, upload, caption=caption)
                        else:
                            await tg.send_document(user.telegram_id, upload, caption=caption)
                    else:
                        await tg.send_message(user.telegram_id, campaign.message)
                    delivery.status = "sent"
                    delivery.error = None
                    campaign.sent_count += 1
                    db.commit()
                    delivered = True
                    await asyncio.sleep(1.05)
                    break
                except TelegramRetryAfter as exc:
                    db.commit()
                    await asyncio.sleep(float(exc.retry_after) + 1)
                except TelegramForbiddenError as exc:
                    user.status = "blocked"
                    delivery.status = "failed"
                    delivery.error = str(exc)[:500]
                    db.commit()
                    break
                except TelegramBadRequest as exc:
                    delivery.status = "failed"
                    delivery.error = str(exc)[:500]
                    db.commit()
                    break
                except Exception as exc:
                    delivery.error = str(exc)[:500]
                    db.commit()
                    if attempt < 5:
                        await asyncio.sleep(min(60, 2 ** attempt))
                    else:
                        delivery.status = "failed"
                        db.commit()
            if not delivered and delivery.status != "failed":
                delivery.status = "failed"
                delivery.error = delivery.error or "Retry limit reached"
                db.commit()
            if not delivered:
                campaign.failed_count += 1
                db.commit()

        if campaign.status != "cancelled":
            failed = db.scalar(select(Delivery.id).where(
                Delivery.campaign_id == campaign.id, Delivery.status == "failed"
            ).limit(1))
            campaign.status = "completed_with_errors" if failed else "completed"
            db.commit()
    finally:
        if tg:
            await tg.session.close()
        db.close()
