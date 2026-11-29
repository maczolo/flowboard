# Mobile wrapper (optional)

Flowboard already works as a PWA and adapts its UI to phones. `capacitor.config.json` is ready if you want native shells with haptics, a share sheet, and push notifications.

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npm run cap:add:ios       # or: npm run cap:add:android
npm run cap:sync          # builds www/ then syncs the native project
npm run cap:open:ios      # or: npm run cap:open:android
```

The `ios/` and `android/` native projects are checked in and already synced with the current web bundle. After changing web code, run `npm run cap:sync` to refresh them. `capacitor.config.json` points at `www/`, a curated copy of the app shell built by `npm run build:web` (`index.html`, CSS, `src/`, `vendor/`, plugin example, manifest, service worker, icon). Server code, tests and `node_modules` are excluded. The generated `www/` folder is gitignored.

The app detects native platforms at runtime (`window.Capacitor.isNativePlatform()`) and uses the Vibration API for light haptics when opening cards.

## Native extras to wire up
- **Haptics plugin** — `@capacitor/haptics` gives finer control than the built-in Vibration API on drag start/drop and swipe actions.
- **Share sheet** — use `@capacitor/share` for board/JSON/`.ics` exports instead of downloads.
- **Push** — configure Firebase Cloud Messaging credentials and point the reminder code at `@capacitor/push-notifications`.

Until those plugins are installed and wired, the PWA path (`index.html` → Add to Home Screen) is the recommended mobile experience.
