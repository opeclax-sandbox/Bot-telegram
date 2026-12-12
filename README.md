# Telegram Hub

Self-hosted control plane for multiple Telegram bots: admin dashboard, subscriber management, opt-in campaigns, media library, audit log and REST API.

## Stack
- FastAPI + SQLAlchemy + PostgreSQL
- Aiogram 3 polling runner
- Celery + Redis campaign worker
- React + Vite dashboard
- Docker Compose

## Run locally or on a Linux server
1. Install Docker Engine and the Docker Compose plugin.
2. Clone: git clone https://github.com/websitexcode/Bot-telegram.git && cd Bot-telegram
3. Configure: cp .env.example .env
4. Generate SECRET_KEY: openssl rand -hex 32
5. Generate Fernet key: docker run --rm python:3.12-slim sh -c "pip install cryptography -q && python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'"
6. Edit `.env`: set unique `SECRET_KEY`, strong `ADMIN_PASSWORD`, `POSTGRES_PASSWORD`, and `BOT_TOKEN_ENCRYPTION_KEY`. Keep the database credentials in `.env`; Compose constructs the internal `DATABASE_URL` from these values.
7. Start: docker compose up -d --build
8. Dashboard: `http://SERVER_IP:8080`. API is private to the Docker network; use the dashboard's `/health` route for a basic health check.

## Bot onboarding
Create a bot with @BotFather and add its token in Dashboard → Bots. Enabled bots are started by the polling worker. Users must press /start before campaigns can reach them. /stop opts out.

## Features in this initial implementation
- Admin login using environment credentials and bearer JWT.
- Add, enable/disable and delete bots; bot tokens are encrypted at rest with Fernet.
- Subscriber collection on /start and opt-out on /stop.
- Text campaigns through Celery/Redis, with per-chat pacing and handling of Telegram 429/403 errors.
- Authenticated media upload/list/download with size limit and SHA-256 metadata.
- Alembic-managed initial database migration; the API applies migrations before becoming healthy.
- CI checks Python compilation, encryption/JWT unit tests, and dashboard production build.
- Audit events and mobile-friendly dashboard.

## API
- POST /v1/auth/login
- GET /v1/dashboard
- GET/POST /v1/bots; PATCH/DELETE /v1/bots/{id}
- GET /v1/users
- GET/POST /v1/campaigns
- GET/POST /v1/media
- GET /v1/media/{id}/download
- GET /v1/audit

## Deployment and security notes
This is a functional MVP foundation, not a production-audited release. Do not expose it directly to the public internet until a TLS reverse proxy, firewall rules, secure database credentials, encrypted backups and monitoring are configured. The dashboard is served by Nginx and proxies API requests internally; add HTTPS termination in front of it.

The initial version does not yet implement role-based admin accounts, 2FA, external partner API keys, signed download URLs, malware scanning, object storage/MinIO, media attachments in campaigns, campaign scheduling/pause/cancel, live progress, role-based admin accounts, 2FA, external partner API keys, signed download URLs, malware scanning, object storage/MinIO, media attachments in campaigns, campaign scheduling/pause/cancel, live progress, rate limiting, backup automation and full API/Telegram integration tests. These are follow-on milestones. Campaigns must only target people who opted in by pressing /start; never use the system for unsolicited spam.
