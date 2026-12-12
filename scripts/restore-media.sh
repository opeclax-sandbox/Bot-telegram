#!/usr/bin/env sh
set -eu
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Set BACKUP_ENCRYPTION_PASSPHRASE in environment}"
: "${1:?Usage: scripts/restore-media.sh backups/media-TIMESTAMP.tar.gz.enc}"
MEDIA_VOLUME="$(docker volume ls --format '{{.Name}}' | grep '_media_data$' | head -n 1 || true)"
if [ -z "$MEDIA_VOLUME" ]; then echo "media_data volume not found" >&2; exit 1; fi
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
EXPECTED="$(cat "$1.hmac")"
ACTUAL="$(openssl dgst -sha256 -hmac "$BACKUP_ENCRYPTION_PASSPHRASE" "$1" | awk '{print $NF}')"
[ "$ACTUAL" = "$EXPECTED" ] || { echo "Backup integrity check failed" >&2; exit 1; }
openssl enc -d -aes-256-cbc -pbkdf2 -in "$1" -out "$TMP" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
echo "WARNING: this replaces all current files in $MEDIA_VOLUME."
docker run --rm -i -v "$MEDIA_VOLUME:/data" alpine:3.20 sh -c 'find /data -mindepth 1 -maxdepth 1 -exec rm -rf {} +; tar -xzf - -C /data' < "$TMP"
echo "Media restore completed."
