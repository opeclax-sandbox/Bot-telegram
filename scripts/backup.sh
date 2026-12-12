#!/usr/bin/env sh
set -eu
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Set BACKUP_ENCRYPTION_PASSPHRASE in environment}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DB_TMP="$(mktemp)"
MEDIA_TMP="$(mktemp)"
trap 'rm -f "$DB_TMP" "$MEDIA_TMP"' EXIT
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$DB_TMP"
MEDIA_VOLUME="$(docker volume ls --format '{{.Name}}' | grep '_media_data$' | head -n 1 || true)"
if [ -z "$MEDIA_VOLUME" ]; then echo "media_data volume not found" >&2; exit 1; fi
docker run --rm -v "$MEDIA_VOLUME:/data:ro" alpine:3.20 tar -czf - -C /data . > "$MEDIA_TMP"
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$DB_TMP" -out "$BACKUP_DIR/postgres-$STAMP.dump.enc" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$MEDIA_TMP" -out "$BACKUP_DIR/media-$STAMP.tar.gz.enc" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
# HMAC detects tampering before decrypting CBC ciphertext.
openssl dgst -sha256 -hmac "$BACKUP_ENCRYPTION_PASSPHRASE" "$BACKUP_DIR/postgres-$STAMP.dump.enc" | awk '{print $NF}' > "$BACKUP_DIR/postgres-$STAMP.dump.enc.hmac"
openssl dgst -sha256 -hmac "$BACKUP_ENCRYPTION_PASSPHRASE" "$BACKUP_DIR/media-$STAMP.tar.gz.enc" | awk '{print $NF}' > "$BACKUP_DIR/media-$STAMP.tar.gz.enc.hmac"
find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete
printf 'Encrypted database and media backups created: %s\n' "$STAMP"
