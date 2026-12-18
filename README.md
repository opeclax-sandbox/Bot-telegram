# Telegram Hub

## Deploy the MTProto Bridge (free test instance)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/opeclax-sandbox/Bot-telegram/tree/feature/cloudflare-workers-hub)

The Blueprint creates only the Node.js MTProto Bridge as a Render **Free** web service. Free instances can sleep after 15 minutes without inbound traffic and may restart; they are suitable for testing, not guaranteed 24/7 production. Do not upgrade to a paid plan.

During setup, provide these secrets in Render:
- `TELEGRAM_API_ID` and `TELEGRAM_API_HASH`: credentials from Telegram's developer portal.
- `TELEGRAM_BRIDGE_TOKEN`: a strong random secret shared with the Cloudflare Worker and Zite app as `MTPROTO_BRIDGE_TOKEN`.
- `TELEGRAM_SESSION_KEY`: generated automatically by the Blueprint.

The Blueprint sets the encrypted session store URL to the existing Cloudflare Worker. Do not publish any of these secrets in GitHub or chat.


Self-hosted control plane for multiple Telegram bots: admin dashboard, subscriber management, opt-in campaigns, media library, audit log and REST API.

## Stack
- FastAPI + SQLAlchemy + PostgreSQL
- Aiogram 3 polling runner
- Celery + Redis campaign worker
- React + Vite dashboard
- Docker Compose

## Run locally or on a Linux server
1. Install Docker Engine and the Docker Compose plugin.
2. Clone: git clone https://github.com/opeclax-sandbox/Bot-telegram.git && cd Bot-telegram
3. Configure: cp .env.example .env
4. Generate SECRET_KEY: openssl rand -hex 32
5. Generate Fernet key: docker run --rm python:3.12-slim sh -c "pip install cryptography -q && python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'"
6. Edit `.env`: set unique `SECRET_KEY`, strong `ADMIN_PASSWORD`, `ADMIN_RECOVERY_EMAIL`, `POSTGRES_PASSWORD`, and `BOT_TOKEN_ENCRYPTION_KEY`. Configure `SMTP_*` and `PUBLIC_BASE_URL` for password recovery before public exposure. Keep the database credentials in `.env`; Compose constructs the internal `DATABASE_URL` from these values.
7. Start: docker compose up -d --build
8. Dashboard: `http://SERVER_IP:8080`. API is private to the Docker network; use the dashboard's `/health` route for a basic health check.

## HTTPS on a Linux host
1. Point your DNS A/AAAA record for the domain to the Linux host.
2. Set `DOMAIN` and `ACME_EMAIL` in `.env`; allow inbound TCP 80/443 and UDP 443.
3. Start the HTTPS profile: `docker compose --profile https up -d --build`.
4. Caddy obtains and renews certificates automatically. The Dashboard port is bound to localhost; public traffic should enter through Caddy.

## Backups and restore
- Set a long `BACKUP_ENCRYPTION_PASSPHRASE` in `.env` and protect that secret separately.
- Run `sh scripts/backup.sh` to create an encrypted PostgreSQL dump and an encrypted media archive in `./backups`.
- Restore the database with `sh scripts/restore-db.sh backups/postgres-TIMESTAMP.dump.enc`.
- Restore matching media with `sh scripts/restore-media.sh backups/media-TIMESTAMP.tar.gz.enc`.
- Backups are not a substitute for off-host replication. Copy backup artifacts to encrypted off-site storage and periodically test restores.

## Bot onboarding
Create a bot with @BotFather and add its token in Dashboard → Bots. Enabled bots are started by the polling worker. Users must press /start before campaigns can reach them. /stop opts out.

## Features in this initial implementation
- Database-backed admin accounts with admin/operator/viewer roles, PBKDF2 password hashes and revocable bearer JWT sessions.
- TOTP two-factor enrollment and login enforcement for accounts with 2FA enabled.
- Redis-backed login/recovery rate limits, progressive account lockout after repeated failed password/2FA attempts, and single-use password-reset links with hashed tokens and session revocation.
- Password recovery is available only after the admin verifies ownership of the recovery email through a time-limited, single-use link. Verification and reset tokens are stored as hashes; recovery email delivery requires SMTP STARTTLS.
- TOTP enrollment generates 10 one-time backup codes. Only hashes are stored; codes are shown once, consumed on use, and can be regenerated with a current Authenticator code.
- Add, enable/disable and delete bots; bot tokens are encrypted at rest with Fernet.
- Subscriber collection on /start and opt-out on /stop.
- Immediate or scheduled campaigns through Celery/Redis, with media attachments, per-recipient delivery records, bounded retries, Telegram 429 backoff and blocked-user handling.
- Celery Beat dispatches due campaigns; active campaigns can be cancelled.
- Authenticated media upload/list/download with size limit and SHA-256 metadata.
- Alembic-managed initial database migration; the API applies migrations before becoming healthy.
- CI checks Python compilation, encryption/JWT unit tests, and dashboard production build.
- Audit events and mobile-friendly dashboard.

## API
- POST /v1/auth/login
- POST /v1/auth/password-reset/request (generic response to prevent account enumeration)
- POST /v1/auth/password-reset/confirm
- GET /v1/dashboard
- GET/POST /v1/bots; PATCH/DELETE /v1/bots/{id}
- GET /v1/users
- GET/POST /v1/campaigns; POST /v1/campaigns/{id}/cancel
- POST /v1/auth/recovery-email/request and /v1/auth/recovery-email/verify
- GET /v1/auth/recovery-email/status
- POST /v1/auth/2fa/setup, /v1/auth/2fa/enable, /v1/auth/2fa/disable
- GET /v1/auth/2fa/status; POST /v1/auth/2fa/backup-codes/regenerate
- GET/POST /v1/admins; PATCH /v1/admins/{id}/role and /disable
- GET/POST /v1/media
- GET /v1/media/{id}/download
- GET /v1/audit

## Deployment and security notes
This is a functional MVP foundation, not a production-audited release. Do not expose it directly to the public internet until a TLS reverse proxy, firewall rules, secure database credentials, encrypted backups and monitoring are configured. The dashboard is served by Nginx and proxies API requests internally; add HTTPS termination in front of it.

Remaining production work includes external partner API keys, signed download URLs, malware scanning, object storage/MinIO, campaign pause/resume and live progress, backup monitoring/off-site replication, restore drills, SMTP delivery verification, recovery-email ownership verification and 2FA backup-code operational testing, and live tests against a dedicated Telegram test bot. HTTPS is provided by the optional Caddy profile; production DNS and firewall configuration are still operator responsibilities. Campaigns must only target people who opted in by pressing /start; never use the system for unsolicited spam.
