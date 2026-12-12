# Telegram Hub MTProto Bridge

Node.js service for Telegram user-account MTProto operations. It is deployed separately from the Cloudflare Worker because GramJS requires a Node.js runtime and outbound Telegram connectivity.

## Free deployment layout

- Render Free Web Service runs this Node.js bridge from this repository's `mtproto-bridge` directory.
- The free Render filesystem is ephemeral and the service can sleep after inactivity. Do not store Telegram sessions on the local filesystem.
- The bridge encrypts the GramJS StringSession with AES-256-GCM and stores the ciphertext in the existing Cloudflare Durable Object SQLite database through the authenticated internal endpoint `/internal/mtproto/session`.
- The same `TELEGRAM_BRIDGE_TOKEN` must be configured as the Cloudflare Worker secret `MTPROTO_BRIDGE_TOKEN`.
- Keep `TELEGRAM_SESSION_KEY` stable. Changing it makes the previously stored encrypted session unreadable.

## Required environment

- `TELEGRAM_API_ID` and `TELEGRAM_API_HASH`: Telegram application credentials from https://my.telegram.org.
- `TELEGRAM_BRIDGE_TOKEN`: strong random shared secret used only between the Worker and this service.
- `TELEGRAM_SESSION_KEY`: long random encryption key for the persisted Telegram StringSession. Render Blueprint generates this value.
- `SESSION_STORE_URL`: set to `https://hub.ocodejs.studio/internal/mtproto/session`.
- `PORT`: optional, defaults to `8788`.

The root-level `render.yaml` defines the free Render web service and prompts for the Telegram API credentials and bridge token. The Render service must be deployed from the connected GitHub repository and the `feature/cloudflare-workers-hub` branch.

Configure the Cloudflare Worker secrets:
- `MTPROTO_BRIDGE_URL`: the HTTPS `onrender.com` URL assigned to the Render service.
- `MTPROTO_BRIDGE_TOKEN`: exactly the same value as `TELEGRAM_BRIDGE_TOKEN`.

The Render free service can sleep after 15 minutes without inbound traffic and may restart. Its first request after sleep can take about a minute. The session ciphertext remains in Cloudflare Durable Object storage across restarts.

## Local run

Install dependencies in this directory, then run `npm start` with the required environment variables above.

## Security and behavior

- The bridge requires the shared token on all `/v1/mtproto/*` endpoints.
- Telegram session data is encrypted before it leaves the bridge.
- Telegram itself chooses whether a login code is delivered in-app, by SMS, or through another supported method. Only the valid code issued for the current login attempt is accepted.
- Two-step verification is handled separately.
- This service is single-account/single-session by design.
- Never commit Telegram credentials, bridge tokens, encryption keys, OTPs, passwords, or session data.
