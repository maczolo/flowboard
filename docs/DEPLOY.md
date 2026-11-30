# Deploying to Netlify

Flowboard is a static, offline-first web app. The repository root is the development source; Netlify publishes the curated `dist/` folder produced by the build script.

## One-click from the repo
1. In Netlify, choose **Add new site → Import an existing project** and select this repository.
2. Build settings are read from `netlify.toml`:
   - Build command: `npm run build`
   - Publish directory: `dist`
3. Deploy. Preview deploys use the same settings.

No environment variables are required. The optional `node server.js` collaboration server is **not** part of a static deployment — local boards, offline sync between tabs, PWA install, and all client features work without it.

## Manual deploy
```bash
npm run build          # writes dist/
# Drag dist/ onto https://app.netlify.com/drop, or:
npx netlify-cli deploy --dir=dist --prod
```

## What is in `dist/`
`index.html`, `styles.css`, `src/*.js`, `vendor/`, `plugins/example.js`, `manifest.webmanifest`, `icon.svg`, `sw.js`, plus `_redirects` and `_headers`. Server code, tests, docs, and `node_modules` are excluded.

## Notes
- The app uses relative paths, so it works at the site root and on preview URLs.
- Hash links such as `#view="work"` and `#view="portfolio"` are handled in the browser; `_redirects` sends unknown paths back to `index.html`.
- `sw.js` and `index.html` are served with `no-cache` so updates appear on the next visit.
- To enable the shared-workspace features, run `node server.js` separately and connect the client to that URL, or host the server on a platform that supports long-lived Node processes and SSE.

## Vercel
Import the repository into Vercel. `vercel.json` sets:
- Build command: `npm run build`
- Output directory: `dist`
- SPA rewrite to `/index.html` and basic cache/security headers

No environment variables are needed. Preview deployments use the same settings.

## Run locally on localhost
```bash
npm run dev     # builds dist/ then serves http://localhost:3000
# or, after a build:
npm start       # serves the existing dist/ folder
```
Set `PORT` and `HOST` to change the address, e.g. `PORT=4173 npm start`. `npx vercel dev` also works with `vercel.json`.

## Supabase (optional)
Supabase is a separate managed backend, not part of the static build. Run `supabase/schema.sql` once, then connect from **Settings → Supabase sync**. Realtime, Auth/MFA, private Storage, cloud templates, audit and calendar sync all work from the static deploy. See `docs/SUPABASE.md`. Deploy the example calendar proxy with `supabase functions deploy calendar-sync --no-verify-jwt`.

## Other static hosts
The same `dist/` folder works on GitHub Pages, Netlify, S3, or any static host with `npm run build`.

## With the collaboration server
Run `node server.js` behind a reverse proxy (nginx/Caddy). Set `PORT` if needed:

```bash
PORT=3000 node server.js
```

The server serves the app itself, so a single process is enough. Persistent state lives in `server-data.json`, users in `server-users.json`, and admin events in `server-audit.log` — mount a persistent volume for these or back them up via the owner-only `/api/backup` endpoint.

For HTTPS, terminate TLS at the proxy. Service workers and push notifications require HTTPS (or localhost).

Environment:
- `PORT` — listening port (default 3000)
- No npm dependencies are required at runtime by the app itself.

Owners can call `GET /api/backup?token=...` and restore with `POST /api/restore`. The in-app JSON export/import provides a client-side backup path that does not require the server.
