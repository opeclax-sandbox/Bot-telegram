#!/usr/bin/env sh
set -eu
: "${1:?Usage: scripts/restore-media.sh backups/media-TIMESTAMP.tar.gz}"
MEDIA_VOLUME="$(docker volume ls --format '{{.Name}}' | grep '_media_data$' | head -n 1 || true)"
if [ -z "$MEDIA_VOLUME" ]; then echo "media_data volume not found" >&2; exit 1; fi
echo "WARNING: this replaces all current files in $MEDIA_VOLUME."
docker run --rm -i -v "$MEDIA_VOLUME:/data" alpine:3.20 sh -c 'find /data -mindepth 1 -maxdepth 1 -exec rm -rf {} +; tar -xzf - -C /data' < "$1"
echo "Media restore completed."
