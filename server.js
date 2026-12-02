/* Optional Flowboard collaboration server.
   No dependencies: `node server.js` then open http://localhost:3000.
   The app also works by opening index.html directly, with no server. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const webpush = require('web-push');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const twilio = require('twilio');

const vapid = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  : webpush.generateVAPIDKeys();
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@localhost', vapid.publicKey, vapid.privateKey);
const pushSubscriptions = new Map();

const metrics = { requests: 0, errors: 0, starts: {} };
const featureFlags = Object.fromEntries(
  (process.env.FEATURE_FLAGS || '').split(',').filter(Boolean).map((f) => {
    const [name, value] = f.split('=');
    return [name.trim(), value !== 'false'];
  })
);

const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(ROOT, 'server-data.json');
const USERS_FILE = path.join(ROOT, 'server-users.json');
const AUDIT_FILE = path.join(ROOT, 'server-audit.log');
const EVENT_FILE = path.join(ROOT, 'server-events.log');
const BLOB_DIR = path.join(ROOT, 'server-blobs');
const BACKUP_DIR = path.join(ROOT, 'backups');
try { fs.mkdirSync(BACKUP_DIR, { recursive: true }); } catch (err) { /* ignore */ }
try { fs.mkdirSync(BLOB_DIR, { recursive: true }); } catch (err) { /* ignore */ }

function audit(user, action, detail = '') {
  try {
    fs.appendFileSync(AUDIT_FILE, `${JSON.stringify({ ts: Date.now(), user: user?.name || 'anon', action, detail })}\n`);
  } catch (err) {
    /* ignore audit failures */
  }
}

const ENC_KEY = process.env.DATA_ENCRYPTION_KEY ? Buffer.from(process.env.DATA_ENCRYPTION_KEY, 'hex') : null;

function readEncrypted(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed.enc) return parsed;
  if (!ENC_KEY) throw new Error('Encrypted state needs DATA_ENCRYPTION_KEY');
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(parsed.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(parsed.tag, 'hex'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(parsed.data, 'hex')), decipher.final()]).toString());
}

function writeEncrypted(file, value) {
  if (!ENC_KEY) return fs.writeFileSync(file, JSON.stringify(value, null, 2));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  fs.writeFileSync(file, JSON.stringify({ enc: true, iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), data: encrypted.toString('hex') }));
}

let state = null;
try {
  state = readEncrypted(DATA_FILE);
} catch (err) {
  state = null;
}

/* token -> { id, name, role, expires? } */
let persistedUsers = {};
try {
  persistedUsers = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
} catch (err) {
  persistedUsers = {};
}
const users = new Map(Object.entries(persistedUsers));
const loginAttempts = new Map();

function saveUsers() {
  fs.writeFileSync(USERS_FILE, JSON.stringify(Object.fromEntries(users), null, 2));
}

const verifications = new Map(); // key -> { code, ts, email, phone, userId, attempts }
const magicLinks = new Map(); // token -> { email, ts }

function userBy(field, value) {
  return [...users.values()].find((u) => String(u[field] || '').toLowerCase() === String(value || '').toLowerCase());
}

function publicUser(user) {
  const { passwordHash, twoFactorPending, twoFactor, ...safe } = user;
  if (twoFactor?.enabled) safe.twoFactor = { enabled: true, recoveryLeft: (twoFactor.recoveryCodes || []).length };
  return safe;
}

const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of String(str || '').toUpperCase().replace(/=+$/, '')) {
    const index = B32_ALPHABET.indexOf(char);
    if (index < 0) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function totpCode(secret, at = Date.now()) {
  const counter = Math.floor(at / 30000);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const offset = digest[digest.length - 1] & 15;
  const number = ((digest[offset] & 127) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(number % 1000000).padStart(6, '0');
}

function verifyTotp(secret, code) {
  if (!secret || !/^\d{6}$/.test(String(code || ''))) return false;
  const now = Date.now();
  return [-1, 0, 1].some((step) => {
    const expected = totpCode(secret, now + step * 30000);
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(code)));
  });
}

