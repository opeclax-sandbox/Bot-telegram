import os
import pytest
from aiogram import Bot

@pytest.mark.skipif(
    not os.getenv("TELEGRAM_TEST_BOT_TOKEN") or not os.getenv("TELEGRAM_TEST_CHAT_ID"),
    reason="Set a dedicated test bot token and consenting chat ID to run live Telegram checks",
)
@pytest.mark.asyncio
async def test_live_telegram_bot_can_send_to_opted_in_test_chat():
    bot = Bot(os.environ["TELEGRAM_TEST_BOT_TOKEN"])
    try:
        me = await bot.get_me()
        assert me.is_bot
        result = await bot.send_message(
            int(os.environ["TELEGRAM_TEST_CHAT_ID"]),
            "Telegram Hub integration check: connection verified.",
        )
        assert result.message_id > 0
    finally:
        await bot.session.close()
