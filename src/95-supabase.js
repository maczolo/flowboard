/* Flowboard — 95-supabase.js
   Optional Supabase integration using only fetch + WebSocket (no SDK, works
   over file:// too). Covers state sync, Realtime presence/cursors, Auth + MFA,
   private Storage with signed URLs, cloud templates and an audit log.
   Configure from Settings → Supabase. Loaded after 90-events.js. */
'use strict';

  const SUPABASE_CONFIG_KEY = 'flowboard.supabase';
  const SUPABASE_SESSION_KEY = 'flowboard.supabase.session';
  const SUPABASE_PENDING_KEY = 'flowboard.supabase.pending';
  const SUPABASE_TABLE = 'flowboard_state';
  const SUPABASE_TEMPLATES = 'flowboard_templates';
  const SUPABASE_AUDIT = 'flowboard_audit';
  const SUPABASE_ROW = 'default';
  const SUPABASE_BUCKET = 'flowboard-attachments';
  let supabaseConfigCache = null;
  let supabaseSessionCache = null;
  let supabasePollTimer = null;
  let supabasePushTimer = null;
  let supabasePushing = false;
  let supabaseDirty = false;
  let supabaseLastPush = 0;
  let supabaseLastRemote = 0;
  let supabaseRealtimeSocket = null;
  let supabaseRealtimeRef = 0;
  let supabaseRealtimeRetry = null;
  let supabaseHeartbeat = null;
  let supabaseClientId = uid('supa');
  let supabaseLastCursor = 0;
  let supabaseAuditQueue = [];
  let supabaseAuditTimer = null;
  const supabaseSigned = new Map();
  const supabaseUploaded = new Set();

  /* ------------------------------ configuration ------------------------------ */
  function supabaseConfig() {
    if (supabaseConfigCache) return supabaseConfigCache;
    try {
      supabaseConfigCache = JSON.parse(localStorage.getItem(SUPABASE_CONFIG_KEY) || 'null');
    } catch (err) {
      supabaseConfigCache = null;
    }
    if (!supabaseConfigCache && typeof window !== 'undefined' && window.FLOWBOARD_SUPABASE) {
      const injected = window.FLOWBOARD_SUPABASE;
      if (injected?.url && injected?.key) {
        supabaseConfigCache = {
          url: String(injected.url).trim().replace(/\/$/, ''),
          key: String(injected.key).trim(),
          mode: 'shared',
          realtime: true,
          supportsOwner: true,
        };
        try {
          localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(supabaseConfigCache));
        } catch (err) {
          /* storage optional */
        }
      }
    }
    return supabaseConfigCache;
  }

  function supabaseSession() {
    if (supabaseSessionCache) return supabaseSessionCache;
    try {
      supabaseSessionCache = JSON.parse(localStorage.getItem(SUPABASE_SESSION_KEY) || 'null');
    } catch (err) {
      supabaseSessionCache = null;
    }
    return supabaseSessionCache;
  }

  function supabaseSaveSession(data) {
    if (!data?.access_token) return null;
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || supabaseSession()?.refresh_token || '',
      user: data.user || supabaseSession()?.user || null,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    };
    supabaseSessionCache = session;
    try {
      localStorage.setItem(SUPABASE_SESSION_KEY, JSON.stringify(session));
    } catch (err) {
      /* storage optional */
    }
    return session;
  }

  function supabaseCurrentUser() {
    return supabaseSession()?.user || null;
  }

  function supabaseAuthToken() {
    return supabaseSession()?.access_token || supabaseConfig()?.key || '';
  }

  function supabaseApiUrl(path) {
    const config = supabaseConfig();
    const base = String(config?.url || '').replace(/\/$/, '');
    if (/^https?:/i.test(path)) return path;
    if (path.startsWith('/')) return `${base}${path}`;
    return `${base}/rest/v1/${path}`;
  }

  function supabaseHeaders(withJson = true) {
    const config = supabaseConfig();
    if (!config) return {};
    return {
      apikey: config.key,
      Authorization: `Bearer ${supabaseAuthToken()}`,
      ...(withJson ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  async function supabaseRefreshSession() {
    const session = supabaseSession();
    const config = supabaseConfig();
    if (!session?.refresh_token || !config) return false;
    try {
      const res = await fetch(supabaseApiUrl('/auth/v1/token?grant_type=refresh_token'), {
        method: 'POST',
        headers: { apikey: config.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });
      if (!res.ok) return false;
      supabaseSaveSession(await res.json());
      return true;
    } catch (err) {
      return false;
    }
  }

  async function supabaseFetch(path, options = {}, retry = true) {
    const config = supabaseConfig();
    if (!config) throw new Error('Supabase is not connected.');
    const headers = { ...supabaseHeaders(options.body !== undefined), ...(options.headers || {}) };
    const res = await fetch(supabaseApiUrl(path), { ...options, headers });
    if (res.status === 401 && retry && supabaseSession()?.refresh_token) {
      if (await supabaseRefreshSession()) return supabaseFetch(path, options, false);
    }
    return res;
  }

  function supabaseRowFilter() {
    const config = supabaseConfig();
    if (!config) return null;
    if (config.mode === 'user') {
      const user = supabaseCurrentUser();
      return user ? `owner=eq.${encodeURIComponent(user.id)}` : null;
    }
    return `id=eq.${SUPABASE_ROW}`;
  }

  function supabaseRowBody() {
    const config = supabaseConfig();
    if (config?.mode === 'user') {
      const user = supabaseCurrentUser();
      return { id: user?.id || 'default', owner: user?.id, data: state, updated_at: new Date().toISOString() };
    }
    return { id: SUPABASE_ROW, owner: null, data: state, updated_at: new Date().toISOString() };
  }

  function supabaseOnConflict() {
    return supabaseConfig()?.mode === 'user' ? 'owner' : 'id';
  }

  /* ------------------------------ connect / disconnect ------------------------------ */
  async function supabaseConnect(url, key) {
    const clean = String(url || '').trim().replace(/\/$/, '');
    const parsed = new URL(clean);
    const anonKey = String(key || '').trim();
    if (!['http:', 'https:'].includes(parsed.protocol) || !anonKey) {
      throw new Error('Enter a valid project URL and anon key.');
    }
    const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
    const res = await fetch(`${clean}/rest/v1/${SUPABASE_TABLE}?select=*&limit=1`, { headers });
    if (!res.ok) {
      const detail = res.status === 404 ? 'Run supabase/schema.sql first.' : 'Check the table and anon key.';
      throw new Error(`Supabase rejected the request. ${detail}`);
    }
    let mode = 'shared';
    let supportsOwner = false;
    try {
      const probe = await fetch(`${clean}/rest/v1/${SUPABASE_TABLE}?select=owner&limit=1`, { headers });
      if (probe.ok) {
        supportsOwner = true;
        mode = supabaseCurrentUser() ? 'user' : 'shared';
      }
    } catch (err) {
      /* keep shared mode */
    }
    supabaseConfigCache = { url: clean, key: anonKey, mode, realtime: true, supportsOwner };
    try {
      localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(supabaseConfigCache));
    } catch (err) {
      /* storage optional */
    }
    supabaseStart();
    if (mode === 'user' && !supabaseCurrentUser()) {
      ui.supabase = 'signed-out';
      return true;
    }
    await supabasePull(true);
    return true;
  }

  function supabaseDisconnect() {
    supabaseStop();
    supabaseConfigCache = null;
    supabaseSessionCache = null;
    ui.supabase = 'off';
    ui.supabasePresence = [];
    ui.supabaseRealtime = 'off';
    ui.remoteCursors.clear();
    try {
      localStorage.removeItem(SUPABASE_CONFIG_KEY);
      localStorage.removeItem(SUPABASE_SESSION_KEY);
      localStorage.removeItem(SUPABASE_PENDING_KEY);
    } catch (err) {
      /* ignore */
    }
    if (typeof announce === 'function') announce('Supabase disconnected');
    render();
    toast('Supabase sync disconnected');
  }

  function supabaseStop() {
    clearInterval(supabasePollTimer);
    clearTimeout(supabasePushTimer);
    clearInterval(supabaseHeartbeat);
    clearTimeout(supabaseRealtimeRetry);
    supabasePollTimer = null;
    supabasePushTimer = null;
    supabaseHeartbeat = null;
    supabaseRealtimeRetry = null;
    supabaseRealtimeStop();
  }

  /* ------------------------------ state sync ------------------------------ */
  function supabasePendingAt() {
    try {
      return Number(localStorage.getItem(SUPABASE_PENDING_KEY)) || 0;
    } catch (err) {
      return 0;
    }
  }

  function supabaseHasPending() {
    return supabasePendingAt() > 0;
  }

  function supabaseClearPending() {
    try {
      localStorage.removeItem(SUPABASE_PENDING_KEY);
    } catch (err) {
      /* storage optional */
    }
  }

  async function supabaseRegisterBackgroundSync() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration.sync) await registration.sync.register('flowboard-sync');
    } catch (err) {
      /* background sync is optional */
    }
  }

  function supabaseMarkPending() {
    try {
      localStorage.setItem(SUPABASE_PENDING_KEY, String(Date.now()));
    } catch (err) {
      /* storage optional */
    }
    ui.supabase = navigator.onLine === false ? 'offline' : 'error';
    supabaseRegisterBackgroundSync();
  }

  async function supabasePush(immediate = false) {
    const config = supabaseConfig();
    if (!config) return false;
    if (config.mode === 'user' && !supabaseCurrentUser()) return false;
    if (!navigator.onLine) {
      supabaseMarkPending();
      return false;
    }
    if (supabasePushing) {
      supabaseDirty = true;
      return false;
    }
    const run = async () => {
      if (!supabaseConfig() || supabasePushing) {
        if (supabasePushing) supabaseDirty = true;
        return false;
      }
      if (!navigator.onLine) {
        supabaseMarkPending();
        return false;
      }
      supabasePushing = true;
      supabaseDirty = false;
      const hadPending = supabaseHasPending();
      try {
        const res = await supabaseFetch(`${SUPABASE_TABLE}?on_conflict=${supabaseOnConflict()}`, {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(supabaseRowBody()),
        });
        if (res.ok) {
          supabaseLastPush = Date.now();
          supabaseLastRemote = supabaseLastPush;
          supabaseClearPending();
          if (ui.supabase !== 'connected') {
            ui.supabase = 'connected';
            if (typeof announce === 'function') announce('Synced to Supabase');
          }
          if (hadPending) toast('Offline changes synced to Supabase');
        } else {
          supabaseMarkPending();
          if (typeof announce === 'function') announce('Supabase sync failed');
        }
        return res.ok;
      } catch (err) {
        supabaseMarkPending();
        return false;
      } finally {
        supabasePushing = false;
        if (supabaseDirty) supabasePush();
      }
    };
    clearTimeout(supabasePushTimer);
    if (immediate) return run();
    supabasePushTimer = setTimeout(run, 600);
    return true;
  }

  async function supabasePull(force = false) {
    const config = supabaseConfig();
    if (!config || !navigator.onLine) return false;
    const filter = supabaseRowFilter();
    if (!filter) {
      ui.supabase = 'signed-out';
      return false;
    }
    try {
      const res = await supabaseFetch(`${SUPABASE_TABLE}?${filter}&select=data,updated_at`, {}, false);
      if (!res.ok) {
        ui.supabase = 'error';
        return false;
      }
      const rows = await res.json();
      const row = rows[0];
      if (row?.data) {
        const updated = Date.parse(row.updated_at || '') || 0;
        if (force || updated > supabaseLastRemote + 500) {
          supabaseLastRemote = updated;
          applyExternalState(row.data);
          if (typeof announce === 'function') announce('Synced from Supabase');
          if (ui.conflicts.length) {
            toast(`${ui.conflicts.length} sync conflict${ui.conflicts.length === 1 ? '' : 's'} need review`, {
              action: 'Review',
              onAction: openConflictsDialog,
              duration: 8000,
            });
          }
        }
      } else if (force) {
        await supabasePush(true);
      }
      ui.supabase = 'connected';
      return true;
    } catch (err) {
      ui.supabase = 'error';
      return false;
    }
  }

  async function supabaseSyncNow() {
    if (!supabaseConfig()) return false;
    // Offline edits must reach the server before a pull can overwrite them.
    if (supabaseHasPending()) {
      const pushed = await supabasePush(true);
      if (pushed) await supabasePull(true);
      return pushed;
    }
    const pulled = await supabasePull(true);
    await supabasePush(true);
    return pulled;
  }

  function supabaseStart() {
    supabaseStop();
    if (!supabaseConfig()) return;
    ui.supabase = 'connecting';
    supabasePollTimer = setInterval(() => {
      if (supabaseHasPending()) supabasePush(true);
      else supabasePull();
    }, 30000);
    supabaseRealtimeStart();
    if (supabaseHasPending()) supabaseSyncNow();
    else supabasePull(true);
    setTimeout(() => supabaseSyncLocalBlobs(), 800);
  }

  /* ------------------------------ Realtime ------------------------------ */
  function supabaseRealtimeLive() {
    return ui.supabaseRealtime === 'live' && supabaseRealtimeSocket?.readyState === 1;
  }

  function supabaseRealtimeSend(message) {
    if (supabaseRealtimeSocket?.readyState !== 1) return;
    try {
      supabaseRealtimeSocket.send(JSON.stringify(message));
    } catch (err) {
      /* ignore */
    }
  }

  function supabaseRealtimeStart() {
    const config = supabaseConfig();
    if (!config || config.realtime === false || typeof WebSocket === 'undefined') {
      ui.supabaseRealtime = 'polling';
      return;
    }
    supabaseRealtimeStop();
    ui.supabaseRealtime = 'connecting';
    const wsBase = config.url.replace(/^http/i, 'ws').replace(/\/$/, '');
    const socket = new WebSocket(`${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(config.key)}&vsn=1.0.0`);
    supabaseRealtimeSocket = socket;
    socket.onopen = () => {
      supabaseRealtimeSend({
        topic: 'realtime:flowboard',
        event: 'phx_join',
        ref: String(++supabaseRealtimeRef),
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: supabaseClientId },
            postgres_changes: [
              {
                event: '*',
                schema: 'public',
                table: SUPABASE_TABLE,
                filter: config.mode === 'user' ? `owner=eq.${supabaseCurrentUser()?.id || ''}` : `id=eq.${SUPABASE_ROW}`,
              },
            ],
          },
          access_token: supabaseAuthToken(),
        },
      });
      supabaseTrackPresence();
      clearInterval(supabaseHeartbeat);
      supabaseHeartbeat = setInterval(() => {
        supabaseRealtimeSend({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++supabaseRealtimeRef) });
        supabaseTrackPresence();
      }, 25000);
    };
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (err) {
        return;
      }
      supabaseRealtimeMessage(message);
    };
    socket.onerror = () => {
      ui.supabaseRealtime = 'polling';
    };
    socket.onclose = () => {
      if (ui.supabaseRealtime === 'live') ui.supabaseRealtime = 'polling';
      supabaseRealtimeSocket = null;
      if (!supabaseConfig()) return;
      clearTimeout(supabaseRealtimeRetry);
      supabaseRealtimeRetry = setTimeout(() => supabaseRealtimeStart(), 5000);
    };
  }

  function supabaseRealtimeStop() {
    clearInterval(supabaseHeartbeat);
    supabaseHeartbeat = null;
    clearTimeout(supabaseRealtimeRetry);
    supabaseRealtimeRetry = null;
    if (supabaseRealtimeSocket) {
      try {
        supabaseRealtimeSocket.onclose = null;
        supabaseRealtimeSocket.close();
      } catch (err) {
        /* ignore */
      }
      supabaseRealtimeSocket = null;
    }
  }

  function supabaseRealtimeMessage(message) {
    if (message.event === 'phx_reply' && message.payload?.status === 'ok') {
      ui.supabaseRealtime = 'live';
      supabaseTrackPresence();
      return;
    }
    if (message.event === 'phx_error' || message.event === 'phx_close') {
      ui.supabaseRealtime = 'polling';
      return;
    }
    if (message.event === 'presence_state') {
      supabaseApplyPresence(message.payload || {});
      return;
    }
    if (message.event === 'presence_diff') {
      supabaseApplyPresenceDiff(message.payload || {});
      return;
    }
    if (message.event === 'postgres_changes') {
      supabasePull(true);
      return;
    }
    const broadcast = message.event === 'broadcast' ? message.payload : message;
    const name = broadcast?.event || broadcast?.type;
    const payload = broadcast?.payload || {};
    if (name === 'cursor') {
      if (payload.clientId === supabaseClientId) return;
      ui.remoteCursors.set(`supa:${payload.clientId}`, {
        name: payload.name || 'Guest',
        x: payload.x,
        y: payload.y,
        boardId: payload.boardId,
        cardId: payload.cardId || null,
        ts: Date.now(),
      });
      if (typeof renderCursors === 'function') renderCursors();
    } else if (name === 'typing') {
      if (payload.clientId === supabaseClientId) return;
      if (typeof ui.remoteTyping === 'object') {
        ui.remoteTyping[`supa:${payload.clientId}`] = { name: payload.name || 'Guest', cardId: payload.cardId, ts: Date.now() };
        if (typeof renderCollabIndicators === 'function') renderCollabIndicators();
      }
    } else if (name === 'huddle') {
      if (payload.clientId === supabaseClientId) return;
      if (typeof handleRtcSignal === 'function') {
        handleRtcSignal({
          from: payload.clientId,
          name: payload.name,
          boardId: payload.boardId,
          type: payload.type,
          target: payload.target,
          payload: payload.payload,
        });
      }
    }
  }

  function supabaseTrackPresence() {
    if (!supabaseRealtimeLive() && supabaseRealtimeSocket?.readyState !== 1) return;
    const user = supabaseCurrentUser();
    supabaseRealtimeSend({
      topic: 'realtime:flowboard',
      event: 'presence',
      ref: String(++supabaseRealtimeRef),
      payload: {
        type: 'presence',
        event: 'track',
        payload: {
          name: user?.email?.split('@')[0] || 'Guest',
          color: '#5b5bd6',
          boardId: ui.boardId,
          onlineAt: Date.now(),
        },
      },
    });
  }

  function supabasePresenceFromState(presence) {
    const list = [];
    Object.entries(presence || {}).forEach(([key, value]) => {
      if (key === supabaseClientId) return;
      const meta = Array.isArray(value?.metas) ? value.metas[0] : value;
      if (!meta) return;
      list.push({ id: key, name: meta.name || 'Guest', color: meta.color || '#5b5bd6', boardId: meta.boardId });
    });
    return list;
  }

  function supabaseApplyPresence(presence) {
    ui.supabasePresence = supabasePresenceFromState(presence);
    supabaseRenderPresence();
  }

  function supabaseApplyPresenceDiff(diff) {
    const byId = new Map((ui.supabasePresence || []).map((person) => [person.id, person]));
    Object.entries(diff.joins || {}).forEach(([key, value]) => {
      if (key === supabaseClientId) return;
      const meta = Array.isArray(value?.metas) ? value.metas[0] : value;
      if (meta) byId.set(key, { id: key, name: meta.name || 'Guest', color: meta.color || '#5b5bd6', boardId: meta.boardId });
    });
    Object.keys(diff.leaves || {}).forEach((key) => byId.delete(key));
    ui.supabasePresence = [...byId.values()];
    supabaseRenderPresence();
  }

  function supabaseRenderPresence() {
    const host = document.getElementById('supabase-presence');
    if (!host) return;
    host.innerHTML = (ui.supabasePresence || [])
      .slice(0, 4)
      .map((person) => avatar({ name: person.name, color: person.color }, 24))
      .join('');
    host.title = (ui.supabasePresence || []).map((person) => person.name).join(', ');
  }

  function supabaseBroadcastHuddle(boardId, type, payload, target) {
    if (!supabaseRealtimeLive()) return false;
    supabaseRealtimeSend({
      topic: 'realtime:flowboard',
      event: 'broadcast',
      ref: String(++supabaseRealtimeRef),
      payload: {
        type: 'broadcast',
        event: 'huddle',
        payload: {
          clientId: supabaseClientId,
          name: supabaseCurrentUser()?.email?.split('@')[0] || 'Guest',
          boardId,
          type,
          target: target || null,
          payload,
        },
      },
    });
    return true;
  }

  function supabaseBroadcastCursor(event) {
    if (!supabaseRealtimeLive()) return;
    const now = Date.now();
    if (now - supabaseLastCursor < 120) return;
    supabaseLastCursor = now;
    const card = event.target?.closest?.('.card');
    supabaseRealtimeSend({
      topic: 'realtime:flowboard',
      event: 'broadcast',
      ref: String(++supabaseRealtimeRef),
      payload: {
        type: 'broadcast',
        event: 'cursor',
        payload: {
          clientId: supabaseClientId,
          name: supabaseCurrentUser()?.email?.split('@')[0] || 'Guest',
          x: Math.round(event.clientX),
          y: Math.round(event.clientY),
          boardId: ui.boardId,
          cardId: card?.dataset.cardId || null,
        },
      },
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('pointermove', supabaseBroadcastCursor, { passive: true });
    document.addEventListener('input', (event) => {
      if (!supabaseRealtimeLive()) return;
      if (!event.target.matches?.('[data-role="comment-input"], [data-role="card-desc"]')) return;
      supabaseRealtimeSend({
        topic: 'realtime:flowboard',
        event: 'broadcast',
        ref: String(++supabaseRealtimeRef),
        payload: {
          type: 'broadcast',
          event: 'typing',
          payload: {
            clientId: supabaseClientId,
            name: supabaseCurrentUser()?.email?.split('@')[0] || 'Guest',
            cardId: ui.modal?.cardId || null,
          },
        },
      });
    });
  }

  /* ------------------------------ Auth + MFA ------------------------------ */
  function supabasePersistConfig() {
    try {
      localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(supabaseConfigCache));
    } catch (err) {
      /* storage optional */
    }
  }

  function supabaseSetMode(mode) {
    const config = supabaseConfig();
    if (!config || !config.supportsOwner) return;
    config.mode = mode;
    supabasePersistConfig();
  }

  async function supabaseSignIn(email, password) {
    const config = supabaseConfig();
    if (!config) throw new Error('Connect Supabase first.');
    const res = await fetch(supabaseApiUrl('/auth/v1/token?grant_type=password'), {
      method: 'POST',
      headers: { apikey: config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || 'Sign-in failed.');
    supabaseSaveSession(data);
    supabaseSetMode('user');
    supabaseStart();
    render();
    if (typeof announce === 'function') announce(`Signed in as ${data.user?.email || email}`);
    return data.user;
  }

  async function supabaseSignUp(email, password) {
    const config = supabaseConfig();
    if (!config) throw new Error('Connect Supabase first.');
    const res = await fetch(supabaseApiUrl('/auth/v1/signup'), {
      method: 'POST',
      headers: { apikey: config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || 'Sign-up failed.');
    if (data.access_token) {
      supabaseSaveSession(data);
      supabaseSetMode('user');
      supabaseStart();
      render();
    }
    return data;
  }

  async function supabaseMagicLink(email) {
    const config = supabaseConfig();
    if (!config) throw new Error('Connect Supabase first.');
    const res = await fetch(supabaseApiUrl('/auth/v1/otp'), {
      method: 'POST',
      headers: { apikey: config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, create_user: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || 'Could not send the magic link.');
    return true;
  }

  async function supabaseSignOut() {
    const config = supabaseConfig();
    const session = supabaseSession();
    if (config && session) {
      fetch(supabaseApiUrl('/auth/v1/logout'), {
        method: 'POST',
        headers: { apikey: config.key, Authorization: `Bearer ${session.access_token}` },
      }).catch(() => {});
    }
    supabaseSessionCache = null;
    try {
      localStorage.removeItem(SUPABASE_SESSION_KEY);
    } catch (err) {
      /* ignore */
    }
    ui.supabasePresence = [];
    supabaseRenderPresence();
    const wasUser = config?.mode === 'user';
    supabaseSetMode('shared');
    if (wasUser) ui.supabase = 'signed-out';
    if (config) supabaseStart();
    render();
    if (typeof announce === 'function') announce('Signed out of Supabase');
    toast('Signed out of Supabase');
  }

  async function supabaseMfaFactors() {
    const res = await supabaseFetch('/auth/v1/factors');
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data)) return data;
    return data.all || data.totp || [];
  }

  async function supabaseMfaEnroll() {
    const res = await supabaseFetch('/auth/v1/factors', {
      method: 'POST',
      body: JSON.stringify({ factor_type: 'totp', friendly_name: 'Flowboard' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || 'Could not start MFA enrollment.');
    return data;
  }

  async function supabaseMfaChallenge(factorId) {
    const res = await supabaseFetch(`/auth/v1/factors/${encodeURIComponent(factorId)}/challenge`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || 'Could not start the MFA challenge.');
    return data;
  }

  async function supabaseMfaVerify(factorId, challengeId, code) {
    const res = await supabaseFetch(`/auth/v1/factors/${encodeURIComponent(factorId)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ challenge_id: challengeId, code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || 'Invalid authenticator code.');
    supabaseSaveSession(data);
    return data;
  }

  async function supabaseMfaUnenroll(factorId) {
    const res = await supabaseFetch(`/auth/v1/factors/${encodeURIComponent(factorId)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Could not remove the authenticator.');
    return true;
  }

  async function openSupabaseAuthDialog() {
    const config = supabaseConfig();
    if (!config) {
      openDialog(
        `<h2>Supabase account</h2>
         <p>Connect a Supabase project first in <strong>Settings → Supabase sync</strong>.</p>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
      );
      return;
    }
    const session = supabaseSession();
    if (!session) {
      openDialog(
        `<h2>Supabase account</h2>
         <p>Sign in to use per-user row-level security, private storage and MFA.</p>
         <div class="field"><label for="supaEmail">Email</label><input id="supaEmail" data-supa-email type="email" autocomplete="email" placeholder="you@example.com" /></div>
         <div class="field"><label for="supaPassword">Password</label><input id="supaPassword" data-supa-password type="password" autocomplete="current-password" placeholder="••••••••" /></div>
         <div class="dialog-actions" style="justify-content:flex-start">
           <button class="btn primary sm" data-supa-signin>Sign in</button>
           <button class="btn ghost sm" data-supa-signup>Create account</button>
           <button class="btn ghost sm" data-supa-magic>Email magic link</button>
         </div>
         <p class="empty-note" data-supa-status>No account yet? Create one, or send yourself a magic link.</p>
         <div class="dialog-actions"><button class="btn ghost" data-close>Cancel</button></div>`,
        {
          onMount(dialog, close) {
            const status = $('[data-supa-status]', dialog);
            const creds = () => ({
              email: $('[data-supa-email]', dialog).value.trim(),
              password: $('[data-supa-password]', dialog).value,
            });
            const run = async (fn, success) => {
              status.textContent = 'Working…';
              try {
                await fn();
                status.textContent = success;
                close();
                openSupabaseAuthDialog();
              } catch (err) {
                status.textContent = err.message || 'Something went wrong.';
              }
            };
            $('[data-supa-signin]', dialog).addEventListener('click', () => {
              const { email, password } = creds();
              if (!email || !password) return toast('Enter your email and password.');
              run(() => supabaseSignIn(email, password), 'Signed in.');
            });
            $('[data-supa-signup]', dialog).addEventListener('click', () => {
              const { email, password } = creds();
              if (!email || !password) return toast('Enter your email and password.');
              run(async () => {
                const data = await supabaseSignUp(email, password);
                if (!data.access_token) toast('Check your email to confirm the account.');
              }, 'Account created.');
            });
            $('[data-supa-magic]', dialog).addEventListener('click', () => {
              const { email } = creds();
              if (!email) return toast('Enter your email first.');
              run(() => supabaseMagicLink(email), 'Magic link sent — check your inbox.');
            });
          },
        }
      );
      return;
    }
    const user = session.user || {};
    openDialog(
      `<h2>Supabase account</h2>
       <p>Signed in as <strong>${esc(user.email || 'Unknown')}</strong>.</p>
       <div class="template-list" data-factor-list><div class="template-row">${icon('shield')}<span class="grow"><small>Loading authenticators…</small></span></div></div>
       <div class="dialog-actions" style="justify-content:flex-start">
         <button class="btn ghost sm" data-supa-enroll>${icon('key')} Add authenticator</button>
         <button class="btn danger sm" data-supa-signout>Sign out</button>
       </div>
       <div data-supa-enroll-box hidden>
         <div class="popover-title" style="padding:10px 0 6px">Scan this code</div>
         <div class="mfa-qr" data-supa-qr></div>
         <p class="empty-note" data-supa-secret></p>
         <div class="field"><label for="supaCode">6-digit code</label><input id="supaCode" data-supa-code inputmode="numeric" autocomplete="one-time-code" placeholder="123456" /></div>
         <div class="dialog-actions" style="justify-content:flex-start"><button class="btn primary sm" data-supa-verify>Verify &amp; enable</button></div>
       </div>
       <p class="empty-note" data-supa-mfa-status>MFA protects this Supabase account with an authenticator app.</p>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog, close) {
          const paint = async () => {
            const host = $('[data-factor-list]', dialog);
            try {
              const factors = await supabaseMfaFactors();
              host.innerHTML = factors.length
                ? factors.map((factor) => `<div class="template-row">${icon('shield')}<span class="grow"><strong>${esc(factor.friendly_name || factor.factor_type || 'Authenticator')}</strong><small>${esc(factor.status || 'verified')}</small></span><button class="btn danger sm" data-unenroll="${esc(factor.id)}">Remove</button></div>`).join('')
                : '<p class="empty-note">No authenticators yet.</p>';
              $$('[data-unenroll]', host).forEach((button) => button.addEventListener('click', async () => {
                try {
                  await supabaseMfaUnenroll(button.dataset.unenroll);
                  toast('Authenticator removed');
                  paint();
                } catch (err) {
                  toast(err.message || 'Could not remove the authenticator.');
                }
              }));
            } catch (err) {
              host.innerHTML = '<p class="empty-note">Could not load authenticators.</p>';
            }
          };
          paint();
          let pendingFactor = null;
          $('[data-supa-enroll]', dialog).addEventListener('click', async () => {
            try {
              const data = await supabaseMfaEnroll();
              pendingFactor = data;
              const box = $('[data-supa-enroll-box]', dialog);
              box.hidden = false;
              const uri = data.totp?.uri || data.totp?.qr_code || '';
              $('[data-supa-secret]', dialog).textContent = data.totp?.secret ? `Secret: ${data.totp.secret}` : '';
              const qrHost = $('[data-supa-qr]', dialog);
              if (uri && typeof QRCode !== 'undefined') {
                try {
                  const url = await new Promise((resolve, reject) => {
                    QRCode.toDataURL(uri, { width: 180, margin: 1 }, (err, value) => (err ? reject(err) : resolve(value)));
                  });
                  qrHost.innerHTML = `<img alt="Authenticator QR code" src="${url}" width="180" height="180" />`;
                } catch (err) {
                  qrHost.innerHTML = `<a href="${esc(uri)}" target="_blank" rel="noopener noreferrer">Open in authenticator app</a>`;
                }
              }
              $('[data-supa-code]', dialog).focus();
            } catch (err) {
              toast(err.message || 'Could not start MFA enrollment.');
            }
          });
          $('[data-supa-verify]', dialog).addEventListener('click', async () => {
            if (!pendingFactor) return toast('Start enrollment first.');
            const code = $('[data-supa-code]', dialog).value.trim();
            if (!/^\d{6}$/.test(code)) return toast('Enter the 6-digit code.');
            try {
              const challenge = await supabaseMfaChallenge(pendingFactor.id);
              await supabaseMfaVerify(pendingFactor.id, challenge.id, code);
              $('[data-supa-enroll-box]', dialog).hidden = true;
              $('[data-supa-mfa-status]', dialog).textContent = 'MFA enabled. You will be asked for a code on new devices.';
              toast('Two-factor authentication enabled');
              paint();
            } catch (err) {
              toast(err.message || 'Could not verify the code.');
            }
          });
          $('[data-supa-signout]', dialog).addEventListener('click', async () => {
            await supabaseSignOut();
            close();
          });
        },
      }
    );
  }

  /* ------------------------------ private storage + thumbnails ------------------------------ */
  async function supabaseSignedUrl(key) {
    const config = supabaseConfig();
    if (!config || !key) return '';
    const cached = supabaseSigned.get(key);
    if (cached && cached.expires > Date.now() + 60000) return cached.url;
    try {
      const res = await supabaseFetch(`/storage/v1/object/sign/${SUPABASE_BUCKET}/${encodeURIComponent(key)}`, {
        method: 'POST',
        body: JSON.stringify({ expiresIn: 3600 }),
      });
      if (!res.ok) return '';
      const data = await res.json();
      let signed = data.signedURL || data.signedUrl || data.signed_url || '';
      if (!signed) return '';
      if (signed.startsWith('/object/')) signed = `/storage/v1${signed}`;
      const url = signed.startsWith('http') ? signed : supabaseApiUrl(signed.startsWith('/') ? signed : `/${signed}`);
      supabaseSigned.set(key, { url, expires: Date.now() + 3600 * 1000 });
      return url;
    } catch (err) {
      return '';
    }
  }

  async function supabaseUploadBlob(key, blob) {
    const config = supabaseConfig();
    if (!config || !blob || supabaseUploaded.has(key)) return false;
    supabaseUploaded.add(key);
    try {
      const res = await supabaseFetch(`/storage/v1/object/${SUPABASE_BUCKET}/${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: {
          'Content-Type': blob.type || 'application/octet-stream',
          'x-upsert': 'true',
        },
        body: blob,
      });
      if (!res.ok) {
        supabaseUploaded.delete(key);
        return false;
      }
      return true;
    } catch (err) {
      supabaseUploaded.delete(key);
      return false;
    }
  }

  async function supabaseDownloadBlob(key, thumb = false) {
    if (!supabaseConfig() || !key) return null;
    const candidates = thumb ? [`${key}.thumb`, key] : [key];
    for (const candidate of candidates) {
      try {
        const url = await supabaseSignedUrl(candidate);
        if (!url) continue;
        const res = await fetch(url);
        if (res.ok) return await res.blob();
      } catch (err) {
        /* try the next candidate */
      }
    }
    return null;
  }

  async function supabaseSyncLocalBlobs() {
    if (!supabaseConfig() || typeof idbGet !== 'function') return;
    const keys = new Set();
    state.boards.forEach((board) => {
      if (board.bgImageKey) keys.add(board.bgImageKey);
      board.lists.forEach((list) => list.cards.forEach((card) => {
        if (card.cover?.type === 'image' && card.cover.value && !String(card.cover.value).startsWith('data:')) keys.add(card.cover.value);
        (card.attachments || []).forEach((attachment) => {
          if (attachment.blobKey || attachment.id) keys.add(attachment.blobKey || attachment.id);
        });
      }));
    });
    let uploaded = 0;
    for (const key of keys) {
      if (uploaded >= 40) break;
      if (supabaseUploaded.has(key)) continue;
      try {
        const blob = await idbGet(key);
        if (!blob) continue;
        await supabaseUploadBlob(key, blob);
        uploaded++;
        if (String(blob.type || '').startsWith('image/') && typeof makeThumbBlob === 'function') {
          const thumb = await idbGet(`${key}:thumb`) || await makeThumbBlob(blob);
          if (thumb) await supabaseUploadBlob(`${key}.thumb`, thumb);
        }
      } catch (err) {
        /* skip unreadable blobs */
      }
    }
  }

  /* ------------------------------ cloud templates ------------------------------ */
  async function supabasePublishTemplate(template) {
    const config = supabaseConfig();
    if (!config) throw new Error('Connect Supabase first.');
    const res = await supabaseFetch(SUPABASE_TEMPLATES, {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        title: template.title,
        description: template.description || '',
        bg: template.bg || 'slate',
        lists: template.lists || [],
        author: supabaseCurrentUser()?.email || 'Guest',
      }),
    });
    if (!res.ok) throw new Error('Could not publish — run supabase/schema.sql to create flowboard_templates.');
    return true;
  }

  async function supabaseTemplates() {
    const res = await supabaseFetch(`${SUPABASE_TEMPLATES}?select=*&order=created_at.desc&limit=60`);
    if (!res.ok) throw new Error('Could not load cloud templates — run supabase/schema.sql first.');
    return res.json();
  }

  async function supabaseBumpTemplate(id, installs) {
    return supabaseFetch(`${SUPABASE_TEMPLATES}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ installs: Number(installs || 0) + 1 }),
    });
  }

  /* ------------------------------ audit log ------------------------------ */
  function supabaseAudit(action, detail, boardId) {
    if (!supabaseConfig()) return;
    supabaseAuditQueue.push({
      action: String(action || 'activity').slice(0, 40),
      detail: String(detail || '').slice(0, 240),
      board_id: boardId || null,
      actor: supabaseCurrentUser()?.email || 'You',
    });
    if (supabaseAuditQueue.length >= 20) supabaseFlushAudit();
    else {
      clearTimeout(supabaseAuditTimer);
      supabaseAuditTimer = setTimeout(supabaseFlushAudit, 1200);
    }
  }

  async function supabaseFlushAudit() {
    clearTimeout(supabaseAuditTimer);
    supabaseAuditTimer = null;
    if (!supabaseAuditQueue.length || !supabaseConfig()) return;
    const batch = supabaseAuditQueue.splice(0, 40);
    try {
      await supabaseFetch(SUPABASE_AUDIT, {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(batch),
      });
    } catch (err) {
      /* audit is best-effort */
    }
  }

  async function supabaseAuditLog(limit = 100) {
    const res = await supabaseFetch(`${SUPABASE_AUDIT}?select=*&order=created_at.desc&limit=${Number(limit) || 100}`);
    if (!res.ok) throw new Error('Could not load the audit log.');
    return res.json();
  }

  /* ------------------------------ boot ------------------------------ */
  async function supabaseConsumeAuthRedirect() {
    if (typeof location === 'undefined') return false;
    const raw = location.hash.startsWith('#') ? location.hash.slice(1) : '';
    const params = new URLSearchParams(raw || location.search.replace(/^\?/, ''));
    const access = params.get('access_token');
    if (!access) return false;
    const refresh = params.get('refresh_token') || '';
    const expires = Number(params.get('expires_in')) || 3600;
    supabaseSaveSession({ access_token: access, refresh_token: refresh, expires_in: expires, user: null });
    const config = supabaseConfig();
    if (config) {
      try {
        const res = await fetch(supabaseApiUrl('/auth/v1/user'), {
          headers: { apikey: config.key, Authorization: `Bearer ${access}` },
        });
        if (res.ok) {
          const user = await res.json();
          supabaseSaveSession({ access_token: access, refresh_token: refresh, expires_in: expires, user });
        }
      } catch (err) {
        /* keep the session without profile details */
      }
      supabaseSetMode('user');
    }
    try {
      history.replaceState(null, '', `${location.pathname}${location.search}`);
    } catch (err) {
      /* file:// may restrict history */
    }
    if (typeof announce === 'function') announce('Signed in with a magic link');
    return true;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      if (supabaseConfig()) supabaseSyncNow();
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && supabaseConfig() && supabaseHasPending()) supabasePush(true);
      });
    }
    if (typeof navigator !== 'undefined') {
      navigator.serviceWorker?.addEventListener?.('message', (event) => {
        if (event.data?.type === 'flowboard:flush-supabase' && supabaseConfig()) supabaseSyncNow();
      });
    }
  }

  supabaseConsumeAuthRedirect().finally(() => supabaseStart());
