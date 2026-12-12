#!/usr/bin/env sh
set -eu
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Set BACKUP_ENCRYPTION_PASSPHRASE in environment}"
: "${1:?Usage: scripts/restore-db.sh backups/postgres-TIMESTAMP.dump.enc}"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -in "$1" -out "$TMP" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
docker compose exec -T db sh -c 'pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$TMP"
echo 'Database restore completed. Restore the matching media archive separately before starting workers.'
