# Desktop app (optional)

The web app can be wrapped as a desktop app with Tauri. No code changes are needed — the web assets are the repository root.

```bash
npm install --save-dev @tauri-apps/cli
npx tauri init --app-name Flowboard --window-title Flowboard --dev-path . --dist-dir .
npx tauri dev
```

Suggested `tauri.conf.json` settings:

```json
{
  "build": { "beforeDevCommand": "", "beforeBuildCommand": "", "devPath": ".", "distDir": "." },
  "tauri": {
    "windows": [{ "title": "Flowboard", "width": 1280, "height": 800, "resizable": true }],
    "security": { "csp": null }
  }
}
```

## Native extras
- Global hotkey for quick-add: use `@tauri-apps/api/globalShortcut` and call the server API or open a deep link.
- System tray: keep the app resident and show due-date badge count.
- Haptics/share/push on mobile: see `docs/MOBILE.md` for the Capacitor equivalents.

Until a wrapper is built, the PWA install path remains the simplest desktop-like experience.
