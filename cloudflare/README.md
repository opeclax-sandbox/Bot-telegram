# Telegram Hub — Cloudflare deployment

Target: https://hub.ocodejs.studio

This branch adds a Cloudflare Workers deployment path. It does not deploy Docker, FastAPI, PostgreSQL or Redis. The Worker uses SQLite-backed Durable Objects for application records, R2 for media, Queues for campaign delivery, Telegram webhooks, and GitHub Actions for CI/CD.

## GitHub Actions secrets

Add these repository Actions secrets before the first deployment:
- `CLOUDFLARE_API_TOKEN`: Cloudflare API token with Workers Scripts edit, Workers Routes edit, D1 not required, Durable Objects edit, R2 Storage edit, Queues edit, and account read permissions.
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare account ID that owns the active `ocodejs.studio` zone.

After deployment, set Worker secrets with Wrangler (or add a separate secured setup workflow):
- `JWT_SECRET`: random high-entropy secret.
- `BOT_ENCRYPTION_KEY`: random high-entropy secret.
- `BOOTSTRAP_KEY`: random one-time admin provisioning secret.
- `TELEGRAM_WEBHOOK_SECRET`: Telegram webhook secret token (1-256 chars, Telegram allowed characters).

Example:
```sh
npx wrangler secret put JWT_SECRET
npx wrangler secret put BOT_ENCRYPTION_KEY
npx wrangler secret put BOOTSTRAP_KEY
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
```

## Provision the first real admin

Add the four runtime values as GitHub Actions secrets named `JWT_SECRET`, `BOT_ENCRYPTION_KEY`, `BOOTSTRAP_KEY`, and `TELEGRAM_WEBHOOK_SECRET`. Use independent random values; never reuse the Telegram bot token or account password. The workflow installs these as Worker secrets before deploying. After the first successful deployment, call:
```sh
curl -X POST https://hub.ocodejs.studio/setup/admin \
  -H "content-type: application/json" \
  -H "x-bootstrap-key: YOUR_BOOTSTRAP_KEY" \
  --data '{"username":"admin","password":"USE_A_NEW_PASSWORD_AT_LEAST_12_CHARS"}'
```
This is a one-time bootstrap: it refuses to run after the first admin has been created. Never commit credentials or tokens.

## Telegram webhook

For each bot, set its webhook to:
`https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://hub.ocodejs.studio/telegram/<BOT_ID>&secret_token=<TELEGRAM_WEBHOOK_SECRET>`

## Notes / scope

- This is a migration foundation, not a feature-complete port of every FastAPI endpoint. The existing Python backend remains intact on the parent branch.
- Current Worker routes cover admin bootstrap/login, dashboard counts, bot CRUD, subscriber capture via /start and /stop, campaign queueing, media upload/download, and audit listing.
- Existing FastAPI 2FA, recovery-email flows, password-reset flows, admin RBAC management, campaign media delivery, and complete audit parity are not yet ported.
- Campaign schedule trigger runs every five minutes. Validate timezone handling and rate limits before production bulk sends.
- Queue consumer currently sends text messages; media campaigns need a subsequent Telegram media delivery implementation.
- Do not merge into main until CI, deployment, webhook, admin login, upload/download, and test campaign checks pass.
