/* Build the curated web bundle used by Capacitor/Tauri native shells.
   The source tree needs no build step; this only copies the files that belong
   inside a native app package (no server.js, tests, or node_modules). */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'www');
const files = [
  'index.html',
  'styles.css',
  'icon.svg',
  'manifest.webmanifest',
  'sw.js',
  'vendor/yjs.js',
  'vendor/qrcode.js',
  'plugins/example.js',
  'src/00-core.js',
  'src/01-i18n.js',
  'src/10-render.js',
  'src/20-ui.js',
  'src/30-drag.js',
  'src/40-overlays.js',
  'src/50-card-modal.js',
  'src/60-pickers.js',
  'src/70-attachments.js',
  'src/80-actions.js',
  'src/90-events.js',
];

fs.rmSync(out, { recursive: true, force: true });
for (const file of files) {
  const target = path.join(out, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, file), target);
}
console.log(`Wrote ${files.length} files to www/`);
