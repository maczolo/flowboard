/* Flowboard — 00-core.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ utils ------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const DAY = 86400000;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const uid = (prefix = 'id') =>
    `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
  const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function mentionAliases(board) {
    const aliases = [{ alias: 'me', id: 'm_you' }, { alias: 'You', id: 'm_you' }];
    (board?.members || []).forEach((m) => {
      if (m.id === 'm_you') return;
      aliases.push({ alias: m.name, id: m.id });
      const first = String(m.name).trim().split(/\s+/)[0];
      if (first && first !== m.name) aliases.push({ alias: first, id: m.id });
    });
    return aliases.sort((a, b) => b.alias.length - a.alias.length);
  }

  function highlightMentions(escaped, board) {
    const aliases = mentionAliases(board);
    if (!aliases.length) return escaped;
    const pattern = `@(${aliases.map((a) => escapeRegExp(esc(a.alias))).join('|')})(?![\\w])`;
    const byAlias = new Map(aliases.map((a) => [esc(a.alias).toLowerCase(), a]));
    return escaped.replace(new RegExp(pattern, 'gi'), (full, alias) => {
      const entry = byAlias.get(alias.toLowerCase());
      return entry ? `<span class="mention" title="${esc(entry.alias)}">${full}</span>` : full;
    });
  }

  function renderCommentText(text, board) {
    return highlightMentions(esc(text), board);
  }

  // Minimal, safe markdown: HTML is escaped first; only the patterns below
  // are turned into tags, and links restrict the protocol.
  function markdownToHtml(text, board) {
    let s = esc(text);
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    const lines = s.split('\n');
    const out = [];
    let list = false;
    let taskList = false;
    const closeLists = () => {
      if (list) { out.push('</ul>'); list = false; }
      if (taskList) { out.push('</ul>'); taskList = false; }
    };
    const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const task = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
      const item = line.match(/^\s*[-*]\s+(.*)$/);
      const isTable = /^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1]);
      if (task) {
        if (list) { out.push('</ul>'); list = false; }
        if (!taskList) { out.push('<ul class="task-list">'); taskList = true; }
        out.push(`<li><input type="checkbox" ${task[1].toLowerCase() === 'x' ? 'checked' : ''} disabled /> ${task[2]}</li>`);
      } else if (isTable) {
        closeLists();
        const head = cells(line);
        i++;
        const rows = [];
        while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) {
          i++;
          rows.push(cells(lines[i]));
        }
        out.push(`<table class="md-table"><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      } else if (item) {
        if (taskList) { out.push('</ul>'); taskList = false; }
        if (!list) { out.push('<ul>'); list = true; }
        out.push(`<li>${item[1]}</li>`);
      } else {
        closeLists();
        out.push(line);
        if (i < lines.length - 1) out.push('<br>');
      }
    }
    closeLists();
    const html = out.join('').replace(/<br>(?=<\/?(?:ul|li|table)>)/g, '').replace(/<\/(?:ul|li|table)><br>/g, (m) => m.replace('<br>', ''));
    return highlightMentions(html, board);
  }

  const initials = (name) =>
    String(name || '?')
      .trim()
      .split(/\s+/)
      .map((part) => part[0] || '')
      .slice(0, 2)
      .join('')
      .toUpperCase();

  function inkFor(hex) {
    const h = String(hex || '').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const channels = [0, 2, 4].map((i) => (parseInt(full.slice(i, i + 2), 16) || 0) / 255);
    const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    const onWhite = 1.05 / (luminance + 0.05);
    const onDark = (luminance + 0.05) / 0.05;
    return onWhite >= onDark ? '#ffffff' : '#172b4d';
  }

  const startOfDay = (ts) => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const todayStart = () => startOfDay(Date.now());

  function fmtDue(ts) {
    const diff = startOfDay(ts) - todayStart();
    if (diff === 0) return 'Today';
    if (diff === DAY) return 'Tomorrow';
    if (diff === -DAY) return 'Yesterday';
    const d = new Date(ts);
    const opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString(undefined, opts);
  }

  function dueState(card) {
    if (!card.due) return '';
    if (card.dueDone) return 'done';
    const diff = startOfDay(card.due) - todayStart();
    if (diff < 0) return 'overdue';
    if (diff === 0) return 'today';
    if (diff <= 2 * DAY) return 'soon';
    return 'later';
  }

  function spawnRecurring(board, list, card) {
    if (!board || !list || !card) return null;
    const now = Date.now();
    const clone = JSON.parse(JSON.stringify(card));
    clone.id = uid('c');
    clone.due = card.due ? nextRecurrence(card.due, card.dueRecurrence || 'weekly') : now + 7 * DAY;
    clone.dueDone = false;
    clone.comments = [];
    clone.attachments = [];
    clone.activity = [];
    clone.links = [];
    clone.votes = [];
    clone.reactions = {};
    clone.time = { estimate: card.time?.estimate || 0, entries: [] };
    clone.snoozedUntil = null;
    clone.createdAt = now;
    clone.updatedAt = now;
    list.cards.push(clone);
    logActivity(board, `You started the next occurrence of “${card.title}”`, 'repeat');
    logCard(clone, `Generated from recurring card “${card.title}”`, 'repeat');
    return clone;
  }

  function nextRecurrence(ts, rule) {
    const d = new Date(ts);
    if (rule === 'daily') d.setDate(d.getDate() + 1);
    else if (rule === 'weekly') d.setDate(d.getDate() + 7);
    else if (rule === 'monthly') d.setMonth(d.getMonth() + 1);
    else return ts;
    return d.getTime();
  }

  function fmtDuration(ms) {
    const mins = Math.max(0, Math.round(ms / 60000));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
  }

  function cardTimeTotal(card) {
    const entries = card.time?.entries || [];
    const logged = entries.reduce((n, e) => n + Math.max(0, (e.end || 0) - e.start), 0);
    return logged + (card.timerStart ? Date.now() - card.timerStart : 0);
  }

  function timeAgo(ts) {
    const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  const toISODate = (ts) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function autosize(el, max = 400) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  }

  // Darken a label colour until white text reaches WCAG AA (4.5:1).
  function readableColor(hex) {
    const h = String(hex || '#64748b').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    let rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
    const luminance = (c) => {
      const linear = c.map((v) => {
        const n = v / 255;
        return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    for (let i = 0; i < 24 && 1.05 / (luminance(rgb) + 0.05) < 4.5; i++) {
      rgb = rgb.map((v) => Math.max(0, Math.round(v * 0.92)));
    }
    return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }

  const labelPillStyle = (color) => `background:${readableColor(color)};color:#ffffff`;
  const labelPillHtml = (label) => `<span class="label-pill" style="${labelPillStyle(label.color)}">${esc(label.name)}</span>`;

  function wrapSelection(el, before, after = '', placeholder = '') {
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const selected = el.value.slice(start, end) || placeholder;
    el.value = el.value.slice(0, start) + before + selected + after + el.value.slice(end);
    const caret = start + before.length + selected.length;
    el.focus();
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const REACTION_EMOJIS = ['👍', '❤️', '🎉', '👀', '🚀'];
  function reactionsHtml(reactions, target, id) {
    return `<div class="reactions">${REACTION_EMOJIS.map(
      (emoji) => `<button class="reaction ${(reactions?.[emoji] || []).includes('m_you') ? 'mine' : ''}" data-action="toggle-reaction" data-react-target="${target}" data-react-id="${esc(id)}" data-emoji="${emoji}" aria-label="React ${emoji}">${emoji}${reactions?.[emoji]?.length ? ` <span>${reactions[emoji].length}</span>` : ''}</button>`
    ).join('')}</div>`;
  }

  const markdownToolbarHtml = () => `<div class="md-toolbar" role="group" aria-label="Formatting">
    <button type="button" data-md="bold" title="Bold"><strong>B</strong></button>
    <button type="button" data-md="italic" title="Italic"><em>I</em></button>
    <button type="button" data-md="link" title="Link">${icon('link')}</button>
    <button type="button" data-md="list" title="Bulleted list">${icon('align')}</button>
    <button type="button" data-md="task" title="Task list">${icon('check-square')}</button>
    <button type="button" data-md="code" title="Inline code">&lt;/&gt;</button>
  </div>`;

  /* ------------------------------ plugins ------------------------------ */
  const plugins = [];
  function registerPlugin(plugin) {
    if (!plugin?.id || plugins.some((p) => p.id === plugin.id)) return;
    plugins.push(plugin);
  }
  function getPlugins() {
    return plugins;
  }

  if (typeof window !== 'undefined') {
    window.Flowboard = window.Flowboard || {};
    window.Flowboard.version = '2.0';
    window.Flowboard.registerPlugin = registerPlugin;
    window.Flowboard.getPlugins = getPlugins;
  }

  /* ------------------------------ CRDT text ------------------------------ */
  const crdtDocs = new Map();

  function crdtKey(card, docKey = 'desc') {
    return `${card.id}:${docKey}`;
  }

  function crdtDoc(card, docKey = 'desc') {
    if (typeof Yjs === 'undefined' || !card) return null;
    const key = crdtKey(card, docKey);
    if (!crdtDocs.has(key)) {
      const doc = new Yjs.Doc();
      const initial = docKey === 'desc' ? card.desc : (card.comments || []).find((c) => `comment:${c.id}` === docKey)?.text || '';
      const stored = docKey === 'desc' ? card.crdt : (card.comments || []).find((c) => `comment:${c.id}` === docKey)?.crdt;
      if (stored) {
        try {
          Yjs.applyUpdate(doc, Uint8Array.from(atob(stored), (c) => c.charCodeAt(0)));
        } catch (err) {
          doc.getText('text').insert(0, initial);
        }
      } else if (initial) {
        doc.getText('text').insert(0, initial);
      }
      crdtDocs.set(key, doc);
    }
    return crdtDocs.get(key);
  }

  function crdtText(card, docKey = 'desc') {
    const doc = crdtDoc(card, docKey);
    return doc ? doc.getText('text') : null;
  }

  function crdtSnapshot(card, docKey = 'desc') {
    const doc = crdtDocs.get(crdtKey(card, docKey));
    return doc ? btoa(String.fromCharCode(...Yjs.encodeStateAsUpdate(doc))) : null;
  }

  function applyCrdtText(card, value, docKey = 'desc') {
    const text = crdtText(card, docKey);
    if (!text) return false;
    const before = text.toString();
    if (before === value) return false;
    let start = 0;
    while (start < before.length && start < value.length && before[start] === value[start]) start++;
    let endBefore = before.length;
    let endValue = value.length;
    while (endBefore > start && endValue > start && before[endBefore - 1] === value[endValue - 1]) {
      endBefore--;
      endValue--;
    }
    const doc = crdtDocs.get(crdtKey(card, docKey));
    doc.transact(() => {
      if (endBefore > start) text.delete(start, endBefore - start);
      if (endValue > start) text.insert(start, value.slice(start, endValue));
    });
    if (docKey === 'desc') card.desc = text.toString();
    else {
      const comment = (card.comments || []).find((c) => `comment:${c.id}` === docKey);
      if (comment) comment.text = text.toString();
    }
    return true;
  }

  function applyCrdtUpdate(card, update, docKey = 'desc') {
    const doc = crdtDoc(card, docKey);
    if (!doc || !update) return false;
    try {
      Yjs.applyUpdate(doc, Uint8Array.from(atob(update), (c) => c.charCodeAt(0)));
      if (docKey === 'desc') card.desc = doc.getText('text').toString();
      else {
        const comment = (card.comments || []).find((c) => `comment:${c.id}` === docKey);
        if (comment) comment.text = doc.getText('text').toString();
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ------------------------------ icons ------------------------------ */
  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
    'star-filled': '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor"/>',
    'arrow-left': '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>',
    dots: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    grip: '<circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    'check-square': '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    align: '<path d="M3 6h18M6 12h12M9 18h6"/>',
    board: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
    tag: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.2" fill="currentColor" stroke="none"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    move: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    archive: '<rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M10 13h4"/>',
    sort: '<path d="M3 6h18M6 12h12M9 18h6"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
    repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    git: '<circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M5 12h14"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.1a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    undo: '<path d="M3 7v6h6"/><path d="M3.5 13a9 9 0 1 0 2.1-6.4L3 9"/>',
    redo: '<path d="M21 7v6h-6"/><path d="M20.5 13a9 9 0 1 1-2.1-6.4L21 9"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
    sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    zap: '<path d="M13 2 3 14h8l-1 8 10-12h-8l1-8z"/>',
    'arrow-up': '<path d="M12 19V5M5 12l7-7 7 7"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6z"/><path d="M9 3v15M15 6v15"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2v11z"/><circle cx="12" cy="13" r="4"/>',
    sticker: '<path d="M20 12V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7l8-9z"/><path d="M12 21v-6a3 3 0 0 1 3-3h5"/>',
    pin: '<path d="M12 21s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    layers: '<path d="m12 2 9 5-9 5-9-5 9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    cloud: '<path d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.3 9.5 4 4 0 0 0 6 17.5"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    'bar-chart': '<path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="8"/><rect x="12" y="6" width="3" height="12"/><rect x="17" y="13" width="3" height="5"/>',
    refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0"/><path d="M12 20h.01"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  };

  function icon(name, cls = '') {
    return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  const LOGO = '<span class="logo-mark" aria-hidden="true"><i></i><i></i><i></i></span>';

  function avatar(member, size = 28, extraClass = '') {
    return `<span class="avatar ${extraClass}" style="--av:${readableColor(member.color)};color:#ffffff;width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px" title="${esc(member.name)}">${esc(initials(member.name))}</span>`;
  }

  /* ------------------------------ board starters ------------------------------ */
  const BOARD_STARTERS = [
    {
      id: 'starter_launch',
      title: 'Project launch',
      description: 'Backlog → done workflow with launch checklist cards.',
      bg: 'aurora',
      lists: [
        { title: 'Backlog', cards: ['Define success metrics', 'Draft launch plan', 'Identify stakeholders'] },
        { title: 'In Progress', cards: ['Build landing page', 'Prepare announcement email'] },
        { title: 'Review', cards: ['QA the release'] },
        { title: 'Done', cards: ['Kickoff workshop'] },
      ],
    },
    {
      id: 'starter_content',
      title: 'Content calendar',
      description: 'Track ideas through outline, drafting, and publishing.',
      bg: 'candy',
      lists: [
        { title: 'Ideas', cards: ['Customer story ideas', 'Q3 topic brainstorm'] },
        { title: 'Outline', cards: ['Write post outline'] },
        { title: 'Draft', cards: ['Draft first article'] },
        { title: 'Published', cards: [] },
      ],
    },
    {
      id: 'starter_personal',
      title: 'Personal routine',
      description: 'A simple today / this week / someday board.',
      bg: 'forest',
      lists: [
        { title: 'Today', cards: ['Review inbox', 'Plan the day'] },
        { title: 'This week', cards: ['Book dentist appointment', 'Water the plants'] },
        { title: 'Someday', cards: ['Read a new book'] },
      ],
    },
  ];

  function makeBoardFromStarter(starter) {
    const now = Date.now();
    const mk = (title) => ({
      id: uid('c'),
      title,
      desc: '',
      labels: [],
      due: null,
      dueDone: false,
      members: [],
      checklist: [],
      comments: [],
      attachments: [],
      activity: [],
      fieldValues: {},
      time: { estimate: 0, entries: [] },
      links: [],
      snoozedUntil: null,
      cover: null,
      createdAt: now,
      updatedAt: now,
    });
    return {
      id: uid('b'),
      workspaceId: ui.workspaceId,
      title: starter.title,
      bg: starter.bg,
      starred: false,
      createdAt: now,
      labels: [],
      members: [{ id: uid('m'), name: 'You', color: '#10b981' }],
      lists: starter.lists.map((l) => ({ id: uid('l'), title: l.title, cards: l.cards.map(mk) })),
      activity: [{ id: uid('a'), ts: now, icon: 'plus', text: `You created “${starter.title}” from a starter` }],
      lastSeen: now,
      templates: [],
      fields: [],
      rules: [],
      savedFilters: [],
    };
  }

  /* ------------------------------ seed ------------------------------ */
  const BG_KEYS = ['aurora', 'sunset', 'ocean', 'forest', 'candy', 'slate', 'lemon'];
  const LABEL_COLORS = ['#a855f7', '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#14b8a6', '#ec4899', '#64748b'];
  const COVER_COLORS = ['#a855f7', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#14b8a6', '#ec4899', '#64748b'];

  function makeSeed() {
    const t = Date.now();
    const d = (n) => t + n * DAY;
    const hrs = (n) => n * 3600000;

    const ava = { id: 'm_ava', name: 'Ava Chen', color: '#7c3aed' };
    const marcus = { id: 'm_marcus', name: 'Marcus Reid', color: '#0ea5e9' };
    const priya = { id: 'm_priya', name: 'Priya Nair', color: '#f59e0b' };
    const you = { id: 'm_you', name: 'You', color: '#10b981' };
    const members = [ava, marcus, priya, you];

    const labels = [
      { id: 'l_design', name: 'Design', color: '#a855f7' },
      { id: 'l_eng', name: 'Engineering', color: '#3b82f6' },
      { id: 'l_bug', name: 'Bug', color: '#ef4444' },
      { id: 'l_content', name: 'Content', color: '#10b981' },
      { id: 'l_urgent', name: 'Urgent', color: '#f59e0b' },
      { id: 'l_research', name: 'Research', color: '#14b8a6' },
    ];

    const chk = (text, done = false) => ({ id: uid('chk'), text, done });
    const cmt = (author, text, ts) => ({ id: uid('cm'), author, text, ts });

    const wireframe =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 480 300">
          <rect width="480" height="300" fill="#eef2ff"/>
          <rect x="24" y="24" width="432" height="44" rx="8" fill="#c7d2fe"/>
          <rect x="24" y="88" width="200" height="120" rx="8" fill="#e0e7ff"/>
          <rect x="240" y="88" width="216" height="14" rx="4" fill="#c7d2fe"/>
          <rect x="240" y="112" width="180" height="10" rx="4" fill="#dbeafe"/>
          <rect x="240" y="130" width="196" height="10" rx="4" fill="#dbeafe"/>
          <rect x="240" y="148" width="150" height="10" rx="4" fill="#dbeafe"/>
          <rect x="240" y="180" width="96" height="28" rx="6" fill="#6366f1"/>
          <rect x="24" y="228" width="432" height="48" rx="8" fill="#e0e7ff"/>
        </svg>`
      );

    const mkCard = (o) => ({
      id: uid('c'),
      title: 'Untitled card',
      desc: '',
      labels: [],
      due: null,
      dueDone: false,
      members: [],
      checklist: [],
      comments: [],
      attachments: [],
      activity: [],
      cover: null,
      createdAt: t - 3 * DAY,
      updatedAt: t - DAY,
      ...o,
    });

    const launch = {
      id: 'b_launch',
      title: 'Product Launch',
      bg: 'aurora',
      starred: true,
      createdAt: t - 24 * DAY,
      labels,
      members,
      lists: [
        {
          id: 'list_backlog',
          title: 'Backlog',
          cards: [
            mkCard({
              title: 'Research competitor onboarding flows',
              desc: 'Compare the first-run experience across the five biggest tools in the space. Capture screenshots and note where each one loses people.',
              labels: ['l_research'],
              due: d(3),
              members: ['m_priya'],
              checklist: [
                chk('Collect screenshots', true),
                chk('Write comparison notes', true),
                chk('Share findings with the team'),
              ],
              comments: [cmt('Priya Nair', 'Pulled three of the five so far — the other two need signup.', t - hrs(4))],
              createdAt: t - 9 * DAY,
            }),
            mkCard({
              title: 'Draft pricing page copy',
              desc: 'Three tiers, annual toggle, and a short FAQ. Keep the tone plain and concrete.',
              labels: ['l_content'],
              due: d(6),
              members: ['m_ava'],
              checklist: [chk('Outline the three tiers'), chk('Write FAQ')],
              createdAt: t - 6 * DAY,
            }),
            mkCard({
              title: 'Set up analytics events',
              desc: 'Track signup, activation, board created, card created, and invite accepted. Use a consistent naming scheme.',
              labels: ['l_eng'],
              due: d(9),
              members: ['m_marcus'],
              checklist: [
                chk('Define event schema'),
                chk('Wire up client tracking'),
                chk('Verify in staging'),
                chk('Document in Notion'),
              ],
              createdAt: t - 5 * DAY,
            }),
            mkCard({
              title: 'Interview 5 beta customers',
              labels: ['l_research', 'l_content'],
              members: ['m_priya', 'm_ava'],
              createdAt: t - 12 * DAY,
            }),
          ],
        },
        {
          id: 'list_progress',
          title: 'In Progress',
          cards: [
            mkCard({
              title: 'Design empty states for the new dashboard',
              desc: 'Zero boards, zero cards, and the “all caught up” state. Keep illustrations lightweight and on-brand.',
              labels: ['l_design'],
              due: d(1),
              members: ['m_ava', 'm_you'],
              checklist: [
                chk('Sketch three directions', true),
                chk('Pick one and refine'),
                chk('Export light + dark assets'),
                chk('Hand off to engineering'),
              ],
              comments: [
                cmt('Ava Chen', 'Leaning toward the minimal line-art direction — feels more premium.', t - hrs(7)),
                cmt('You', 'Agreed. Can we keep the same illustration style as the marketing site?', t - hrs(3)),
              ],
              attachments: [
                { id: uid('att'), name: 'dashboard-empty-wireframe.svg', size: wireframe.length, type: 'image/svg+xml', data: wireframe, ts: t - hrs(9) },
              ],
              cover: { type: 'color', value: '#a855f7' },
              createdAt: t - 4 * DAY,
            }),
            mkCard({
              title: 'Fix drag-and-drop jitter on Safari',
              desc: 'Cards jump a few pixels when a drag starts near the bottom of a long list. Suspect it is the transform on the ghost element.',
              labels: ['l_bug', 'l_urgent'],
              due: d(-1),
              members: ['m_marcus'],
              checklist: [chk('Reproduce on Safari 17'), chk('Test with transform removed'), chk('Ship fix behind flag')],
              comments: [cmt('Marcus Reid', 'Reproduced on 17.2 only. Chrome is fine.', t - hrs(26))],
              createdAt: t - 2 * DAY,
            }),
            mkCard({
              title: 'Write launch announcement email',
              labels: ['l_content'],
              due: d(4),
              members: ['m_you'],
              checklist: [chk('Draft subject lines'), chk('Body copy'), chk('Proofread')],
              createdAt: t - 2 * DAY,
            }),
          ],
        },
        {
          id: 'list_review',
          title: 'Review',
          cards: [
            mkCard({
              id: 'c_landing',
              title: 'Landing page hero v2',
              desc: 'New headline, product screenshot, and a single primary CTA. Waiting on final copy from Ava.',
              labels: ['l_design', 'l_content'],
              due: d(2),
              members: ['m_priya', 'm_ava'],
              checklist: [chk('Layout', true), chk('Copy', true), chk('Mobile pass'), chk('Accessibility check')],
              cover: { type: 'color', value: '#3b82f6' },
              createdAt: t - 3 * DAY,
            }),
            mkCard({
              title: 'Board permissions matrix',
              desc: 'Owner, admin, member, observer. Document exactly what each role can do before we build it.',
              labels: ['l_eng'],
              due: d(5),
              members: ['m_marcus'],
              createdAt: t - 1 * DAY,
            }),
          ],
        },
        {
          id: 'list_done',
          title: 'Done',
          cards: [
            mkCard({
              title: 'Kickoff workshop with stakeholders',
              desc: 'Align on goals, non-goals, and the launch date. Notes are in the shared drive.',
              labels: ['l_research'],
              due: d(-2),
              dueDone: true,
              members: ['m_ava', 'm_marcus', 'm_you'],
              checklist: [chk('Agenda', true), chk('Run session', true), chk('Share notes', true)],
              comments: [cmt('Ava Chen', 'Great session — launch date locked for the 14th.', t - 3 * DAY)],
              createdAt: t - 10 * DAY,
            }),
            mkCard({
              title: 'Choose board color palette',
              labels: ['l_design'],
              due: d(-4),
              dueDone: true,
              members: ['m_ava'],
              createdAt: t - 11 * DAY,
            }),
          ],
        },
      ],
      activity: [
        { id: uid('a'), ts: t - hrs(1), icon: 'move', text: 'Priya moved “Landing page hero v2” to Review', cardId: 'c_landing' },
        { id: uid('a'), ts: t - hrs(3), icon: 'message', text: 'You commented on “Design empty states for the new dashboard”' },
        { id: uid('a'), ts: t - hrs(7), icon: 'message', text: 'Ava commented on “Design empty states for the new dashboard”' },
        { id: uid('a'), ts: t - hrs(9), icon: 'paperclip', text: 'Ava attached “dashboard-empty-wireframe.svg”' },
        { id: uid('a'), ts: t - hrs(26), icon: 'alert', text: '“Fix drag-and-drop jitter on Safari” is overdue' },
        { id: uid('a'), ts: t - 2 * DAY, icon: 'check', text: 'Marcus completed 2 checklist items on “Fix drag-and-drop jitter on Safari”' },
      ],
      lastSeen: t - hrs(5),
    };

    const website = {
      id: 'b_website',
      title: 'Website Refresh',
      bg: 'ocean',
      starred: false,
      createdAt: t - 14 * DAY,
      labels: labels.slice(0, 4),
      members: [ava, priya, you],
      lists: [
        {
          id: 'list_ideas',
          title: 'Ideas',
          cards: [
            mkCard({
              title: 'Interactive product tour',
              desc: 'A short guided walkthrough on the homepage — three steps, dismissible.',
              labels: ['l_design'],
              members: ['m_ava'],
              due: d(12),
              createdAt: t - 5 * DAY,
            }),
            mkCard({
              title: 'Customer logo wall',
              labels: ['l_content'],
              members: ['m_priya'],
              createdAt: t - 4 * DAY,
            }),
          ],
        },
        {
          id: 'list_writing',
          title: 'Writing',
          cards: [
            mkCard({
              title: 'Rewrite the about page',
              desc: 'Shorter, warmer, less corporate. Lead with the customer problem.',
              labels: ['l_content'],
              due: d(2),
              members: ['m_priya'],
              checklist: [chk('First draft', true), chk('Edit pass'), chk('Final review')],
              createdAt: t - 6 * DAY,
            }),
            mkCard({
              title: 'Case study: Northwind',
              labels: ['l_content'],
              due: d(8),
              members: ['m_you'],
              createdAt: t - 3 * DAY,
            }),
          ],
        },
        {
          id: 'list_live',
          title: 'Live',
          cards: [
            mkCard({
              title: 'New pricing page',
              labels: ['l_design'],
              due: d(-1),
              dueDone: true,
              members: ['m_ava'],
              createdAt: t - 9 * DAY,
            }),
          ],
        },
      ],
      activity: [
        { id: uid('a'), ts: t - hrs(20), icon: 'check', text: '“New pricing page” was marked complete' },
        { id: uid('a'), ts: t - 2 * DAY, icon: 'plus', text: 'Priya added “Case study: Northwind”' },
      ],
      lastSeen: t - 3 * DAY,
    };

    const personal = {
      id: 'b_personal',
      title: 'Personal',
      bg: 'sunset',
      starred: false,
      createdAt: t - 40 * DAY,
      labels: [
        { id: 'l_home', name: 'Home', color: '#10b981' },
        { id: 'l_health', name: 'Health', color: '#ef4444' },
        { id: 'l_learning', name: 'Learning', color: '#3b82f6' },
      ],
      members: [you],
      lists: [
        {
          id: 'list_today',
          title: 'Today',
          cards: [
            mkCard({ title: 'Book dentist appointment', labels: ['l_health'], due: d(0), members: ['m_you'], createdAt: t - DAY }),
            mkCard({ title: 'Water the plants', labels: ['l_home'], due: d(0), members: ['m_you'], createdAt: t - DAY }),
          ],
        },
        {
          id: 'list_week',
          title: 'This Week',
          cards: [
            mkCard({ title: 'Finish “Designing Data-Intensive Applications”', labels: ['l_learning'], due: d(5), members: ['m_you'], createdAt: t - 8 * DAY }),
            mkCard({ title: 'Deep clean the kitchen', labels: ['l_home'], members: ['m_you'], createdAt: t - 2 * DAY }),
          ],
        },
        {
          id: 'list_someday',
          title: 'Someday',
          cards: [
            mkCard({ title: 'Plan a weekend hiking trip', labels: ['l_health'], members: ['m_you'], createdAt: t - 20 * DAY }),
          ],
        },
      ],
      activity: [],
      lastSeen: t,
    };

    const workspace = { id: 'ws_default', title: 'My Workspace', createdAt: Date.now() };
    [launch, website, personal].forEach((b) => (b.workspaceId = workspace.id));
    return { version: STATE_VERSION, workspaces: [workspace], boards: [launch, website, personal], starters: [], dock: [], activeBoardId: null };
  }

  /* ------------------------------ store ------------------------------ */
  const STORAGE_KEY = 'flowboard.v2';
  const THEME_KEY = 'flowboard.theme';
  const LAST_BOARD_KEY = 'flowboard.lastBoard';
  const SYNC_FLAG = 'flowboard.needsSync';
  const STATE_VERSION = 2;

  function normalizeState(data) {
    if (!data || !Array.isArray(data.boards)) return null;
    data.version = STATE_VERSION;
    data.starters ||= [];
    data.dock ||= [];
    data.trash ||= [];
    if (!Array.isArray(data.workspaces) || !data.workspaces.length) {
      data.workspaces = [{ id: uid('ws'), title: 'My Workspace', createdAt: Date.now() }];
    }
    data.boards.forEach((b) => {
      if (!b.workspaceId || !data.workspaces.some((w) => w.id === b.workspaceId)) b.workspaceId = data.workspaces[0].id;
    });
    data.boards.forEach((b) => {
      b.archived ||= false;
      b.labels ||= [];
      b.members ||= [];
      b.lists ||= [];
      b.activity ||= [];
      b.templates ||= [];
      b.checklistTemplates ||= [];
      b.bgImageKey ||= null;
      b.fields ||= [];
      b.rules ||= [];
      b.savedFilters ||= [];
      b.savedViews ||= [];
      b.macros ||= [];
      b.history ||= [];
      b.chat ||= [];
      b.approvalRequired ||= false;
      b.sprints ||= [];
      b.goals ||= [];
      b.slaDays ||= 0;
      b.memberAvailability ||= {};
      b.dashboardWidgets ||= [];
      b.savedQueries ||= [];
      b.reportSubscriptions ||= [];
      b.polls ||= [];
      b.follows ||= { labels: [], cards: [] };
      b.standups ||= [];
      b.whiteboard ||= {};
      b.gamification ||= { enabled: false, pointsPerCard: 10 };
      b.approvalChain ||= [];
      b.slaRules ||= [];
      b.incident ||= { active: false, severity: 'SEV-3', timeline: [] };
      b.embeds ||= [];
      b.auditChain ||= [];
      b.externalCalendars ||= [];
      b.calendarPushUrl ||= '';
      b.calendarPushToken ||= '';
      b.lists.forEach((l) => {
        l.cards ||= [];
        l.wipLimit ||= 0;
        l.cards.forEach((c) => {
          c.labels ||= [];
          c.members ||= [];
          c.checklist ||= [];
          c.comments ||= [];
          c.attachments ||= [];
          c.activity ||= [];
          c.fieldValues ||= {};
          c.time ||= { estimate: 0, entries: [] };
          c.links ||= [];
          c.snoozedUntil ||= null;
          c.linkTypes ||= {};
          c.reactions ||= {};
          c.stickers ||= [];
          c.start ||= null;
          c.geo ||= null;
          c.x = (typeof c.x === 'number') ? c.x : null;
          c.y = (typeof c.y === 'number') ? c.y : null;
          c.type ||= '';
          c.priority ||= '';
          c.doneAt ||= null;
          if (!Array.isArray(c.votes)) c.votes = [];
          c.resolved ||= false;
          c.assignee ||= null;
          c.approvals ||= [];
          c.parentId ||= null;
          c.sprintId ||= null;
          c.crdt ||= null;
          c.points ||= 0;
          c.embeds ||= [];
          (c.attachments || []).forEach((a) => { if (a.syncPending == null) a.syncPending = false; });
        });
      });
    });
    return data;
  }

  // Last-writer-wins at board/card granularity. Concurrent edits to different
  // cards survive a remote update instead of replacing the whole document.
  function mergeStates(local, remote) {
    if (!remote || !Array.isArray(remote.boards)) return local;
    const merged = normalizeState(JSON.parse(JSON.stringify(local || { boards: [] })));
    const byId = new Map(merged.boards.map((b) => [b.id, b]));
    remote.boards.forEach((rb) => {
      if (!rb || !rb.id) return;
      const lb = byId.get(rb.id);
      if (!lb) {
        const added = normalizeState({ boards: [rb] });
        if (added) merged.boards.push(added.boards[0]);
        return;
      }
      if ((rb.lastSeen || 0) >= (lb.lastSeen || 0)) {
        lb.title = rb.title ?? lb.title;
        lb.bg = rb.bg ?? lb.bg;
        lb.starred = rb.starred ?? lb.starred;
        lb.labels = rb.labels || lb.labels;
        lb.members = rb.members || lb.members;
        lb.fields = rb.fields || lb.fields;
        lb.templates = rb.templates || lb.templates;
        lb.checklistTemplates = rb.checklistTemplates || lb.checklistTemplates;
        lb.bgImageKey = rb.bgImageKey ?? lb.bgImageKey;
        lb.rules = rb.rules || lb.rules;
        lb.auditChain = rb.auditChain || lb.auditChain;
        lb.externalCalendars = rb.externalCalendars || lb.externalCalendars;
        lb.calendarPushUrl = rb.calendarPushUrl ?? lb.calendarPushUrl;
        lb.calendarPushToken = rb.calendarPushToken ?? lb.calendarPushToken;
        lb.lastSeen = rb.lastSeen || lb.lastSeen;
      }
      const lists = new Map(lb.lists.map((l) => [l.id, l]));
      (rb.lists || []).forEach((rl) => {
        if (!rl || !rl.id) return;
        const ll = lists.get(rl.id);
        if (!ll) {
          lb.lists.push(rl);
          return;
        }
        ll.title = rl.title ?? ll.title;
        ll.archived = rl.archived;
        ll.wipLimit = rl.wipLimit ?? ll.wipLimit;
        const cards = new Map(ll.cards.map((c) => [c.id, c]));
        (rl.cards || []).forEach((rc) => {
          if (!rc || !rc.id) return;
          const lc = cards.get(rc.id);
          if (!lc) ll.cards.push(rc);
          else if ((rc.updatedAt || 0) > (lc.updatedAt || 0)) {
            ll.cards[ll.cards.indexOf(lc)] = rc;
          }
          if (lc && (lc.updatedAt || 0) !== (rc.updatedAt || 0) && !ui.conflicts.some((c) => c.cardId === rc.id)) {
            ui.conflicts.push({ cardId: rc.id, boardId: rb.id, title: rc.title, local: lc, remote: rc });
          }
        });
      });
      const acts = new Map([...(lb.activity || []), ...(rb.activity || [])].map((a) => [a.id, a]));
      lb.activity = [...acts.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 120);
    });
    return merged;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return normalizeState(JSON.parse(raw));
    } catch (err) {
      console.warn('Could not load saved boards', err);
      return null;
    }
  }

  let state = loadState() || makeSeed();

  const ui = {
    workspaceId: state.workspaces?.[0]?.id || null,
    view: 'home',
    boardId: null,
    q: '',
    filters: { labels: [], members: [], due: '', priority: '', type: '', fields: {}, connected: '' },
    theme: 'light',
    highContrast: (function () { try { return localStorage.getItem('flowboard.highContrast') === '1'; } catch (err) { return false; } })(),
    modal: null,
    selection: new Set(),
    savedViewId: null,
    pulseOpen: false,
    todayCursor: null,
    todayFilters: { labels: [], members: [], priority: '' },
    tableSort: { key: 'manual', dir: 'asc' },
    tableGroup: '',
    tableHidden: [],
    pendingTemplate: null,
    viewMode: 'board',
    workShowDone: false,
    calendarMonth: null,
    swimlane: null,
    canvasPan: { x: 0, y: 0 },
    canvasZoom: 1,
    descPreview: false,
    expandedLists: new Set(),
    listPages: {},
    presentation: false,
    online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    embed: typeof location !== 'undefined' ? new URLSearchParams(location.search).has('embed') : false,
    publicShare: false,
    flags: {},
    pendingSync: false,
    tvList: 0,
    editingComment: null,
    conflicts: [],
    commentReply: null,
    screenReaderMode: false,
    server: { url: '', token: '', user: null, connected: false, source: null, presence: [] },
    remoteCursors: new Map(),
    remoteFocus: {},
    remoteTyping: {},
    supabase: 'off',
    supabasePresence: [],
    supabaseRealtime: 'off',
  };

  try {
    ui.theme = localStorage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    ui.pendingSync = localStorage.getItem(SYNC_FLAG) === '1';
    const lastBoard = localStorage.getItem(LAST_BOARD_KEY);
    if (lastBoard && state.boards.some((b) => b.id === lastBoard)) {
      ui.boardId = lastBoard;
      ui.view = 'board';
    }
  } catch (err) {
    /* storage may be unavailable */
  }

  let saveTimer = null;
  let channel = null;
  try {
    channel = new BroadcastChannel('flowboard-sync');
  } catch (err) {
    channel = null;
  }

  /* Undo/redo keeps serialized snapshots rather than object references, so a
     snapshot can never be mutated by later edits. */
  let deferredInstallPrompt = null;

  const HISTORY_LIMIT = 40;
  const undoStack = [];
  const redoStack = [];
  let historyCurrent = JSON.stringify(state);

  function refreshHistoryButtons() {
    const undoBtn = $('[data-action="undo"]');
    const redoBtn = $('[data-action="redo"]');
    if (undoBtn) undoBtn.disabled = !undoStack.length;
    if (redoBtn) redoBtn.disabled = !redoStack.length;
  }

  function persistNow(json = JSON.stringify(state)) {
    try {
      localStorage.setItem(STORAGE_KEY, json);
    } catch (err) {
      toast('Storage is full — remove a large attachment or export a backup.');
      console.error(err);
    }
    if (channel) {
      try {
        channel.postMessage('sync');
      } catch (err) {
        /* ignore */
      }
    }
    if (!navigator.onLine) {
      markDirty();
    } else if (ui.server.connected && ui.server.token && ui.server.user?.role !== 'viewer') {
      fetch(`${ui.server.url}/api/state?token=${encodeURIComponent(ui.server.token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: JSON.parse(json) }),
      }).then((res) => {
        if (res.ok) clearDirty();
        else markDirty();
      }).catch(() => markDirty());
    }
  }

  function markDirty() {
    if (ui.pendingSync) return;
    ui.pendingSync = true;
    try { localStorage.setItem(SYNC_FLAG, '1'); } catch (err) { /* ignore */ }
    renderSyncBadge();
  }

  function clearDirty() {
    if (!ui.pendingSync) return;
    ui.pendingSync = false;
    try { localStorage.removeItem(SYNC_FLAG); } catch (err) { /* ignore */ }
    renderSyncBadge();
  }

  async function flushSync() {
    if (!ui.server.connected || !ui.server.token || !navigator.onLine) return false;
    try {
      // Upload binary attachments first so metadata always has a backing blob.
      for (const board of state.boards) {
        for (const list of board.lists) {
          for (const card of list.cards) {
            for (const att of card.attachments || []) {
              if (!att.syncPending && !ui.pendingSync) continue;
              const blob = await idbGet(att.blobKey || att.id);
              if (!blob) continue;
              const put = await fetch(`${ui.server.url}/api/blobs/${encodeURIComponent(att.blobKey || att.id)}?token=${encodeURIComponent(ui.server.token)}`, {
                method: 'PUT', headers: { 'Content-Type': att.type || 'application/octet-stream' }, body: blob,
              });
              if (put.ok) att.syncPending = false;
            }
          }
        }
      }
      if (!ui.pendingSync) {
        clearDirty();
        return true;
      }
      const res = await fetch(`${ui.server.url}/api/state?token=${encodeURIComponent(ui.server.token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      });
      if (!res.ok) return false;
      const remote = await fetch(`${ui.server.url}/api/state?token=${encodeURIComponent(ui.server.token)}`);
      if (remote.ok) applyExternalState((await remote.json()).state);
      clearDirty();
      toast('Offline changes synced');
      return true;
    } catch (err) {
      return false;
    }
  }

  function save(message = '') {
    // Capture history synchronously so Undo is armed immediately, even if the
    // user clicks it before the debounced persistence timer fires.
    state.version = STATE_VERSION;
    const json = JSON.stringify(state);
    if (json !== historyCurrent) {
      undoStack.push(historyCurrent);
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      redoStack.length = 0;
      historyCurrent = json;
      refreshHistoryButtons();
      if (message) toast(message, { action: 'Undo', onAction: undo, duration: 6000 });
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persistNow(json), 60);
    if (typeof supabasePush === 'function') supabasePush();
  }

  function undo() {
    if (!undoStack.length) return false;
    redoStack.push(historyCurrent);
    historyCurrent = undoStack.pop();
    state = JSON.parse(historyCurrent);
    persistNow(historyCurrent);
    refreshHistoryButtons();
    render();
    if (ui.modal) renderModal();
    toast('Change undone', { action: 'Redo', onAction: redo, duration: 4000 });
    return true;
  }

  function redo() {
    if (!redoStack.length) return false;
    undoStack.push(historyCurrent);
    historyCurrent = redoStack.pop();
    state = JSON.parse(historyCurrent);
    persistNow(historyCurrent);
    refreshHistoryButtons();
    render();
    if (ui.modal) renderModal();
    toast('Change redone', { action: 'Undo', onAction: undo, duration: 4000 });
    return true;
  }

  function activeBoard() {
    return state.boards.find((b) => b.id === ui.boardId) || null;
  }

  function getCard(board, cardId) {
    for (const list of board.lists) {
      const card = list.cards.find((c) => c.id === cardId);
      if (card) return { card, list };
    }
    return null;
  }

  function auditHash(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function logActivity(board, text, iconName = 'activity', target = '', cardId = '') {
    if (!board) return;
    const ts = Date.now();
    board.activity.unshift({ id: uid('a'), ts, icon: iconName, text, target, cardId });
    if (board.activity.length > 120) board.activity.length = 120;
    if (!Array.isArray(board.auditChain)) board.auditChain = [];
    const prev = board.auditChain.length ? board.auditChain[board.auditChain.length - 1].hash : 'GENESIS';
    const entry = { ts, action: iconName, detail: text, prevHash: prev };
    entry.hash = auditHash(`${prev}|${ts}|${iconName}|${text}`);
    board.auditChain.push(entry);
    if (board.auditChain.length > 500) board.auditChain = board.auditChain.slice(-500);
    if (typeof supabaseAudit === 'function') supabaseAudit(iconName, text, board.id);
  }

  function logCard(card, text, iconName = 'activity') {
    if (!card) return;
    if (!Array.isArray(card.activity)) card.activity = [];
    card.activity.unshift({ id: uid('ca'), ts: Date.now(), icon: iconName, text });
    if (card.activity.length > 60) card.activity.length = 60;
  }

  /* ------------------------------ attachment storage ------------------------------ */
  const BLOB_DB = 'flowboard';
  let dbPromise = null;

  function idb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(BLOB_DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore('attachments');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function idbPut(id, blob, localOnly = false) {
    const db = await idb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('attachments', 'readwrite');
      tx.objectStore('attachments').put(blob, id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    if (!localOnly && typeof supabaseUploadBlob === 'function') supabaseUploadBlob(id, blob);
    if (!localOnly && typeof makeThumbBlob === 'function' && String(blob.type || '').startsWith('image/') && !String(id).endsWith(':thumb')) {
      makeThumbBlob(blob).then(async (thumb) => {
        if (!thumb) return;
        await idbPut(`${id}:thumb`, thumb, true);
        if (typeof supabaseUploadBlob === 'function') supabaseUploadBlob(`${id}.thumb`, thumb);
      }).catch(() => {});
    }
  }

  async function idbGet(id) {
    const db = await idb();
    return new Promise((resolve, reject) => {
      const req = db.transaction('attachments').objectStore('attachments').get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(id) {
    const db = await idb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('attachments', 'readwrite');
      tx.objectStore('attachments').delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  const blobUrls = new Map();
  async function blobUrl(key, wantThumb = false) {
    if (!key) return '';
    const cacheKey = wantThumb ? `${key}:thumb` : key;
    if (blobUrls.has(cacheKey)) return blobUrls.get(cacheKey);
    try {
      let blob = await idbGet(wantThumb ? `${key}:thumb` : key);
      if (!blob && ui.server.connected && ui.server.token) {
        const res = await fetch(`${ui.server.url}/api/blobs/${encodeURIComponent(key)}?token=${encodeURIComponent(ui.server.token)}`);
        if (res.ok) {
          blob = await res.blob();
          await idbPut(key, blob, true);
        }
      }
      if (!blob && typeof supabaseDownloadBlob === 'function') {
        blob = await supabaseDownloadBlob(key, wantThumb);
        if (blob) await idbPut(wantThumb ? `${key}:thumb` : key, blob, true);
      }
      if (!blob && wantThumb) return blobUrl(key, false);
      if (!blob) return '';
      const url = URL.createObjectURL(blob);
      blobUrls.set(cacheKey, url);
      return url;
    } catch (err) {
      return '';
    }
  }

  async function hydrateBlobs(root = document) {
    const nodes = [...root.querySelectorAll('[data-blob-key]')];
    await Promise.all(
      nodes.map(async (el) => {
        const url = await blobUrl(el.dataset.blobKey, !!el.dataset.blobThumb);
        if (!url) return;
        if (el.dataset.blobRole === 'bg') el.style.backgroundImage = `url("${url}")`;
        else if (el.tagName === 'A') el.href = url;
        else el.src = url;
        el.removeAttribute('data-blob-key');
        el.removeAttribute('data-blob-thumb');
      })
    );
  }

  async function migrateAttachments() {
    if (typeof indexedDB === 'undefined') return;
    let changed = false;
    for (const board of state.boards) {
      for (const list of board.lists) {
        for (const card of list.cards) {
          for (const att of card.attachments || []) {
            if (!att.data || att.blobKey) continue;
            try {
              const blob = await (await fetch(att.data)).blob();
              await idbPut(att.id, blob);
              att.blobKey = att.id;
              delete att.data;
              changed = true;
            } catch (err) {
              /* keep the inline data URL if the browser cannot migrate it */
            }
          }
        }
      }
    }
    if (changed) save();
  }

  function loadSettings() {
    try {
      return {
        theme: JSON.parse(localStorage.getItem('flowboard.settings') || '{}'),
        ai: JSON.parse(localStorage.getItem('flowboard.ai') || '{}'),
      };
    } catch (err) {
      return { theme: {}, ai: {} };
    }
  }

  function postCrdt(card, docKey = 'desc') {
    const doc = crdtDocs.get(crdtKey(card, docKey));
    if (!doc || !ui.server.connected || !ui.server.token) return;
    fetch(`${ui.server.url}/api/crdt?token=${encodeURIComponent(ui.server.token)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boardId: ui.boardId, cardId: card.id, docKey, update: crdtSnapshot(card, docKey) }),
    }).catch(() => {});
  }

  function postCollab(kind, cardId) {
    if (!ui.server.connected || !ui.server.token) return;
    fetch(`${ui.server.url}/api/${kind}?token=${encodeURIComponent(ui.server.token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boardId: ui.boardId, cardId }),
    }).catch(() => {});
  }

  function applyThemeSettings() {
    const s = loadSettings().theme;
    const root = document.documentElement;
    root.style.setProperty('--accent', s.accent || '');
    root.style.setProperty('--radius', s.radius ? `${s.radius}px` : '');
    ui.screenReaderMode = !!s.screenReader;
    document.body.classList.toggle('sr-mode', ui.screenReaderMode);
    document.body.classList.toggle('ambient', !!s.ambient);
    ['aurora', 'forest', 'sunset', 'ocean'].forEach((p) => document.body.classList.toggle(`palette-${p}`, s.palette === p));
  }

  async function aiComplete(prompt) {
    const { ai } = loadSettings();
    if (!ai.key || !ai.endpoint) return null;
    try {
      const res = await fetch(`${ai.endpoint.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.key}` },
        body: JSON.stringify({
          model: ai.model || 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.4,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.choices?.[0]?.message?.content?.trim() || null;
    } catch (err) {
      return null;
    }
  }

  function evaluateFormula(expr, card, board) {
    const vars = {
      points: card.points || 0,
      estimate: card.time?.estimate || 0,
      logged: Math.round(cardTimeTotal(card) / 3600000 * 100) / 100,
      checklist: (card.checklist || []).length ? Math.round(card.checklist.filter((i) => i.done).length / card.checklist.length * 100) : 0,
      comments: (card.comments || []).length,
      labels: (card.labels || []).length,
      days: card.due ? Math.round((startOfDay(card.due) - todayStart()) / DAY) : 0,
      age: Math.round((Date.now() - (card.createdAt || Date.now())) / DAY),
    };
    try {
      const clean = String(expr || '').replace(/\{(\w+)\}/g, (m, key) => (key in vars ? String(vars[key]) : '0'));
      if (!/^[\d\s+\-*/().%]+$/.test(clean)) return null;
      const value = Function(`"use strict"; return (${clean});`)();
      return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
    } catch (err) {
      return null;
    }
  }

  function detectAnomalies(board) {
    const lists = visibleLists(board);
    const counts = lists.map((l) => visibleCards(l).length);
    const avg = counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : 0;
    const out = [];
    lists.forEach((l, i) => {
      if (avg > 0 && counts[i] > avg * 3) out.push(`${l.title} has ${counts[i]} cards — 3× the average list.`);
    });
    board.lists.flatMap((l) => l.cards).filter((c) => !c.archived).forEach((c) => {
      const last = c.activity?.[0]?.ts || c.updatedAt || 0;
      if (Date.now() - last > 30 * DAY) out.push(`“${c.title}” has been inactive for 30+ days.`);
    });
    return out;
  }

  function predictDue(board, card) {
    const done = board.lists.flatMap((l) => l.cards).flatMap((c) => (c.activity || []).filter((a) => /done|complete/i.test(a.text)).map((a) => ({
      days: Math.max(0, (a.ts - (c.createdAt || a.ts)) / DAY),
    }))).filter((d) => d.days > 0 && d.days < 90);
    const avg = done.length ? done.reduce((n, d) => n + d.days, 0) / done.length : 7;
    const days = Math.max(1, Math.round(avg));
    return startOfDay(Date.now() + days * DAY) + 12 * 3600000;
  }

  function cardRisk(board, card) {
    let score = 0;
    const reasons = [];
    if (card.due && dueState(card) === 'overdue') { score += 40; reasons.push('overdue'); }
    else if (card.due && ['today', 'soon'].includes(dueState(card))) { score += 15; reasons.push('due soon'); }
    if (!card.due) { score += 10; reasons.push('no due date'); }
    const last = card.activity?.[0]?.ts || card.updatedAt || 0;
    if (Date.now() - last > 7 * DAY) { score += 20; reasons.push('stale'); }
    if (isCardBlocked(board, card).length) { score += 25; reasons.push('blocked'); }
    if (board.approvalRequired && !(card.approvals || []).length) { score += 10; reasons.push('unapproved'); }
    if ((card.checklist || []).some((i) => !i.done)) { score += 10; reasons.push('open checklist'); }
    return { score: Math.min(100, score), reasons };
  }

  function boardHealth(board) {
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    if (!cards.length) return 100;
    const avg = cards.reduce((n, c) => n + cardRisk(board, c).score, 0) / cards.length;
    return Math.max(0, Math.min(100, Math.round(100 - avg * 0.6)));
  }

  function findCardById(stateObj, id) {
    for (const board of stateObj.boards) {
      for (const list of board.lists) {
        const card = list.cards.find((c) => c.id === id);
        if (card) return { board, list, card };
      }
    }
    return null;
  }

  /* Rebuild a card for another board: labels and members are matched by name,
     missing labels are created on the destination, and board-scoped data
     (links, approvals, votes, sprint, parent) is cleared. */
  function retargetCard(card, sourceBoard, targetBoard, options = {}) {
    const keepIds = !!options.keepIds;
    const clone = JSON.parse(JSON.stringify(card));
    targetBoard.labels ||= [];
    targetBoard.members ||= [];
    if (!keepIds) {
      const now = Date.now();
      clone.id = uid('c');
      clone.checklist = (clone.checklist || []).map((i) => ({ ...i, id: uid('chk'), cardId: null }));
      clone.attachments = (clone.attachments || []).map((a) => ({ ...a, id: uid('att') }));
      clone.comments = (clone.comments || []).map((c) => ({ ...c, id: uid('cm'), parentId: null, reactions: {} }));
      clone.time = {
        estimate: clone.time?.estimate || 0,
        entries: (clone.time?.entries || []).map((e) => ({ ...e, id: uid('te') })),
      };
      clone.activity = [];
      clone.createdAt = now;
      clone.updatedAt = now;
      clone.crdt = null;
    }
    clone.labels = (clone.labels || [])
      .map((id) => {
        const source = (sourceBoard?.labels || []).find((l) => l.id === id);
        if (!source) return null;
        let target = targetBoard.labels.find((l) => l.name.toLowerCase() === source.name.toLowerCase());
        if (!target) {
          target = { ...source, id: uid('lab') };
          targetBoard.labels.push(target);
        }
        return target.id;
      })
      .filter(Boolean);
    const memberFor = (id) => {
      const source = (sourceBoard?.members || []).find((m) => m.id === id);
      return source ? targetBoard.members.find((m) => m.name === source.name)?.id || null : null;
    };
    clone.members = (clone.members || []).map(memberFor).filter(Boolean);
    clone.assignee = clone.assignee ? memberFor(clone.assignee) : null;
    clone.parentId = null;
    clone.sprintId = null;
    clone.snoozedUntil = null;
    clone.watching = false;
    clone.links = [];
    clone.linkTypes = {};
    clone.approvals = [];
    clone.votes = [];
    clone.reactions = {};
    clone.fieldValues = {};
    delete clone.archived;
    return clone;
  }

  function blockersOf(board, card) {
    return (card.links || [])
      .filter((id) => (card.linkTypes || {})[id] === 'blocked-by')
      .map((id) => board.lists.flatMap((l) => l.cards).find((c) => c.id === id))
      .filter(Boolean);
  }

  function isCardBlocked(board, card) {
    const doneList = board.lists.find((l) => /done|complete|published/i.test(l.title) && !l.archived);
    return blockersOf(board, card).filter((b) => !doneList?.cards.includes(b));
  }

  function subcardStats(board, card) {
    const subs = board.lists.flatMap((l) => l.cards).filter((c) => c.parentId === card.id);
    const steps = subs.reduce((n, c) => n + (c.checklist?.length || 0), 0);
    const done = subs.reduce((n, c) => n + (c.checklist || []).filter((i) => i.done).length, 0);
    return { subs, steps, done, pct: steps ? Math.round((done / steps) * 100) : 0 };
  }

  function runScheduledRules() {
    const today = toISODate(Date.now());
    const weekday = new Date().toLocaleDateString(undefined, { weekday: 'long' }).toLowerCase();
    let changed = false;
    state.boards.forEach((board) => {
      (board.rules || []).forEach((rule) => {
        if (rule.trigger !== 'schedule' || rule.lastRun === today) return;
        if (String(rule.targetId).toLowerCase() !== weekday) return;
        runRules(board, { type: 'scheduled', ruleId: rule.id });
        rule.lastRun = today;
        changed = true;
      });
    });
    if (changed) save();
  }

  function trashItem(type, data) {
    state.trash ||= [];
    state.trash.push({ id: uid('trash'), type, data, deletedAt: Date.now() });
    if (state.trash.length > 200) state.trash.shift();
  }

  function purgeExpiredTrash() {
    if (state.legalHold) return;
    const days = state.retentionDays || 30;
    state.trash = (state.trash || []).filter((t) => Date.now() - t.deletedAt < days * DAY);
  }

  function recordSnapshots() {
    const today = toISODate(Date.now());
    state.boards.forEach((board) => {
      board.history ||= [];
      const doneList = board.lists.find((l) => /done|complete|published/i.test(l.title) && !l.archived);
      const entry = {
        date: today,
        total: boardCardCount(board),
        done: doneList ? visibleCards(doneList).length : 0,
      };
      const existing = board.history.find((h) => h.date === today);
      if (existing) Object.assign(existing, entry);
      else board.history.push(entry);
      if (board.history.length > 90) board.history.shift();
    });
    save();
  }

  function applyViewFromHash() {
    try {
      const raw = location.hash.match(/view=([^&]+)/)?.[1];
      if (!raw) return;
      const view = JSON.parse(decodeURIComponent(raw));
      const simple = typeof view === 'string' ? view : view.view;
      if (['work', 'today', 'home', 'portfolio'].includes(simple)) {
        ui.view = simple;
        ui.boardId = null;
        ui.q = '';
        ui.selection?.clear();
        ui.filters = { labels: [], members: [], due: '', priority: '', type: '', fields: {}, connected: '' };
        return;
      }
      const board = state.boards.find((b) => b.id === view.board);
      if (!board) return;
      ui.boardId = board.id;
      ui.view = 'board';
      ui.filters = { labels: [], members: [], due: '', fields: {}, connected: '', ...(view.filters || {}) };
      ui.viewMode = ['board', 'calendar', 'table', 'timeline', 'map', 'photos', 'tv'].includes(view.viewMode) ? view.viewMode : 'board';
      ui.swimlane = view.swimlane || null;
      ui.tableSort = view.tableSort ? { key: view.tableSort.key || 'manual', dir: view.tableSort.dir === 'desc' ? 'desc' : 'asc' } : { key: 'manual', dir: 'asc' };
      ui.tableGroup = view.tableGroup || '';
      ui.tableHidden = Array.isArray(view.tableHidden) ? [...view.tableHidden] : [];
    } catch (err) {
      /* ignore malformed links */
    }
  }

  /* ------------------------------ reminders ------------------------------ */
  function checkReminders() {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const today = toISODate(Date.now());
    state.boards.forEach((board) => {
      board.lists.forEach((list) => {
        list.cards.forEach((card) => {
          if (!card.remind || !card.due || card.dueDone || card.archived || card.remindedOn === today) return;
          if (startOfDay(card.due) > todayStart() + DAY) return;
          card.remindedOn = today;
          const payload = {
            type: 'notify',
            title: 'Flowboard reminder',
            body: `${card.title} is ${dueState(card) === 'overdue' ? 'overdue' : `due ${fmtDue(card.due).toLowerCase()}`} · ${board.title}`,
            tag: card.id,
          };
          try {
            if (navigator.serviceWorker?.controller) navigator.serviceWorker.controller.postMessage(payload);
            else if (typeof Notification !== 'undefined') new Notification(payload.title, { body: payload.body, tag: payload.tag });
          } catch (err) {
            /* notifications can be blocked by the browser */
          }
          if (ui.server.connected && ui.server.token) {
            fetch(`${ui.server.url}/api/push/send?token=${encodeURIComponent(ui.server.token)}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            }).catch(() => {});
            fetch(`${ui.server.url}/api/notify/whatsapp?token=${encodeURIComponent(ui.server.token)}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ body: `${payload.title}: ${payload.body}` }),
            }).catch(() => {});
          }
          logActivity(board, `Reminder sent for “${card.title}”`, 'bell');
        });
      });
    });
    save();
  }

  /* ------------------------------ automation ------------------------------ */
  function runRules(board, event) {
    if (!board || !Array.isArray(board.rules)) return;
    board.rules.forEach((rule) => {
      const matches =
        (rule.trigger === 'created' && event.type === 'card-created' && event.list?.id === rule.targetId) ||
        (rule.trigger === 'moved' && event.type === 'card-moved' && event.to?.id === rule.targetId) ||
        (rule.trigger === 'label' && event.type === 'label-added' && event.label?.id === rule.targetId) ||
        (rule.trigger === 'schedule' && event.type === 'scheduled' && (!event.ruleId || rule.id === event.ruleId));
      if (!matches) return;
      const card = event.card;
      if (!card && rule.action !== 'create-card') return;
      switch (rule.action) {
        case 'label': {
          const label = board.labels.find((l) => l.id === rule.actionId);
          if (label && !card.labels.includes(label.id)) {
            card.labels.push(label.id);
            logCard(card, `Automation added label “${label.name}”`, 'activity');
          }
          break;
        }
        case 'move': {
          const target = board.lists.find((l) => l.id === rule.actionId);
          const source = board.lists.find((l) => l.cards.some((c) => c.id === card.id));
          if (target && source && source.id !== target.id) {
            source.cards = source.cards.filter((c) => c.id !== card.id);
            target.cards.push(card);
            logCard(card, `Automation moved this card to ${target.title}`, 'activity');
          }
          break;
        }
        case 'due-done':
          card.dueDone = true;
          logCard(card, 'Automation marked the due date complete', 'check');
          break;
        case 'archive':
          card.archived = true;
          logCard(card, 'Automation archived this card', 'archive');
          break;
        case 'due-offset':
          card.due = Date.now() + Number(rule.value || 0) * DAY;
          logCard(card, `Automation set the due date ${rule.value} days out`, 'calendar');
          break;
        case 'create-card': {
          const list = board.lists.find((l) => l.id === rule.actionId);
          if (list) {
            const now = Date.now();
            list.cards.push({
              id: uid('c'), title: rule.value || 'Scheduled card', desc: '', labels: [], due: null, dueDone: false,
              members: [], checklist: [], comments: [], attachments: [], activity: [], fieldValues: {},
              time: { estimate: 0, entries: [] }, links: [], votes: [], reactions: {}, approvals: [],
              parentId: null, sprintId: null, snoozedUntil: null, crdt: null, cover: null, createdAt: now, updatedAt: now,
            });
            logActivity(board, `Automation created “${rule.value || 'Scheduled card'}”`, 'plus');
          }
          break;
        }
      }
    });
  }

  /* ------------------------------ filters ------------------------------ */
  const visibleBoards = () => state.boards.filter((b) => !b.archived && (!ui.workspaceId || b.workspaceId === ui.workspaceId));
  const visibleLists = (board) => board.lists.filter((l) => !l.archived);
  const isSnoozed = (card) => !!card.snoozedUntil && card.snoozedUntil > Date.now();
  const visibleCards = (list) => list.cards.filter((c) => !c.archived && !isSnoozed(c));
  const boardCardCount = (board) => visibleLists(board).reduce((n, l) => n + visibleCards(l).length, 0);
  const archivedCount = (board) =>
    board.lists.filter((l) => l.archived).length +
    board.lists.reduce((n, l) => n + l.cards.filter((c) => c.archived).length, 0);

  function activeFilterCount() {
    const f = ui.filters;
    return f.labels.length + f.members.length + (f.due ? 1 : 0) + (f.priority ? 1 : 0) + (f.type ? 1 : 0) + (f.connected ? 1 : 0) + Object.values(f.fields || {}).filter((v) => String(v ?? '').trim()).length;
  }

  let searchIndex = new Map();

  function rebuildSearchIndex() {
    searchIndex = new Map();
    state.boards.forEach((board) => {
      board.lists.forEach((list) => {
        list.cards.forEach((card) => {
          const text = [
            card.title, card.desc,
            ...(card.checklist || []).map((i) => i.text),
            ...(card.comments || []).map((c) => c.text),
            ...(card.labels || []).map((id) => board.labels.find((l) => l.id === id)?.name || ''),
            ...(card.members || []).map((id) => board.members.find((m) => m.id === id)?.name || ''),
            ...(card.stickers || []),
            card.geo?.label || '',
          ].join(' ').toLowerCase();
          searchIndex.set(card.id, text);
        });
      });
    });
  }

  function cardMatches(board, card) {
    if (card.archived || isSnoozed(card)) return false;
    const q = ui.q.trim().toLowerCase();
    if (q) {
      if (!(searchIndex.get(card.id) || '').includes(q)) return false;
      const labelNames = card.labels.map((id) => board.labels.find((l) => l.id === id)?.name || '');
      const memberNames = card.members.map((id) => board.members.find((m) => m.id === id)?.name || '');
      const haystack = [
        card.title,
        card.desc,
        ...card.checklist.map((i) => i.text),
        ...card.comments.map((c) => c.text),
        ...labelNames,
        ...memberNames,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    const f = ui.filters;
    if (f.labels.length && !card.labels.some((id) => f.labels.includes(id))) return false;
    if (f.members.length && !card.members.some((id) => f.members.includes(id))) return false;
    if (f.priority && card.priority !== f.priority) return false;
    if (f.type && card.type !== f.type) return false;
    if (f.connected) {
      const anchor = findCardById(state, f.connected)?.card;
      if (anchor) {
        if (card.id === f.connected) return false;
        const connected =
          (card.links || []).includes(f.connected) ||
          card.parentId === f.connected ||
          card.id === anchor.parentId;
        if (!connected) return false;
      }
    }
    if (f.due) {
      if (!card.due) return false;
      if (f.due === 'overdue' && (card.dueDone || startOfDay(card.due) >= todayStart())) return false;
      if (f.due === 'week' && (card.dueDone || startOfDay(card.due) > todayStart() + 7 * DAY)) return false;
      if (f.due === 'none') return false;
    }
    for (const [id, wanted] of Object.entries(f.fields || {})) {
      if (!String(wanted ?? '').trim()) continue;
      const actual = card.fieldValues?.[id] ?? '';
      if (!String(actual).toLowerCase().includes(String(wanted).toLowerCase())) return false;
    }
    return true;
  }

  function filterChips(board) {
    const f = ui.filters;
    const chips = [];
    f.labels.forEach((id) => {
      const label = board.labels.find((l) => l.id === id);
      if (label) {
        chips.push(
          `<button class="filter-chip" data-action="remove-filter" data-kind="label" data-id="${label.id}"><span class="dot" style="background:${label.color}"></span>${esc(label.name)}${icon('x')}</button>`
        );
      }
    });
    f.members.forEach((id) => {
      const member = board.members.find((m) => m.id === id);
      if (member) {
        chips.push(
          `<button class="filter-chip" data-action="remove-filter" data-kind="member" data-id="${member.id}">${esc(member.name)}${icon('x')}</button>`
        );
      }
    });
    if (f.due) {
      const names = { overdue: 'Overdue', week: 'Due this week' };
      chips.push(
        `<button class="filter-chip" data-action="remove-filter" data-kind="due">${names[f.due] || 'Due'}${icon('x')}</button>`
      );
    }
    if (f.priority) {
      chips.push(`<button class="filter-chip" data-action="remove-filter" data-kind="priority">Priority: ${esc(f.priority)}${icon('x')}</button>`);
    }
    if (f.type) {
      chips.push(`<button class="filter-chip" data-action="remove-filter" data-kind="type">Type: ${esc(f.type)}${icon('x')}</button>`);
    }
    if (f.connected) {
      const anchor = findCardById(state, f.connected)?.card;
      chips.push(
        `<button class="filter-chip" data-action="remove-filter" data-kind="connected" title="Only cards connected to ${esc(anchor?.title || 'this card')}">${icon('link')}Connected: ${esc(anchor?.title || 'card')}${icon('x')}</button>`
      );
    }
    Object.entries(f.fields || {}).forEach(([id, value]) => {
      if (!String(value ?? '').trim()) return;
      const field = (board.fields || []).find((x) => x.id === id);
      chips.push(
        `<button class="filter-chip" data-action="remove-filter" data-kind="field" data-id="${id}">${esc(field?.name || 'Field')}: ${esc(value)}${icon('x')}</button>`
      );
    });
    if (!chips.length) return '';
    return `<div class="filter-bar">${chips.join('')}<button class="filter-clear" data-action="clear-filters">Clear all</button></div>`;
  }

  /* ------------------------------ Today filters ------------------------------ */
  function todayLabelOptions() {
    const seen = new Map();
    visibleBoards().forEach((board) => (board.labels || []).forEach((label) => {
      if (!seen.has(label.id)) seen.set(label.id, label);
    }));
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  function todayMemberOptions() {
    const seen = new Map();
    visibleBoards().forEach((board) => (board.members || []).forEach((member) => {
      if (!seen.has(member.id)) seen.set(member.id, member);
    }));
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  function todayFilterCount() {
    const f = ui.todayFilters;
    return f.labels.length + f.members.length + (f.priority ? 1 : 0);
  }

  function todayCardMatches(card) {
    const f = ui.todayFilters;
    if (f.labels.length && !card.labels.some((id) => f.labels.includes(id))) return false;
    if (f.members.length && !(card.members || []).some((id) => f.members.includes(id))) return false;
    if (f.priority && card.priority !== f.priority) return false;
    return true;
  }

  function todayFilterChips() {
    const f = ui.todayFilters;
    const labels = todayLabelOptions();
    const members = todayMemberOptions();
    const chips = [];
    f.labels.forEach((id) => {
      const label = labels.find((item) => item.id === id);
      if (!label) return;
      chips.push(
        `<button class="filter-chip" data-action="remove-today-filter" data-kind="label" data-id="${label.id}"><span class="dot" style="background:${label.color}"></span>${esc(label.name)}${icon('x')}</button>`
      );
    });
    f.members.forEach((id) => {
      const member = members.find((item) => item.id === id);
      if (!member) return;
      chips.push(`<button class="filter-chip" data-action="remove-today-filter" data-kind="member" data-id="${member.id}">${esc(member.name)}${icon('x')}</button>`);
    });
    if (f.priority) {
      const meta = CARD_PRIORITY_META[f.priority];
      chips.push(`<button class="filter-chip" data-action="remove-today-filter" data-kind="priority">Priority: ${esc(meta?.label || f.priority)}${icon('x')}</button>`);
    }
    if (!chips.length) return '';
    return `<div class="filter-bar today-filter-bar">${chips.join('')}<button class="filter-clear" data-action="clear-today-filters">Clear all</button></div>`;
  }

  function resetTodayFilters() {
    ui.todayFilters = { labels: [], members: [], priority: '' };
  }

  /* ------------------------------ table views ------------------------------ */
  function tableAllColumns(board) {
    return [
      { key: 'title', label: 'Card', locked: true },
      { key: 'list', label: 'List' },
      { key: 'labels', label: 'Labels' },
      { key: 'due', label: 'Due' },
      { key: 'members', label: 'Members' },
      { key: 'priority', label: 'Priority' },
      { key: 'checklist', label: 'Checklist' },
      ...(board.fields || []).map((field) => ({ key: `field:${field.id}`, label: field.name, field })),
    ];
  }

  function tableVisibleColumns(board) {
    const hidden = ui.tableHidden || [];
    return tableAllColumns(board).filter((column) => column.locked || !hidden.includes(column.key));
  }

  function rollupRelated(card, field) {
    const cfg = field.rollup || {};
    let related = [];
    if (cfg.include === 'subcards') {
      state.boards.forEach((board) => {
        board.lists.forEach((list) => {
          list.cards.forEach((item) => {
            if (!item.archived && item.parentId === card.id) related.push({ board, list, card: item });
          });
        });
      });
    } else {
      related = (card.links || []).map((id) => findCardById(state, id)).filter(Boolean);
      if (cfg.relation) {
        related = related.filter((item) => (card.linkTypes?.[item.card.id] || 'relates') === cfg.relation);
      }
    }
    return related.filter((item) => !item.card.archived);
  }

  function rollupNumeric(card, field) {
    const cfg = field.rollup || {};
    const source = cfg.source || 'count';
    const related = rollupRelated(card, field);
    if (source === 'points') return related.reduce((n, item) => n + (Number(item.card.points) || 0), 0);
    if (source === 'logged') return related.reduce((n, item) => n + cardTimeTotal(item.card), 0);
    if (source === 'due') {
      const dues = related.map((item) => item.card.due).filter(Boolean);
      return dues.length ? Math.min(...dues) : null;
    }
    if (source === 'checklist') {
      const items = related.reduce((n, item) => n + (item.card.checklist || []).length, 0);
      const done = related.reduce((n, item) => n + (item.card.checklist || []).filter((i) => i.done).length, 0);
      return items ? Math.round((done / items) * 100) : 0;
    }
    return related.length;
  }

  function rollupValue(card, field) {
    const value = rollupNumeric(card, field);
    const source = field.rollup?.source || 'count';
    if (value == null) return '—';
    if (source === 'checklist') return `${value}%`;
    if (source === 'logged') return fmtDuration(value);
    if (source === 'due') return fmtDue(value);
    return String(value);
  }

  function fieldDisplayValue(field, card, board) {
    if (!field) return '';
    if (field.type === 'formula') {
      const value = evaluateFormula(field.options?.[0] || field.name, card, board);
      return value == null || value === '' ? '' : String(value);
    }
    if (field.type === 'rollup') return rollupValue(card, field);
    const value = card.fieldValues?.[field.id];
    if (field.type === 'checkbox') return value ? 'Yes' : '';
    if (field.type === 'multi') return Array.isArray(value) ? value.join(', ') : '';
    if (field.type === 'date') return value ? fmtDue(value) : '';
    if (field.type === 'url') return value ? 'Link' : '';
    return value == null || value === '' ? '' : String(value);
  }

  function backlinksFor(cardId) {
    const out = [];
    state.boards.forEach((board) => {
      board.lists.forEach((list) => {
        list.cards.forEach((card) => {
          if (card.archived || !(card.links || []).includes(cardId)) return;
          out.push({ board, list, card, type: card.linkTypes?.[cardId] || 'relates' });
        });
      });
    });
    return out;
  }

  function applyBoardFilter() {
    const board = activeBoard();
    if (!board) return;
    const filtering = !!ui.q.trim() || activeFilterCount() > 0;
    $$('.list').forEach((listEl) => {
      const list = board.lists.find((l) => l.id === listEl.dataset.listId);
      if (!list) return;
      let visible = 0;
      $$('.card', listEl).forEach((cardEl) => {
        const card = list.cards.find((c) => c.id === cardEl.dataset.cardId);
        const show = card ? cardMatches(board, card) : true;
        cardEl.classList.toggle('is-filtered-out', !show);
        if (show) visible++;
      });
      const countEl = $('[data-count]', listEl);
      if (countEl) countEl.textContent = filtering ? `${visible}/${list.cards.length}` : String($$('.card', listEl).length);
      listEl.classList.toggle('no-match', filtering && visible === 0 && list.cards.length > 0);
    });
  }

  function groupWorkCards(cards, now = Date.now()) {
    const groups = { overdue: [], today: [], week: [], later: [], noDate: [], done: [] };
    cards.forEach((card) => {
      if (card.dueDone) groups.done.push(card);
      else if (!card.due) groups.noDate.push(card);
      else {
        const diff = startOfDay(card.due) - startOfDay(now);
        if (diff < 0) groups.overdue.push(card);
        else if (diff === 0) groups.today.push(card);
        else if (diff <= 7 * DAY) groups.week.push(card);
        else groups.later.push(card);
      }
    });
    Object.keys(groups).forEach((key) => groups[key].sort((a, b) => (a.due || Infinity) - (b.due || Infinity)));
    return groups;
  }

  function portfolioSummary(boards) {
    let cards = 0;
    let done = 0;
    let points = 0;
    let goals = 0;
    let sprints = 0;
    let due = 0;
    boards.forEach((board) => {
      const lists = visibleLists(board);
      const all = lists.flatMap((list) => visibleCards(list));
      cards += all.length;
      const doneList = lists.find((list) => /done|complete|published|shipped/i.test(list.title));
      done += doneList ? visibleCards(doneList).length : all.filter((card) => card.dueDone).length;
      points += all.reduce((n, card) => n + (Number(card.points) || 0), 0);
      goals += (board.goals || []).length;
      sprints += (board.sprints || []).filter((sprint) => sprint.active).length;
      due += all.filter((card) => card.due && !card.dueDone && card.due <= Date.now() + 7 * DAY).length;
    });
    return { boards: boards.length, cards, done, points, goals, sprints, due, pct: cards ? Math.round((done / cards) * 100) : 0 };
  }

  function applyWorkFilter() {
    const q = ui.q.trim().toLowerCase();
    $$('.work-row[data-search]').forEach((row) => {
      row.classList.toggle('is-filtered-out', !!q && !row.dataset.search.includes(q));
    });
    const empty = $('#workEmpty');
    if (empty) empty.hidden = !(q && !$('.work-row:not(.is-filtered-out)'));
  }

  function applyHomeFilter() {
    const q = ui.q.trim().toLowerCase();
    const boardsWithMatches = new Set();
    if (q) {
      visibleBoards().forEach((board) => {
        if (board.lists.some((list) => list.cards.some((card) => !card.archived && cardMatches(board, card)))) {
          boardsWithMatches.add(board.id);
        }
      });
    }
    let shown = 0;
    $$('.board-tile[data-title]').forEach((tile) => {
      const match = !q || tile.dataset.title.toLowerCase().includes(q) || boardsWithMatches.has(tile.dataset.id);
      tile.closest('.board-tile-wrap')?.classList.toggle('is-filtered-out', !match);
      tile.classList.toggle('is-filtered-out', !match);
      if (match) shown++;
    });
    const count = $('#home-count');
    if (count) count.textContent = String(shown);
    const slot = $('#search-results-slot');
    if (slot) slot.innerHTML = q ? renderSearchResults() : '';
    const empty = $('#homeEmpty');
    if (empty) empty.hidden = !(q && shown === 0 && !$('.search-card'));
  }
