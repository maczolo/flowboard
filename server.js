/* Optional Flowboard collaboration server.
   No dependencies: `node server.js` then open http://localhost:3000.
   The app also works by opening index.html directly, with no server. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(ROOT, 'server-data.json');

let state = null;
try {
  state = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch (err) {
  state = null;
}

/* token -> { id, name, role } */
const users = new Map();
/* token -> ServerResponse[] */
const listeners = new Map();
/* token -> { name, role, boardId, cardId, x, y, ts } */
const cursors = new Map();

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
  return { token, user: users.get(token) };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/login' && req.method === 'POST') {
    const { name } = await readBody(req);
    const clean = String(name || 'Guest').trim().slice(0, 40) || 'Guest';
    const token = crypto.randomBytes(16).toString('hex');
    const user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: clean, role: users.size === 0 ? 'owner' : 'member' };
    users.set(token, user);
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
    const user = { id: `u_${crypto.randomBytes(5).toString('hex')}`, name: String(name || 'Guest').slice(0, 40), role: chosen };
    users.set(newToken, user);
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
    state = body.state;
    saveData();
    broadcast('state', state, token);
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
