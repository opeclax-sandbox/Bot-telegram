#!/usr/bin/env sh
set -eu
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Set BACKUP_ENCRYPTION_PASSPHRASE in environment}"
: "${1:?Usage: scripts/restore-db.sh backups/postgres-TIMESTAMP.dump.enc}"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
EXPECTED="$(cat "$1.hmac")"
ACTUAL="$(openssl dgst -sha256 -hmac "$BACKUP_ENCRYPTION_PASSPHRASE" "$1" | awk '{print $NF}')"
[ "$ACTUAL" = "$EXPECTED" ] || { echo "Backup integrity check failed" >&2; exit 1; }
openssl enc -d -aes-256-cbc -pbkdf2 -in "$1" -out "$TMP" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
docker compose exec -T db sh -c 'pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$TMP"
echo 'Database restore completed. Restore the matching media archive separately before starting workers.'