function calendarICS(boards, boardId = null) {
  const escapeICS = (value) => String(value || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const day = (ts) => new Date(ts).toISOString().slice(0, 10).replace(/-/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Flowboard//Kanban//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  (boards || [])
    .filter((board) => !boardId || board.id === boardId)
    .forEach((board) => {
      (board.lists || []).forEach((list) => {
        (list.cards || []).forEach((card) => {
          if (card.archived || !card.due) return;
          const end = new Date(card.due).getTime() + 86400000;
          lines.push(
            'BEGIN:VEVENT',
            `UID:${card.id}@flowboard`,
            `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
            `DTSTART;VALUE=DATE:${day(card.due)}`,
            `DTEND;VALUE=DATE:${day(end)}`,
            `SUMMARY:${escapeICS(card.title)}`,
            `DESCRIPTION:${escapeICS([board.title, list.title, card.desc].filter(Boolean).join(' · '))}`,
            'END:VEVENT'
          );
        });
      });
    });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function verifySecondFactor(user, code) {
  const twoFactor = user?.twoFactor;
  if (!twoFactor?.enabled) return true;
  const value = String(code || '').trim();
  if (verifyTotp(twoFactor.secret, value)) return true;
  const index = (twoFactor.recoveryCodes || []).indexOf(value.toUpperCase());
  if (index >= 0) {
    twoFactor.recoveryCodes.splice(index, 1);
    saveUsers();
    audit(user, '2fa-recovery-code');
    return true;
  }
  return false;
}

function issueToken(user) {
  const token = crypto.randomBytes(16).toString('hex');
  users.set(token, user);
  saveUsers();
  return { token, user: publicUser(user) };
}

async function sendEmail(to, subject, text) {
  if (!process.env.SMTP_HOST) return false;
  try {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    });
    await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER || 'flowboard@localhost', to, subject, text });
    return true;
  } catch (err) {
    return false;
  }
}

async function sendSms(to, body) {
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_FROM) return false;
  try {
    const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
    await client.messages.create({ to, from: process.env.TWILIO_FROM, body });
    return true;
  } catch (err) {
    return false;
  }
}

async function sendWhatsApp(to, body) {
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_WHATSAPP_FROM) return false;
  try {
    const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
    const target = String(to).startsWith('whatsapp:') ? to : `whatsapp:${to}`;
    await client.messages.create({ to: target, from: process.env.TWILIO_WHATSAPP_FROM, body });
    return true;
  } catch (err) {
    return false;
  }
}

const ONBOARDING = [
  { after: 0, subject: 'Welcome to Flowboard', body: 'Create your first board and add a few cards.' },
  { after: 24 * 60 * 60 * 1000, subject: 'Invite a teammate', body: 'Flowboard is better together — invite someone from Settings.' },
  { after: 3 * 24 * 60 * 60 * 1000, subject: 'Try the board copilot', body: 'Open the command palette and ask “What is at risk?”' },
];

async function sendOnboarding(user) {
  if (!user.email || !user.joinedAt) return;
  for (let i = user.onboardingStep || 0; i < ONBOARDING.length; i++) {
    const step = ONBOARDING[i];
    if (Date.now() - user.joinedAt < step.after) break;
    await sendEmail(user.email, step.subject, step.body);
    user.onboardingStep = i + 1;
    saveUsers();
  }
}

function createBackup() {
  if (!state) return null;
  const name = `flowboard-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const file = path.join(BACKUP_DIR, name);
  writeEncrypted(file, { createdAt: Date.now(), state, users: Object.fromEntries(users) });
  const files = fs.readdirSync(BACKUP_DIR).sort();
  while (files.length > 10) {
    try { fs.unlinkSync(path.join(BACKUP_DIR, files.shift())); } catch (err) { /* ignore */ }
  }
  return name;
}

setInterval(() => { try { createBackup(); } catch (err) { /* ignore */ } }, 6 * 60 * 60 * 1000).unref();

function recordEvent(type, payload) {
  try {
    fs.appendFileSync(EVENT_FILE, `${JSON.stringify({ ts: Date.now(), type, payload })}\n`);
  } catch (err) { /* ignore */ }
}
/* token -> ServerResponse[] */
const listeners = new Map();

const webhookDeliveries = [];

async function emitWebhooks(event, payload) {
  const hooks = state?.webhooks || [];
  const matching = hooks.filter((h) => (h.events || []).includes(event));
  await Promise.all(matching.map(async (h) => {
    let ok = false;
    try {
      const res = await fetch(h.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `Flowboard: ${event}`, event, payload }),
      });
      ok = res.ok;
    } catch (err) { ok = false; }
    webhookDeliveries.unshift({ ts: Date.now(), url: h.url, event, ok });
    if (webhookDeliveries.length > 200) webhookDeliveries.pop();
  }));
}
/* token -> { name, role, boardId, cardId, x, y, ts } */
const cursors = new Map();
/* token -> { focus: Map, typing: Map } */
const focusState = { focus: new Map(), typing: new Map() };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function saveData() {
  writeEncrypted(DATA_FILE, state);
}

function broadcast(event, payload, except) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [token, responses] of listeners) {
    if (token === except) continue;
    responses.forEach((res) => res.write(data));
  }
}

function presence() {
  return [...listeners.entries()]
    .filter(([, list]) => list.length)
    .map(([token]) => users.get(token))
    .filter(Boolean)
    .map(({ id, name, role }) => ({ id, name, role }));
}

function broadcastPresence() {
  broadcast('presence', presence());
}

function send(res, code, body, type = 'application/json') {
  if (code >= 400) metrics.errors++;
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(Buffer.isBuffer(body) ? body : typeof body === 'string' ? body : JSON.stringify(body));
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try {
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    return {};
  }
}

function auth(req) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = url.searchParams.get('token') || (req.headers.authorization || '').replace(/^Bearer /, '');
  let user = users.get(token);
  if (user?.expires && user.expires < Date.now()) {
    users.delete(token);
    saveUsers();
    user = null;
  }
  return { token, user };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  metrics.requests++;
  metrics.starts[url.pathname] = (metrics.starts[url.pathname] || 0) + 1;
  if (req.method === 'OPTIONS') return send(res, 204, '');

  if (url.pathname === '/metrics' && req.method === 'GET') {
    return send(res, 200, [
      '# HELP flowboard_requests_total Total API requests',
      `# TYPE flowboard_requests_total counter`,
      `flowboard_requests_total ${metrics.requests}`,
      `flowboard_errors_total ${metrics.errors}`,
      ...Object.entries(metrics.starts).map(([path, n]) => `flowboard_path_requests{path="${path}"} ${n}`),
    ].join('\n'), 'text/plain');
  }

  if (url.pathname === '/api/flags' && req.method === 'GET') {
    return send(res, 200, { flags: featureFlags });
  }

  const allowlist = (process.env.IP_ALLOWLIST || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (url.pathname.startsWith('/api/') && allowlist.length) {
    const ip = req.socket.remoteAddress || '';
    if (!allowlist.some((entry) => ip === entry || ip.endsWith(entry))) {
      return send(res, 403, { error: 'IP not allowed' });
    }
  }

  if (url.pathname === '/api/auth/register' && req.method === 'POST') {
    const body = await readBody(req);
    const { name, email, password } = body;
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail) || String(password || '').length < 8) {
      return send(res, 400, { error: 'Valid email and an 8+ character password are required' });
    }
    if (userBy('email', cleanEmail)) return send(res, 409, { error: 'Email already registered' });
    const user = {
      id: `u_${crypto.randomBytes(5).toString('hex')}`,
      name: String(name || cleanEmail.split('@')[0]).slice(0, 40),
      email: cleanEmail,
      passwordHash: bcrypt.hashSync(String(password), 10),
      verified: false,
      joinedAt: Date.now(),
      onboardingStep: 0,
      role: users.size === 0 ? 'owner' : 'member',
      whatsapp: String(body.whatsapp || ''),
    };
    users.set(`pending_${user.id}`, user);
    if (body.referralCode) {
      const referrer = [...users.values()].find((u) => u.referralCode === body.referralCode.toUpperCase());
      if (referrer) {
        referrer.referrals = (referrer.referrals || 0) + 1;
        audit(referrer, 'referral', cleanEmail);
      }
    }
    saveUsers();
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    verifications.set(cleanEmail, { code, ts: Date.now(), email: cleanEmail, attempts: 0 });
    const sent = await sendEmail(cleanEmail, 'Verify your Flowboard account', `Your verification code is ${code}`);
    audit(user, 'register', cleanEmail);
    return send(res, 201, { ok: true, email: cleanEmail, verificationSent: sent, devCode: sent ? undefined : code });
  }

  if (url.pathname === '/api/auth/verify-email' && req.method === 'POST') {
    const { email, code } = await readBody(req);
    const pending = verifications.get(String(email || '').toLowerCase());
    if (!pending || Date.now() - pending.ts > 15 * 60 * 1000) return send(res, 400, { error: 'Code expired' });
    if (pending.code !== String(code || '').toUpperCase()) {
      pending.attempts++;
      if (pending.attempts >= 5) verifications.delete(String(email).toLowerCase());
      return send(res, 401, { error: 'Invalid code' });
    }
    const user = userBy('email', pending.email);
    if (!user) return send(res, 404, { error: 'Account not found' });
    user.verified = true;
    verifications.delete(pending.email);
    saveUsers();
    const result = issueToken(user);
    sendOnboarding(user);
    return send(res, 200, { token: result.token, user: result.user, state });
  }

  if (url.pathname === '/api/auth/login-email' && req.method === 'POST') {
    const body = await readBody(req);
    const user = userBy('email', body.email);
    if (!user?.passwordHash || !bcrypt.compareSync(String(body.password || ''), user.passwordHash)) {
      return send(res, 401, { error: 'Invalid email or password' });
    }
    if (!user.verified) return send(res, 403, { error: 'Verify your email first' });
    if (!verifySecondFactor(user, body.code)) {
      return send(res, 401, { error: 'Invalid two-factor code', twoFactorRequired: true });
    }
    const result = issueToken(user);
    audit(user, 'login-email', user.email);
    sendOnboarding(user);
    return send(res, 200, { token: result.token, user: result.user, state });
  }

  if (url.pathname === '/api/2fa/setup' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const secret = base32Encode(crypto.randomBytes(20));
    user.twoFactorPending = secret;
    saveUsers();
    const label = encodeURIComponent(`Flowboard:${user.email || user.phone || user.name}`);
    return send(res, 200, { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=Flowboard` });
  }

  if (url.pathname === '/api/2fa/enable' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const { code } = await readBody(req);
    const secret = user.twoFactorPending;
    if (!secret || !verifyTotp(secret, code)) return send(res, 400, { error: 'Invalid or expired setup code' });
    const recoveryCodes = Array.from({ length: 8 }, () => crypto.randomBytes(4).toString('hex').toUpperCase());
    user.twoFactor = { enabled: true, secret, recoveryCodes };
    delete user.twoFactorPending;
    saveUsers();
    audit(user, '2fa-enable');
    return send(res, 200, { user: publicUser(user), recoveryCodes });
  }

  if (url.pathname === '/api/2fa/disable' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const { code } = await readBody(req);
    if (!verifySecondFactor(user, code)) return send(res, 401, { error: 'Invalid two-factor code' });
    delete user.twoFactor;
    delete user.twoFactorPending;
    saveUsers();
    audit(user, '2fa-disable');
    return send(res, 200, { user: publicUser(user) });
  }

  if (url.pathname === '/api/auth/magic-link' && req.method === 'POST') {
    const { email } = await readBody(req);
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return send(res, 400, { error: 'Valid email required' });
    const token = crypto.randomBytes(20).toString('hex');
    magicLinks.set(token, { email: cleanEmail, ts: Date.now() });
    const link = `${url.origin}/api/auth/magic-link/${token}`;
    const sent = await sendEmail(cleanEmail, 'Sign in to Flowboard', `Open this link to sign in: ${link}`);
    return send(res, 200, { ok: true, sent, devLink: sent ? undefined : link });
  }

  const magicMatch = url.pathname.match(/^\/api\/auth\/magic-link\/([a-f0-9]+)$/);
  if (magicMatch && req.method === 'GET') {
    const entry = magicLinks.get(magicMatch[1]);
    if (!entry || Date.now() - entry.ts > 15 * 60 * 1000) return send(res, 400, { error: 'Link expired' });
    let user = userBy('email', entry.email);
    if (!user) {
      user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: entry.email.split('@')[0], email: entry.email, verified: true, role: users.size === 0 ? 'owner' : 'member' };
    }
    magicLinks.delete(magicMatch[1]);
    if (!verifySecondFactor(user, url.searchParams.get('code'))) {
      return send(res, 401, { error: 'Invalid two-factor code', twoFactorRequired: true });
    }
    const result = issueToken(user);
    return send(res, 200, { token: result.token, user: result.user, state });
  }

  if (url.pathname === '/api/auth/phone/request' && req.method === 'POST') {
    const { phone } = await readBody(req);
    const clean = String(phone || '').replace(/[^\d+]/g, '');
    if (!/^\+?\d{8,15}$/.test(clean)) return send(res, 400, { error: 'Valid phone number required (E.164)' });
    const code = String(Math.floor(100000 + Math.random() * 900000));
    verifications.set(clean, { code, ts: Date.now(), phone: clean, attempts: 0 });
    const sent = await sendSms(clean, `Flowboard verification code: ${code}`);
    return send(res, 200, { ok: true, sent, devCode: sent ? undefined : code });
  }

  if (url.pathname === '/api/auth/phone/verify' && req.method === 'POST') {
    const { phone, code, name, twoFactorCode } = await readBody(req);
    const clean = String(phone || '').replace(/[^\d+]/g, '');
    const pending = verifications.get(clean);
    if (!pending || Date.now() - pending.ts > 10 * 60 * 1000) return send(res, 400, { error: 'Code expired' });
    if (pending.code !== String(code || '')) {
      pending.attempts++;
      if (pending.attempts >= 5) verifications.delete(clean);
      return send(res, 401, { error: 'Invalid code' });
    }
    let user = userBy('phone', clean);
    if (!user) {
      user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: String(name || clean).slice(0, 40), phone: clean, verified: true, role: users.size === 0 ? 'owner' : 'member' };
    }
    verifications.delete(clean);
    if (!verifySecondFactor(user, twoFactorCode)) {
      return send(res, 401, { error: 'Invalid two-factor code', twoFactorRequired: true });
    }
    const result = issueToken(user);
    audit(user, 'login-phone', clean);
    return send(res, 200, { token: result.token, user: result.user, state });
  }

  if (url.pathname === '/api/me/contact' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    if (body.email) user.email = String(body.email).trim().toLowerCase();
    if (body.phone) user.phone = String(body.phone).replace(/[^\d+]/g, '');
    if (body.whatsapp !== undefined) user.whatsapp = String(body.whatsapp).replace(/[^\d+]/g, '');
    saveUsers();
    return send(res, 200, { user: publicUser(user) });
  }

  if (url.pathname === '/api/notify/whatsapp' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    const target = body.phone || user.whatsapp || user.phone;
    if (!target) return send(res, 400, { error: 'No WhatsApp number on file' });
    const sent = await sendWhatsApp(target, String(body.body || '').slice(0, 1000));
    return send(res, 200, { sent });
  }

  if (url.pathname === '/api/login' && req.method === 'POST') {
    const ip = req.socket.remoteAddress || 'unknown';
    const recent = (loginAttempts.get(ip) || []).filter((t) => Date.now() - t < 60000);
    if (recent.length >= 10) return send(res, 429, { error: 'Too many attempts' });
    recent.push(Date.now());
    loginAttempts.set(ip, recent);
    const { name } = await readBody(req);
    const clean = String(name || 'Guest').trim().slice(0, 40) || 'Guest';
    const token = crypto.randomBytes(16).toString('hex');
    const user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: clean, role: users.size === 0 ? 'owner' : 'member' };
    users.set(token, user);
    saveUsers();
    audit(user, 'login', clean);
    return send(res, 200, { token, user: publicUser(user), state });
  }

  if (url.pathname === '/api/graphql' && req.method === 'POST') {
    const body = await readBody(req);
    const query = String(body.query || '');
    const fields = (line) => (line.match(/\{([^}]*)\}/)?.[1] || '').split(/\s+/).filter(Boolean);
    if (/boards/.test(query)) {
      const boardFields = fields(query.slice(query.indexOf('boards')));
      const boards = (state?.boards || []).map((b) => {
        const out = {};
        boardFields.forEach((f) => {
          if (f === 'id' || f === 'title' || f === 'bg') out[f] = b[f];
          if (f === 'cards') out.cards = b.lists.flatMap((l) => l.cards).map((c) => ({ id: c.id, title: c.title, points: c.points || 0 }));
          if (f === 'lists') out.lists = b.lists.map((l) => ({ id: l.id, title: l.title, count: l.cards.length }));
        });
        return out;
      });
      return send(res, 200, { data: { boards } });
    }
    return send(res, 400, { errors: [{ message: 'Unsupported query' }] });
  }

  if (url.pathname === '/api/events/log' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    let events = [];
    try {
      events = fs.readFileSync(EVENT_FILE, 'utf8').trim().split('\n').filter(Boolean).slice(-200).map((l) => JSON.parse(l));
    } catch (err) { events = []; }
    return send(res, 200, { events });
  }

  if (url.pathname === '/api/recipes' && req.method === 'GET') {
    return send(res, 200, {
      recipes: [
        { id: 'slack', name: 'Slack channel', url: 'https://hooks.slack.com/services/…', events: ['card.created', 'card.moved', 'comment.added'] },
        { id: 'teams', name: 'Teams incoming webhook', url: 'https://outlook.office.com/webhook/…', events: ['card.moved', 'comment.added'] },
        { id: 'discord', name: 'Discord webhook', url: 'https://discord.com/api/webhooks/…', events: ['card.created', 'card.moved'] },
        { id: 'audit', name: 'Audit sink', url: 'https://your-siem.example/flowboard', events: ['card.updated', 'comment.added'] },
      ],
    });
  }

  const blobMatch = url.pathname.match(/^\/api\/blobs\/([^/]+)$/);
  if (blobMatch) {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const file = path.join(BLOB_DIR, blobMatch[1].replace(/[^a-zA-Z0-9_-]/g, ''));
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      fs.writeFileSync(file, Buffer.concat(chunks));
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET') {
      try {
        const data = fs.readFileSync(file);
        return send(res, 200, data, 'application/octet-stream');
      } catch (err) {
        return send(res, 404, { error: 'Blob not found' });
      }
    }
  }

  if (url.pathname === '/api/openapi.json' && req.method === 'GET') {
    const paths = {
      '/api/login': { post: { summary: 'Login by name', responses: { 200: { description: 'Token and state' } } } },
      '/api/auth/register': { post: { summary: 'Create email account' } },
      '/api/auth/login-email': { post: { summary: 'Login with email and password' } },
      '/api/auth/magic-link': { post: { summary: 'Send magic link' } },
      '/api/auth/phone/request': { post: { summary: 'Send phone OTP' } },
      '/api/auth/phone/verify': { post: { summary: 'Verify phone OTP' } },
      '/api/state': { get: { summary: 'Get state' }, post: { summary: 'Save state' } },
      '/api/crdt': { post: { summary: 'Relay Yjs update' } },
      '/api/rtc/signal': { post: { summary: 'WebRTC signaling' } },
      '/api/blobs/{id}': { get: { summary: 'Download attachment blob' }, put: { summary: 'Upload attachment blob' } },
      '/api/webhooks': { get: { summary: 'List webhooks' }, post: { summary: 'Add or remove webhook' } },
      '/api/webhooks/deliveries': { get: { summary: 'Recent webhook deliveries' } },
      '/api/graphql': { post: { summary: 'Query boards and cards' } },
      '/api/warehouse/export': { get: { summary: 'Flat card rows for BI' } },
      '/api/marketplace': { get: { summary: 'Template marketplace' } },
      '/api/plugin-registry': { get: { summary: 'Available plugins' } },
      '/metrics': { get: { summary: 'Prometheus metrics' } },
    };
    return send(res, 200, {
      openapi: '3.0.3',
      info: { title: 'Flowboard API', version: '1.0.0', description: 'Optional collaboration server for Flowboard.' },
      servers: [{ url: url.origin }],
      paths,
    });
  }

  if (url.pathname === '/api/plugin-registry' && req.method === 'GET') {
    return send(res, 200, {
      plugins: [
        { id: 'example-plugin', name: 'Card counter', description: 'Adds a board menu item that counts cards.', url: `${url.origin}/plugins/example.js` },
      ],
    });
  }

  if (url.pathname === '/api/warehouse/export' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const rows = [];
    (state?.boards || []).forEach((b) => b.lists.forEach((l) => l.cards.forEach((c) => rows.push({
      board: b.id, workspace: b.workspaceId, list: l.id, card: c.id, title: c.title,
      points: c.points || 0, due: c.due, created: c.createdAt, updated: c.updatedAt, archived: !!c.archived,
    }))));
    return send(res, 200, { rows, count: rows.length });
  }

  if (url.pathname === '/api/reports/send' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    const dest = body.whatsapp || user.whatsapp || user.phone;
    if (!dest) return send(res, 400, { error: 'No destination configured' });
    const sent = body.channel === 'email' && user.email
      ? await sendEmail(user.email, body.subject || 'Flowboard report', body.body || '')
      : await sendWhatsApp(dest, String(body.body || '').slice(0, 1000));
    return send(res, 200, { sent });
  }

  if (url.pathname === '/api/marketplace' && req.method === 'GET') {
    const builtins = [
      { id: 'project_launch', title: 'Project launch', description: 'Backlog to done with launch checklist', bg: 'aurora', rating: 4.8, installs: 1240 },
      { id: 'content_calendar', title: 'Content calendar', description: 'Ideas through published', bg: 'candy', rating: 4.6, installs: 870 },
      { id: 'personal_routine', title: 'Personal routine', description: 'Today, this week, someday', bg: 'forest', rating: 4.9, installs: 2100 },
    ];
    const community = (state?.starters || []).map((s) => ({ ...s, rating: s.rating || 4.5, installs: s.installs || 0 }));
    return send(res, 200, { templates: [...builtins, ...community] });
  }

  if (url.pathname === '/api/plans' && req.method === 'GET') {
    return send(res, 200, {
      plans: [
        { id: 'free', name: 'Free', price: 0, seats: 3, features: ['Local boards', 'Offline sync', '3 collaborators'] },
        { id: 'pro', name: 'Pro', price: 12, seats: 20, features: ['20 collaborators', 'Public boards', 'AI copilot', 'Priority support'] },
        { id: 'team', name: 'Team', price: 29, seats: 100, features: ['Unlimited boards', 'SAML/SSO', 'Audit export', 'Custom roles'] },
      ],
    });
  }

  if (url.pathname === '/api/billing/checkout' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    if (!process.env.STRIPE_SECRET_KEY) {
      return send(res, 200, { dev: true, url: `${url.origin}/?plan=${encodeURIComponent(body.plan || 'pro')}` });
    }
    // Production checkout would create a Stripe session here.
    return send(res, 200, { url: `${url.origin}/?plan=${encodeURIComponent(body.plan || 'pro')}` });
  }

  if (url.pathname === '/api/referral' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    user.referralCode ||= crypto.randomBytes(4).toString('hex').toUpperCase();
    saveUsers();
    return send(res, 200, { code: user.referralCode, link: `${url.origin}/?ref=${user.referralCode}`, referrals: user.referrals || 0 });
  }

  if (url.pathname === '/api/board/public' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role === 'viewer') return send(res, 403, { error: 'Cannot publish boards' });
    const body = await readBody(req);
    const board = state?.boards?.find((b) => b.id === body.boardId);
    if (!board) return send(res, 404, { error: 'Board not found' });
    board.public = !!body.public;
    saveData();
    broadcast('state', state);
    return send(res, 200, { public: board.public });
  }

  if (url.pathname === '/api/public/boards' && req.method === 'GET') {
    return send(res, 200, { boards: (state?.boards || []).filter((b) => b.public).map((b) => ({ id: b.id, title: b.title, bg: b.bg, cards: b.lists.reduce((n, l) => n + l.cards.length, 0) })) });
  }

  if (url.pathname === '/api/plan' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    return send(res, 200, { plan: user.plan || 'free', seats: user.plan === 'pro' ? 20 : 3 });
  }

  if (url.pathname === '/api/billing/webhook' && req.method === 'POST') {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return send(res, 501, { error: 'Billing not configured' });
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const signature = req.headers['stripe-signature'] || '';
    const timestamp = signature.match(/t=(\d+)/)?.[1];
    const expected = signature.match(/v1=([a-f0-9]+)/i)?.[1];
    const computed = timestamp ? crypto.createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex') : '';
    if (!expected || expected !== computed) return send(res, 400, { error: 'Invalid signature' });
    const event = JSON.parse(raw);
    const session = event.data?.object || {};
    const userId = session.client_reference_id || session.metadata?.userId;
    const user = [...users.values()].find((u) => u.id === userId);
    if (!user) return send(res, 200, { received: true });
    user.plan = session.metadata?.plan || (event.type.includes('checkout') ? 'pro' : 'free');
    saveUsers();
    audit(user, 'plan-change', user.plan);
    broadcast('state', state);
    return send(res, 200, { received: true });
  }

  if (url.pathname === '/api/invite' && req.method === 'POST') {
    const { token } = auth(req);
    const actor = users.get(token);
    if (!actor) return send(res, 401, { error: 'Login required' });
    if (actor.role !== 'owner') return send(res, 403, { error: 'Only the owner can invite' });
    const seats = actor.plan === 'pro' ? 20 : 3;
    if (users.size >= seats) return send(res, 403, { error: 'Seat limit reached — upgrade your plan' });
    const { name, role } = await readBody(req);
    const chosen = role === 'viewer' ? 'viewer' : 'member';
    const newToken = crypto.randomBytes(16).toString('hex');
    const user = {
      id: `u_${crypto.randomBytes(5).toString('hex')}`,
      name: String(name || 'Guest').slice(0, 40),
      role: chosen,
      expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };
    users.set(newToken, user);
    saveUsers();
    audit(actor, 'invite', `${user.name} as ${chosen}`);
    return send(res, 200, { token: newToken, user });
  }

  if (url.pathname === '/api/state' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    return send(res, 200, { state });
  }

  if (url.pathname === '/api/state' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    if (user.role === 'viewer') return send(res, 403, { error: 'Viewers cannot edit' });
    const body = await readBody(req);
    if (!body.state || !Array.isArray(body.state.boards)) return send(res, 400, { error: 'Invalid state' });
    const previousActivity = new Set((state?.boards || []).flatMap((b) => (b.activity || []).map((a) => a.id)));
    const roles = state?.boardRoles || {};
    const restricted = body.state.boards.find((b) => roles[b.id]?.[user.id] === 'viewer');
    if (restricted) return send(res, 403, { error: `You have view-only access to ${restricted.title}` });
    state = body.state;
    state.boardRoles ||= roles;
    state.webhooks ||= [];
    const fresh = state.boards.flatMap((b) => (b.activity || []).filter((a) => !previousActivity.has(a.id)));
    fresh.forEach((a) => {
      const event = /comment/i.test(a.text) ? 'comment.added' : /added|created/i.test(a.text) ? 'card.created' : /moved/i.test(a.text) ? 'card.moved' : 'card.updated';
      recordEvent(event, { text: a.text });
      const recipient = [...users.values()].find((u) => u.id === a.target || (u.name && a.text.toLowerCase().includes(`@${u.name.toLowerCase()}`)));
      if (recipient) {
        const dest = recipient.whatsapp || recipient.phone;
        if (dest) sendWhatsApp(dest, `Flowboard: ${a.text}`);
      }
      emitWebhooks(event, { text: a.text, board: state.boards.find((b) => b.activity?.includes(a))?.title || '' });
    });
    saveData();
    audit(user, 'state-update', `${body.state.boards.length} boards`);
    broadcast('state', state, token);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/sso/saml' && req.method === 'POST') {
    if (!process.env.SAML_ASSERTION_URL) return send(res, 501, { error: 'SAML not configured' });
    return send(res, 200, { redirect: process.env.SAML_ASSERTION_URL, note: 'Complete the SAML assertion flow at your identity provider.' });
  }

  if (url.pathname.startsWith('/api/scim/Users') && (req.method === 'GET' || req.method === 'POST')) {
    if (!process.env.SCIM_TOKEN || req.headers.authorization !== `Bearer ${process.env.SCIM_TOKEN}`) {
      return send(res, 401, { error: 'SCIM token required' });
    }
    if (req.method === 'GET') {
      return send(res, 200, { Resources: [...users.values()].map((u) => ({ id: u.id, userName: u.email || u.name, name: { formatted: u.name }, active: true })), totalResults: users.size });
    }
    const body = await readBody(req);
    const token = crypto.randomBytes(16).toString('hex');
    const user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: body.name?.formatted || body.userName || 'SCIM user', email: body.userName || '', role: 'member' };
    users.set(token, user);
    saveUsers();
    audit(user, 'scim-provision', user.email);
    return send(res, 201, { id: user.id, userName: user.email, active: true });
  }

  if (url.pathname === '/api/siem' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    let audits = [];
    let events = [];
    try { audits = fs.readFileSync(AUDIT_FILE, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (err) { /* ignore */ }
    try { events = fs.readFileSync(EVENT_FILE, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (err) { /* ignore */ }
    return send(res, 200, { audits, events });
  }

  if (url.pathname === '/api/gdpr/export' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const cards = (state?.boards || []).flatMap((b) => b.lists.flatMap((l) => l.cards))
      .filter((c) => (c.members || []).includes(user.id));
    return send(res, 200, { user, boards: state?.boards || [], cards });
  }

  if (url.pathname === '/api/gdpr/delete' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    users.delete(token);
    saveUsers();
    (state?.boards || []).forEach((b) => b.lists.forEach((l) => l.cards.forEach((c) => {
      c.members = (c.members || []).filter((id) => id !== user.id);
      if (c.assignee === user.id) c.assignee = null;
      (c.comments || []).forEach((m) => { if (m.author === user.name) m.author = 'Deleted user'; });
    })));
    saveData();
    audit(user, 'gdpr-delete', user.email);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/sso/google' && req.method === 'GET') {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return send(res, 501, { error: 'GOOGLE_CLIENT_ID not configured' });
    const redirect = `${url.origin}/api/sso/google/callback`;
    const params = new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: 'code',
      scope: 'openid email profile', state: crypto.randomBytes(8).toString('hex'),
    });
    res.writeHead(302, { Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
    return res.end();
  }

  if (url.pathname === '/api/sso/google/callback' && req.method === 'GET') {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const secret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !secret) return send(res, 501, { error: 'SSO not configured' });
    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: url.searchParams.get('code'), client_id: clientId, client_secret: secret, redirect_uri: `${url.origin}/api/sso/google/callback`, grant_type: 'authorization_code' }),
      });
      const tokens = await tokenRes.json();
      const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` } });
      const profile = await profileRes.json();
      const token = crypto.randomBytes(16).toString('hex');
      const user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: profile.name || profile.email || 'SSO user', role: users.size === 0 ? 'owner' : 'member', email: profile.email };
      users.set(token, user);
      saveUsers();
      audit(user, 'sso-login', user.email);
      return send(res, 200, { token, user, state });
    } catch (err) {
      return send(res, 502, { error: 'SSO exchange failed' });
    }
  }

  if (url.pathname === '/api/sso/ldap' && req.method === 'POST') {
    const { url: ldapUrl, bindDN, bindPassword, searchBase } = process.env;
    if (!ldapUrl || !bindDN || !bindPassword || !searchBase) return send(res, 501, { error: 'LDAP not configured' });
    try {
      const { Client } = require('ldapts');
      const body = await readBody(req);
      const client = new Client({ url: ldapUrl });
      await client.bind(bindDN, bindPassword);
      const escaped = String(body.username || '').replace(/[\\*()\x00]/g, '\\$&');
      const search = await client.search(searchBase, {
        scope: 'sub',
        filter: `(uid=${escaped})`,
        attributes: ['uid', 'cn', 'mail'],
      });
      await client.unbind();
      const entry = search.searchEntries?.[0];
      if (!entry) return send(res, 401, { error: 'Invalid credentials' });
      const verify = new Client({ url: ldapUrl });
      await verify.bind(entry.dn, String(body.password || ''));
      await verify.unbind();
      const token = crypto.randomBytes(16).toString('hex');
      const user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: entry.cn?.[0] || body.username, email: entry.mail?.[0] || '', role: users.size === 0 ? 'owner' : 'member' };
      users.set(token, user);
      saveUsers();
      audit(user, 'ldap-login', user.email);
      return send(res, 200, { token, user, state });
    } catch (err) {
      return send(res, 401, { error: 'LDAP authentication failed' });
    }
  }

  if (url.pathname === '/api/push/key' && req.method === 'GET') {
    return send(res, 200, { publicKey: vapid.publicKey });
  }

  if (url.pathname === '/api/push/subscribe' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    if (!body.subscription?.endpoint) return send(res, 400, { error: 'Invalid subscription' });
    if (!pushSubscriptions.has(token)) pushSubscriptions.set(token, []);
    const list = pushSubscriptions.get(token);
    if (!list.some((s) => s.endpoint === body.subscription.endpoint)) list.push(body.subscription);
    return send(res, 200, { ok: true, count: list.length });
  }

  if (url.pathname === '/api/push/send' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    const payload = JSON.stringify({ title: body.title || 'Flowboard', body: body.body || '', tag: body.tag || 'flowboard' });
    let sent = 0;
    for (const [subToken, subs] of pushSubscriptions) {
      if (token && subToken !== token && !body.all) continue;
      await Promise.all(subs.map((s) => webpush.sendNotification(s, payload).then(() => sent++).catch(() => {})));
    }
    return send(res, 200, { sent });
  }

  if (url.pathname === '/api/retention' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    return send(res, 200, { retentionDays: state?.retentionDays || 30, legalHold: !!state?.legalHold });
  }

  if (url.pathname === '/api/retention' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    const body = await readBody(req);
    state.retentionDays = Math.max(1, Math.min(3650, Number(body.retentionDays) || 30));
    state.legalHold = !!body.legalHold;
    audit(user, 'retention', `${state.retentionDays} days, hold=${state.legalHold}`);
    saveData();
    broadcast('state', state);
    return send(res, 200, { retentionDays: state.retentionDays, legalHold: state.legalHold });
  }

  if (url.pathname === '/api/public/starters' && req.method === 'GET') {
    return send(res, 200, { starters: state?.starters || [] });
  }

  if (url.pathname === '/api/webhooks/deliveries' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    return send(res, 200, { deliveries: webhookDeliveries });
  }

  if (url.pathname === '/api/webhooks' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    return send(res, 200, { webhooks: state?.webhooks || [] });
  }

  if (url.pathname === '/api/webhooks' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    const body = await readBody(req);
    if (body.remove) {
      state.webhooks = (state.webhooks || []).filter((h) => h.id !== body.remove);
      audit(user, 'webhook-removed', body.remove);
    } else {
      if (!body.url) return send(res, 400, { error: 'URL required' });
      state.webhooks ||= [];
      state.webhooks.push({ id: uid('hook'), url: body.url, events: body.events || ['card.created', 'card.moved', 'comment.added'] });
      audit(user, 'webhook-added', body.url);
    }
    saveData();
    return send(res, 200, { webhooks: state.webhooks });
  }

  if (url.pathname === '/api/integrations/github' && req.method === 'POST') {
    const body = await readBody(req);
    const board = state?.boards?.find((b) => b.id === body.boardId);
    if (!board) return send(res, 404, { error: 'Board not found' });
    const target = board.lists.flatMap((l) => l.cards).find((c) => c.id === (body.cardId || body.card?.id || body.issue?.id));
    if (!target) return send(res, 404, { error: 'Card not found' });
    if (/closed|merged/i.test(body.action || '')) {
      const done = board.lists.find((l) => /done|complete/i.test(l.title));
      if (done && !done.cards.includes(target)) {
        board.lists.forEach((l) => (l.cards = l.cards.filter((c) => c.id !== target.id)));
        done.cards.push(target);
        board.activity.unshift({ id: uid('a'), ts: Date.now(), icon: 'git', text: `GitHub moved “${target.title}” to ${done.title}` });
        saveData();
        broadcast('state', state);
        emitWebhooks('card.moved', { text: `GitHub moved ${target.title}`, board: board.title });
      }
    }
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/integrations/email' && req.method === 'POST') {
    const body = await readBody(req);
    const board = state?.boards?.find((b) => b.id === body.boardId);
    if (!board) return send(res, 404, { error: 'Board not found' });
    const list = board.lists.find((l) => l.id === body.listId) || board.lists[0];
    if (!list) return send(res, 400, { error: 'No list' });
    const now = Date.now();
    list.cards.push({
      id: uid('c'), title: String(body.subject || 'Email card').slice(0, 200), desc: String(body.body || ''),
      labels: [], due: null, dueDone: false, members: [], checklist: [], comments: [], attachments: [],
      activity: [], fieldValues: {}, time: { estimate: 0, entries: [] }, links: [], votes: [], reactions: {},
      approvals: [], parentId: null, sprintId: null, snoozedUntil: null, cover: null, createdAt: now, updatedAt: now,
    });
    board.activity.unshift({ id: uid('a'), ts: now, icon: 'message', text: `Email created “${body.subject || 'Email card'}”` });
    saveData();
    broadcast('state', state);
    emitWebhooks('card.created', { text: `Email created ${body.subject}`, board: board.title });
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/backups' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    return send(res, 200, { backups: fs.readdirSync(BACKUP_DIR).sort().reverse() });
  }

  if (url.pathname === '/api/backups/create' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    return send(res, 200, { name: createBackup() });
  }

  if (url.pathname === '/api/dr/drill' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    const backups = fs.readdirSync(BACKUP_DIR).sort();
    let ok = false;
    let checked = null;
    while (backups.length && !ok) {
      checked = backups.pop();
      try {
        const data = readEncrypted(path.join(BACKUP_DIR, checked));
        ok = Array.isArray(data.state?.boards);
      } catch (err) { ok = false; }
    }
    audit(user, 'dr-drill', `${checked || 'none'}:${ok}`);
    return send(res, 200, { ok, backup: checked });
  }

  if (url.pathname === '/api/sessions' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    return send(res, 200, { sessions: [...users.entries()].map(([token, u]) => ({ token: token.slice(0, 8), name: u.name, email: u.email, role: u.role, expires: u.expires })) });
  }

  if (url.pathname === '/api/sessions/revoke' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    const body = await readBody(req);
    const key = [...users.keys()].find((k) => k.startsWith(body.token));
    if (key) users.delete(key);
    saveUsers();
    audit(user, 'session-revoked', body.token);
    return send(res, 200, { ok: !!key });
  }

  if (url.pathname === '/api/compliance/export' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    return send(res, 200, {
      exportedAt: Date.now(),
      users: [...users.values()].map((u) => publicUser(u)),
      state,
      audit: fs.existsSync(AUDIT_FILE) ? fs.readFileSync(AUDIT_FILE, 'utf8').split('\n').filter(Boolean) : [],
      events: fs.existsSync(EVENT_FILE) ? fs.readFileSync(EVENT_FILE, 'utf8').split('\n').filter(Boolean) : [],
    });
  }

  if (url.pathname === '/api/audit' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    let lines = [];
    try {
      lines = fs.readFileSync(AUDIT_FILE, 'utf8').trim().split('\n').filter(Boolean).slice(-100).map((l) => JSON.parse(l));
    } catch (err) {
      lines = [];
    }
    return send(res, 200, { entries: lines });
  }

  if (url.pathname === '/api/backup' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    return send(res, 200, { state, users: Object.fromEntries(users) });
  }

  if (url.pathname === '/api/restore' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    const body = await readBody(req);
    if (!body.state || !Array.isArray(body.state.boards)) return send(res, 400, { error: 'Invalid backup' });
    state = body.state;
    if (body.users && typeof body.users === 'object') {
      users.clear();
      Object.entries(body.users).forEach(([token, u]) => users.set(token, u));
      saveUsers();
    }
    saveData();
    broadcast('state', state);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/permissions' && req.method === 'POST') {
    const { user } = auth(req);
    if (!user || user.role !== 'owner') return send(res, 403, { error: 'Owner only' });
    const body = await readBody(req);
    state.boardRoles ||= {};
    state.boardRoles[body.boardId] ||= {};
    state.boardRoles[body.boardId][body.userId] = body.role === 'viewer' ? 'viewer' : 'member';
    audit(user, 'permissions', `${body.boardId} / ${body.userId} → ${body.role}`);
    saveData();
    broadcast('state', state);
    return send(res, 200, { ok: true });
  }

  const publicMatch = url.pathname.match(/^\/api\/public\/boards\/([^/]+)$/);
  if (publicMatch && req.method === 'GET') {
    const board = state?.boards?.find((b) => b.id === publicMatch[1]);
    if (!board) return send(res, 404, { error: 'Board not found' });
    return send(res, 200, { board });
  }

  if ((url.pathname === '/api/focus' || url.pathname === '/api/typing') && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    const key = url.pathname === '/api/focus' ? 'focus' : 'typing';
    if (!focusState[key]) focusState[key] = new Map();
    focusState[key].set(token, {
      name: user.name,
      boardId: body.boardId || '',
      cardId: body.cardId || '',
      ts: Date.now(),
    });
    if (key === 'typing') {
      setTimeout(() => {
        focusState.typing.delete(token);
        broadcast('focus', { focus: focusState.focus || {}, typing: focusState.typing }, token);
      }, 4000);
    }
    broadcast('focus', { focus: focusState.focus || {}, typing: focusState.typing }, token);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/rtc/signal' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    broadcast('rtc', { from: token, name: user.name, boardId: body.boardId, type: body.type, target: body.target || null, payload: body.payload }, token);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/crdt' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    broadcast('crdt', { cardId: body.cardId, boardId: body.boardId, update: body.update }, token);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/cursor' && req.method === 'POST') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const body = await readBody(req);
    cursors.set(token, {
      name: user.name,
      role: user.role,
      boardId: body.boardId || '',
      cardId: body.cardId || '',
      x: Number(body.x) || 0,
      y: Number(body.y) || 0,
      ts: Date.now(),
    });
    broadcast('cursor', [...cursors.entries()].map(([t, c]) => ({ token: t, ...c })), token);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/events' && req.method === 'GET') {
    const { token, user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
    res.write(`event: presence\ndata: ${JSON.stringify(presence())}\n\n`);
    res.write(`event: cursor\ndata: ${JSON.stringify([...cursors.entries()].map(([t, c]) => ({ token: t, ...c })))}\n\n`);
    res.write(`event: focus\ndata: ${JSON.stringify({ focus: Object.fromEntries(focusState.focus), typing: Object.fromEntries(focusState.typing) })}\n\n`);
    if (!listeners.has(token)) listeners.set(token, []);
    listeners.get(token).push(res);
    broadcastPresence();
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    res.on('close', () => {
      clearInterval(ping);
      listeners.set(token, (listeners.get(token) || []).filter((r) => r !== res));
      if (!listeners.get(token)?.length) cursors.delete(token);
      broadcastPresence();
      broadcast('cursor', [...cursors.entries()].map(([t, c]) => ({ token: t, ...c })));
    });
    return;
  }

  if (url.pathname === '/api/calendar.ics' && req.method === 'GET') {
    const { user } = auth(req);
    if (!user) return send(res, 401, { error: 'Login required' });
    const ics = calendarICS(state?.boards || [], url.searchParams.get('boardId'));
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="flowboard.ics"',
      'Cache-Control': 'public, max-age=300',
    });
    return res.end(ics);
  }

  if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });

  // Static files
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = path.resolve(ROOT, `.${rel}`);
  if (!file.startsWith(ROOT)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream');
  });
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Flowboard running at http://localhost:${PORT}`);
  });
}

module.exports = { base32Encode, base32Decode, totpCode, verifyTotp, calendarICS, publicUser };
