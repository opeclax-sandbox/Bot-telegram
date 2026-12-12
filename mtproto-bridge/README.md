# Telegram Hub MTProto Bridge

Node.js service for Telegram user-account MTProto operations. It is separate from the Cloudflare Worker because GramJS requires a persistent Node runtime and session storage.

## Required environment

- `TELEGRAM_API_ID` and `TELEGRAM_API_HASH`: create at https://my.telegram.org.
- `TELEGRAM_BRIDGE_TOKEN`: long random shared secret used only between the Worker and this service.
- `TELEGRAM_SESSION_KEY`: long random encryption key for the persisted Telegram StringSession.
- `SESSION_FILE`: optional, defaults to `/data/session.enc`.
- `PORT`: optional, defaults to `8788`.

Mount a persistent volume at `/data`. The Telegram StringSession is AES-256-GCM encrypted at rest. Never expose this service publicly without HTTPS and a strong bridge token.

## Run

```sh
docker build -t telegram-hub-mtproto ./mtproto-bridge
docker run -d --restart unless-stopped -p 8788:8788 -v telegram-hub-session:/data \
  -e TELEGRAM_API_ID=... -e TELEGRAM_API_HASH=... \
  -e TELEGRAM_BRIDGE_TOKEN=... -e TELEGRAM_SESSION_KEY=... \
  telegram-hub-mtproto
```

Configure the Worker secrets `MTPROTO_BRIDGE_URL` (HTTPS base URL) and `MTPROTO_BRIDGE_TOKEN` (same value as `TELEGRAM_BRIDGE_TOKEN`). The Worker validates the signed admin JWT before forwarding requests.

Telegram itself chooses whether the login code is delivered in-app, by SMS, or through another supported method. Only the valid code issued for the current login attempt is accepted. Two-step verification is handled separately.

This service is single-account/single-session by design. Keep its persistent volume and encryption key backed up securely. Do not commit credentials or session files.
