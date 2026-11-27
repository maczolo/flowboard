# Mobile wrapper (optional)

Flowboard already works as a PWA and adapts its UI to phones. `capacitor.config.json` is ready if you want native shells with haptics, a share sheet, and push notifications.

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
npx cap sync
```

Then open the native projects with `npx cap open ios` / `npx cap open android`. The web assets are the repository root (`webDir: "."`), so no build step is needed.

## Native extras to wire up
- **Haptics** — call `@capacitor/haptics` on drag start/drop and swipe actions.
- **Share sheet** — use `@capacitor/share` for board/JSON/`.ics` exports instead of downloads.
- **Push** — configure Firebase Cloud Messaging credentials and point the reminder code at `@capacitor/push-notifications`.

Until those plugins are installed and wired, the PWA path (`index.html` → Add to Home Screen) is the recommended mobile experience.
