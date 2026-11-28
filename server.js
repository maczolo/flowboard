/* Optional Flowboard collaboration server.
   No dependencies: `node server.js` then open http://localhost:3000.
   The app also works by opening index.html directly, with no server. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(ROOT, 'server-data.json');
const USERS_FILE = path.join(ROOT, 'server-users.json');
const AUDIT_FILE = path.join(ROOT, 'server-audit.log');

function audit(user, action, detail = '') {
  try {
    fs.appendFileSync(AUDIT_FILE, `${JSON.stringify({ ts: Date.now(), user: user?.name || 'anon', action, detail })}\n`);
  } catch (err) {
    /* ignore audit failures */
  }
}

let state = null;
try {
  state = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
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
/* token -> ServerResponse[] */
const listeners = new Map();

async function emitWebhooks(event, payload) {
  const hooks = state?.webhooks || [];
  const matching = hooks.filter((h) => (h.events || []).includes(event));
  await Promise.all(matching.map((h) => fetch(h.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `Flowboard: ${event}`, event, payload }),
  }).catch(() => {})));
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
  fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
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
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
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
    return send(res, 200, { token, user, state });
  }

  if (url.pathname === '/api/invite' && req.method === 'POST') {
    const { token } = auth(req);
    const actor = users.get(token);
    if (!actor) return send(res, 401, { error: 'Login required' });
    if (actor.role !== 'owner') return send(res, 403, { error: 'Only the owner can invite' });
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
      emitWebhooks(event, { text: a.text, board: state.boards.find((b) => b.activity?.includes(a))?.title || '' });
    });
    saveData();
    audit(user, 'state-update', `${body.state.boards.length} boards`);
    broadcast('state', state, token);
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

server.listen(PORT, () => {
  console.log(`Flowboard running at http://localhost:${PORT}`);
});
