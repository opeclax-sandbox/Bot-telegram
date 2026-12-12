# Telegram Hub External Video API

Base URL: `https://hub.ocodejs.studio/external/v1`

## Access and security

Create a key in Dashboard → API Docs. A key is shown only once. Store it in a server-side secret manager and send it as `X-API-Key`. Never embed it in a public browser bundle, mobile app source, or URL query parameter. Revoke compromised keys in the dashboard.

The external API is read-only. It exposes only records with an HTTPS playback URL and an administrator's explicit rights clearance. Telegram post metadata by itself is not a playable media URL.

## Endpoints

- `GET /videos?limit=30&offset=0&q=keyword` — list cleared videos; limit is clamped to 1–100.
- `GET /videos/{source_id}/{message_id}` — retrieve one cleared video.

## Example

```bash
curl 'https://hub.ocodejs.studio/external/v1/videos?limit=30' \
  -H 'X-API-Key: th_live_YOUR_KEY'
```

Response items include `playback_url` and `playback_type` (`file` or `hls`). For MP4/WebM, a consuming website can use:

```html
<video controls playsinline src="VIDEO.playback_url"></video>
```

HLS playback requires native HLS support or an HLS JavaScript player.

## Clear a media URL for distribution

After syncing the Telegram catalog, an administrator can attach a separately hosted, licensed media URL to a catalog item:

```bash
curl -X PUT 'https://hub.ocodejs.studio/v1/video-catalog/-1001234567890/456/playback' \
  -H 'Authorization: Bearer ADMIN_JWT' \
  -H 'Content-Type: application/json' \
  -d '{"playback_url":"https://cdn.example.com/licensed/movie.mp4","rights_confirmed":true}'
```

This endpoint requires an admin JWT. The URL must be absolute HTTPS, must not contain embedded credentials, and the administrator must explicitly confirm distribution rights. The system stores the URL and clearance flag; it does not download, proxy, scrape, or rehost the Telegram media.

## Status codes

- `200` success
- `400` invalid media URL or missing rights confirmation
- `401` missing/invalid/revoked API key
- `403` administrator role required for management endpoints
- `404` item missing or not cleared for playback
- `405` external API is read-only

## Important

Only attach URLs for media you own or are licensed to distribute. A Telegram post URL, private-channel message, or metadata record is not proof of playback rights.
