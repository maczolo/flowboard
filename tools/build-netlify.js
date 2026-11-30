/* Build the static site that Netlify (or any static host) publishes.
   The source tree stays zero-build: index.html still works from disk. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');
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
  'src/85-features.js',
  'src/90-events.js',
  'src/95-supabase.js',
];

fs.rmSync(out, { recursive: true, force: true });
for (const file of files) {
  const target = path.join(out, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, file), target);
}

// Hash-based deep links (#view=…) are handled client-side; this fallback keeps
// unknown paths from showing Netlify's 404 page.
fs.writeFileSync(path.join(out, '_redirects'), '/*    /index.html   200\n');

// Same headers as netlify.toml, for hosts that read Netlify-style _headers.
fs.writeFileSync(
  path.join(out, '_headers'),
  [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  X-Frame-Options: DENY',
    '',
    '/sw.js',
    '  Cache-Control: no-cache',
    '',
    '/index.html',
    '  Cache-Control: no-cache',
    '',
  ].join('\n')
);

// Optional Supabase auto-connect config. Keys are public (anon) by design; RLS
// still governs access. Set SUPABASE_URL and SUPABASE_KEY at build time.
const supabaseUrl = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const supabaseKey = String(process.env.SUPABASE_KEY || '').trim();
fs.writeFileSync(
  path.join(out, 'supabase-config.js'),
  supabaseUrl && supabaseKey
    ? `window.FLOWBOARD_SUPABASE = ${JSON.stringify({ url: supabaseUrl, key: supabaseKey })};\n`
    : 'window.FLOWBOARD_SUPABASE = null;\n'
);

console.log(`Built static site in dist/ (${files.length + 1} files)`);
