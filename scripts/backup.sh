#!/usr/bin/env sh
set -eu
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Set BACKUP_ENCRYPTION_PASSPHRASE in environment}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
# Database dump is streamed and encrypted; password is supplied via environment, never command args.
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$TMP"
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$TMP" -out "$BACKUP_DIR/postgres-$STAMP.dump.enc" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
# Persist the named media volume separately; restore both artifacts together.
docker run --rm -v telegram-hub_media_data:/data:ro -v "$PWD/$BACKUP_DIR:/backup" alpine:3.20 tar -czf "/backup/media-$STAMP.tar.gz" -C /data .
find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete
printf 'Encrypted database and media backups created: %s\n' "$STAMP"
