/* Flowboard — 95-supabase.js
   Optional Supabase sync using only fetch (no SDK, works over file:// too).
   Configure from Settings → Supabase sync. Loaded after 90-events.js. */
'use strict';

  const SUPABASE_CONFIG_KEY = 'flowboard.supabase';
  const SUPABASE_TABLE = 'flowboard_state';
  const SUPABASE_ROW = 'default';
  let supabaseConfigCache = null;
  let supabasePollTimer = null;
  let supabasePushTimer = null;
  let supabasePushing = false;
  let supabaseLastPush = 0;

  function supabaseConfig() {
    if (supabaseConfigCache) return supabaseConfigCache;
    try {
      supabaseConfigCache = JSON.parse(localStorage.getItem(SUPABASE_CONFIG_KEY) || 'null');
    } catch (err) {
      supabaseConfigCache = null;
    }
    return supabaseConfigCache;
  }

  function supabaseHeaders(withJson = true) {
    const config = supabaseConfig();
    return {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      ...(withJson ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  function supabaseEndpoint(path = '') {
    return `${supabaseConfig().url.replace(/\/$/, '')}/rest/v1/${path}`;
  }

  async function supabaseConnect(url, key) {
    const clean = String(url || '').trim().replace(/\/$/, '');
    const parsed = new URL(clean);
    if (!['http:', 'https:'].includes(parsed.protocol) || !String(key || '').trim()) {
      throw new Error('Enter a valid project URL and anon key.');
    }
    const candidate = { url: clean, key: String(key).trim() };
    const res = await fetch(`${clean}/rest/v1/${SUPABASE_TABLE}?id=eq.${SUPABASE_ROW}&select=updated_at`, {
      headers: { apikey: candidate.key, Authorization: `Bearer ${candidate.key}` },
    });
    if (!res.ok) throw new Error('Supabase rejected the credentials (check the table and anon key).');
    supabaseConfigCache = candidate;
    localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(candidate));
    supabaseStart();
    await supabasePull();
    return true;
  }

  function supabaseDisconnect() {
    clearInterval(supabasePollTimer);
    clearTimeout(supabasePushTimer);
    supabasePollTimer = null;
    supabaseConfigCache = null;
    ui.supabase = 'off';
    try {
      localStorage.removeItem(SUPABASE_CONFIG_KEY);
    } catch (err) {
      /* ignore */
    }
    render();
    toast('Supabase sync disconnected');
  }

  async function supabasePush() {
    const config = supabaseConfig();
    if (!config || supabasePushing) return;
    clearTimeout(supabasePushTimer);
    supabasePushTimer = setTimeout(async () => {
      if (!supabaseConfig() || !navigator.onLine || supabasePushing) return;
      supabasePushing = true;
      try {
        const res = await fetch(supabaseEndpoint(SUPABASE_TABLE), {
          method: 'POST',
          headers: { ...supabaseHeaders(), Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ id: SUPABASE_ROW, data: state, updated_at: new Date().toISOString() }),
        });
        if (res.ok) {
          supabaseLastPush = Date.now();
          ui.supabase = 'connected';
        } else {
          ui.supabase = 'error';
        }
      } catch (err) {
        ui.supabase = 'error';
      }
      supabasePushing = false;
    }, 600);
  }

  async function supabasePull() {
    const config = supabaseConfig();
    if (!config || !navigator.onLine) return false;
    try {
      const res = await fetch(`${supabaseEndpoint(SUPABASE_TABLE)}?id=eq.${SUPABASE_ROW}&select=data,updated_at`, {
        headers: supabaseHeaders(false),
      });
      if (!res.ok) {
        ui.supabase = 'error';
        return false;
      }
      const rows = await res.json();
      const row = rows[0];
      if (row?.data) {
        const updated = Date.parse(row.updated_at || '') || 0;
        if (updated > supabaseLastPush + 1000) applyExternalState(row.data);
      } else {
        await supabasePush();
      }
      ui.supabase = 'connected';
      return true;
    } catch (err) {
      ui.supabase = 'error';
      return false;
    }
  }

  const supabaseUploaded = new Set();

  function supabaseBlobUrl(key) {
    const config = supabaseConfig();
    if (!config) return '';
    return `${config.url.replace(/\/$/, '')}/storage/v1/object/public/flowboard-attachments/${encodeURIComponent(key)}`;
  }

  async function supabaseUploadBlob(key, blob) {
    const config = supabaseConfig();
    if (!config || !blob || supabaseUploaded.has(key)) return;
    supabaseUploaded.add(key);
    try {
      await fetch(`${config.url.replace(/\/$/, '')}/storage/v1/object/flowboard-attachments/${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: {
          apikey: config.key,
          Authorization: `Bearer ${config.key}`,
          'Content-Type': blob.type || 'application/octet-stream',
          'x-upsert': 'true',
        },
        body: blob,
      });
    } catch (err) {
      supabaseUploaded.delete(key);
    }
  }

  async function supabaseDownloadBlob(key) {
    const url = supabaseBlobUrl(key);
    if (!url) return null;
    try {
      const res = await fetch(url);
      return res.ok ? await res.blob() : null;
    } catch (err) {
      return null;
    }
  }

  function supabaseStart() {
    clearInterval(supabasePollTimer);
    if (!supabaseConfig()) return;
    ui.supabase = 'connecting';
    supabasePollTimer = setInterval(supabasePull, 10000);
    supabasePull();
  }

  supabaseStart();
