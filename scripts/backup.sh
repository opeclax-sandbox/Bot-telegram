#!/usr/bin/env sh
set -eu
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Set BACKUP_ENCRYPTION_PASSPHRASE in environment}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$TMP"
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$TMP" -out "$BACKUP_DIR/postgres-$STAMP.dump.enc" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
# Determine the Compose-created named volume instead of assuming the project name.
MEDIA_VOLUME="$(docker volume ls --format '{{.Name}}' | grep '_media_data
if [ -z "$MEDIA_VOLUME" ]; then echo "media_data volume not found" >&2; exit 1; fi
docker run --rm -v "$MEDIA_VOLUME:/data:ro" -v "$PWD/$BACKUP_DIR:/backup" alpine:3.20 tar -czf "/backup/media-$STAMP.tar.gz" -C /data .
find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete
printf 'Encrypted database and media backups created: %s\n' "$STAMP"
 | head -n 1 || true)"
if [ -z "$MEDIA_VOLUME" ]; then echo "media_data volume not found" >&2; exit 1; fi
docker run --rm -v "$MEDIA_VOLUME:/data:ro" -v "$PWD/$BACKUP_DIR:/backup" alpine:3.20 tar -czf "/backup/media-$STAMP.tar.gz" -C /data .
find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete
printf 'Encrypted database and media backups created: %s\n' "$STAMP"
