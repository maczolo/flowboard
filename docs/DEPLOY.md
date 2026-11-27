# Deployment

## Static app (no server)
Copy these files to any static host (GitHub Pages, Netlify, Vercel, S3):

```
index.html  styles.css  icon.svg  manifest.webmanifest  sw.js  src/*.js
```

No build command is needed. Boards stay in each browser's localStorage/IndexedDB.

## With the collaboration server
Run `node server.js` behind a reverse proxy (nginx/Caddy). Set `PORT` if needed.

```bash
PORT=3000 node server.js
```

The server serves the app itself, so a single process is enough. Persistent state lives in `server-data.json`, users in `server-users.json`, and admin events in `server-audit.log` — mount a persistent volume for these or back them up via the owner-only `/api/backup` endpoint.

For HTTPS, terminate TLS at the proxy. Service workers and push notifications require HTTPS (or localhost).

## Environment
- `PORT` — listening port (default 3000)
- No npm dependencies are required at runtime.

## Backups
Owners can call `GET /api/backup?token=...` and restore with `POST /api/restore`. The in-app JSON export/import provides a client-side backup path that does not require the server.
