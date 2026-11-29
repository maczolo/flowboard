# Mobile web app

Flowboard is a web application: open `index.html` directly, or serve the folder over HTTP to get the PWA and service-worker cache.

## Use it on a phone
- Open the app in a mobile browser and choose **Add to Home Screen** (iOS Safari: Share → Add to Home Screen; Android Chrome: menu → Install app).
- When served over HTTP(S), `manifest.webmanifest`, `sw.js`, and `icon.svg` make it installable and available offline.
- Touch support includes card drag (long-press), swipe actions, bottom-sheet dialogs, and an offline badge.

```bash
node server.js   # optional: http://localhost:3000, enables PWA install and collaboration
```

No iOS/Android project or build step is needed or included.
