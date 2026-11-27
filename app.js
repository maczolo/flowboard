/* ==========================================================================
   Flowboard — a Trello-style kanban app
   Local-first · multi-tab sync · pointer-based drag & drop
   ========================================================================== */
(() => {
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
    const r = parseInt(full.slice(0, 2), 16) || 0;
    const g = parseInt(full.slice(2, 4), 16) || 0;
    const b = parseInt(full.slice(4, 6), 16) || 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? '#172b4d' : '#ffffff';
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
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  };

  function icon(name, cls = '') {
    return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  const LOGO = '<span class="logo-mark" aria-hidden="true"><i></i><i></i><i></i></span>';

  function avatar(member, size = 28, extraClass = '') {
    return `<span class="avatar ${extraClass}" style="--av:${member.color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px" title="${esc(member.name)}">${esc(initials(member.name))}</span>`;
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
        { id: uid('a'), ts: t - hrs(1), icon: 'move', text: 'Priya moved “Landing page hero v2” to Review' },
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

    return { boards: [launch, website, personal], activeBoardId: null };
  }

  /* ------------------------------ store ------------------------------ */
  const STORAGE_KEY = 'flowboard.v2';
  const THEME_KEY = 'flowboard.theme';
  const LAST_BOARD_KEY = 'flowboard.lastBoard';

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.boards)) return null;
      return parsed;
    } catch (err) {
      console.warn('Could not load saved boards', err);
      return null;
    }
  }

  let state = loadState() || makeSeed();

  const ui = {
    view: 'home',
    boardId: null,
    q: '',
    filters: { labels: [], members: [], due: '' },
    theme: 'light',
    modal: null,
  };

  try {
    ui.theme = localStorage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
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

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (err) {
        toast('Storage is full — remove a large attachment to keep saving.');
        console.error(err);
      }
      if (channel) {
        try {
          channel.postMessage('sync');
        } catch (err) {
          /* ignore */
        }
      }
    }, 60);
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

  function logActivity(board, text, iconName = 'activity') {
    if (!board) return;
    board.activity.unshift({ id: uid('a'), ts: Date.now(), icon: iconName, text });
    if (board.activity.length > 120) board.activity.length = 120;
  }

  /* ------------------------------ filters ------------------------------ */
  function activeFilterCount() {
    const f = ui.filters;
    return f.labels.length + f.members.length + (f.due ? 1 : 0);
  }

  function cardMatches(board, card) {
    const q = ui.q.trim().toLowerCase();
    if (q) {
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
    if (f.due) {
      if (!card.due) return false;
      if (f.due === 'overdue' && (card.dueDone || startOfDay(card.due) >= todayStart())) return false;
      if (f.due === 'week' && (card.dueDone || startOfDay(card.due) > todayStart() + 7 * DAY)) return false;
      if (f.due === 'none') return false;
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
    if (!chips.length) return '';
    return `<div class="filter-bar">${chips.join('')}<button class="filter-clear" data-action="clear-filters">Clear all</button></div>`;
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
      if (countEl) countEl.textContent = filtering ? `${visible}/${list.cards.length}` : String(list.cards.length);
      listEl.classList.toggle('no-match', filtering && visible === 0 && list.cards.length > 0);
    });
  }

  function applyHomeFilter() {
    const q = ui.q.trim().toLowerCase();
    let shown = 0;
    $$('.board-tile[data-title]').forEach((tile) => {
      const match = !q || tile.dataset.title.toLowerCase().includes(q);
      tile.classList.toggle('is-filtered-out', !match);
      if (match) shown++;
    });
    const empty = $('#homeEmpty');
    if (empty) empty.hidden = !(q && shown === 0);
  }

  /* ------------------------------ render ------------------------------ */
  function renderTopbar() {
    const board = activeBoard();
    const unread = board ? board.activity.filter((a) => a.ts > (board.lastSeen || 0)).length : 0;
    const searching = ui.view === 'board';
    return `
      <header class="topbar">
        <div class="brand" data-action="go-home" role="button" tabindex="0" aria-label="All boards">
          ${LOGO}
          <span class="brand-name">Flowboard</span>
        </div>
        <div class="topbar-center">
          <div class="search-box">
            ${icon('search')}
            <input data-role="search" type="text" placeholder="${searching ? 'Search cards…' : 'Search boards…'}" value="${esc(ui.q)}" aria-label="Search" autocomplete="off" />
            <button class="search-clear" data-action="clear-search" aria-label="Clear search" ${ui.q ? '' : 'hidden'}>${icon('x')}</button>
          </div>
        </div>
        <div class="topbar-actions">
          <button class="icon-btn" data-action="toggle-theme" title="Toggle theme" aria-label="Toggle theme">${ui.theme === 'light' ? icon('moon') : icon('sun')}</button>
          <button class="icon-btn notif" data-action="toggle-notifs" title="Notifications" aria-label="Notifications">${icon('bell')}${unread ? `<span class="notif-dot">${unread > 9 ? '9+' : unread}</span>` : ''}</button>
          <button class="avatar-btn" data-action="open-members" title="Members" aria-label="Members">Y</button>
        </div>
      </header>`;
  }

  function boardTile(board) {
    const total = board.lists.reduce((n, l) => n + l.cards.length, 0);
    return `
      <button class="board-tile bg-${esc(board.bg)}" data-action="open-board" data-id="${board.id}" data-title="${esc(board.title)}" aria-label="Open ${esc(board.title)}">
        <span class="tile-top">
          <span class="tile-star ${board.starred ? 'is-starred' : ''}" data-action="star-board" data-id="${board.id}" role="button" aria-label="Star board">${icon(board.starred ? 'star-filled' : 'star')}</span>
          <span class="tile-menu" data-action="board-menu" data-id="${board.id}" role="button" aria-label="Board menu">${icon('dots')}</span>
        </span>
        <span class="tile-title">${esc(board.title)}</span>
        <span class="tile-sub">${board.lists.length} lists · ${total} cards</span>
      </button>`;
  }

  function renderHome() {
    const q = ui.q.trim();
    return `
      <main class="home">
        <div class="home-head">
          <div>
            <h1>Your boards</h1>
            <p>${state.boards.length} board${state.boards.length === 1 ? '' : 's'} · changes sync across every open tab</p>
          </div>
          <button class="btn primary" data-action="new-board">${icon('plus')} Create board</button>
        </div>
        <div class="board-grid">
          ${state.boards.map(boardTile).join('')}
          <button class="board-tile new" data-action="new-board">${icon('plus')}<span>Create board</span></button>
        </div>
        <p class="empty-state" id="homeEmpty" hidden>No boards match your search.</p>
      </main>`;
  }

  function renderList(board, list) {
    return `
      <section class="list" data-list-id="${list.id}">
        <header class="list-head">
          <button class="list-grip" data-drag-list="${list.id}" title="Drag list" aria-label="Drag list">${icon('grip')}</button>
          <h2 class="list-title" data-action="rename-list" data-list-id="${list.id}" title="Rename list">${esc(list.title)}</h2>
          <span class="list-count" data-count="${list.id}">${list.cards.length}</span>
          <button class="icon-btn small" data-action="list-menu" data-list-id="${list.id}" aria-label="List actions">${icon('dots')}</button>
        </header>
        <div class="cards" data-cards="${list.id}">
          ${list.cards.map((card) => renderCard(board, card)).join('')}
        </div>
        <div class="list-foot">
          <button class="add-card-btn" data-action="add-card" data-list-id="${list.id}">${icon('plus')} Add a card</button>
        </div>
      </section>`;
  }

  function renderCard(board, card) {
    const labels = card.labels.map((id) => board.labels.find((l) => l.id === id)).filter(Boolean);
    const labelHtml = labels.length
      ? `<div class="card-labels">${labels
          .map((l) => `<span class="label-pill" style="background:${l.color};color:${inkFor(l.color)}">${esc(l.name)}</span>`)
          .join('')}</div>`
      : '';
    const done = card.checklist.filter((i) => i.done).length;
    const due = card.due
      ? `<span class="badge due-${dueState(card)}">${icon(card.dueDone ? 'check' : 'clock')}${fmtDue(card.due)}</span>`
      : '';
    const badges = [
      due,
      card.desc ? `<span class="badge" title="This card has a description">${icon('align')}</span>` : '',
      card.checklist.length ? `<span class="badge" title="Checklist">${icon('check-square')}${done}/${card.checklist.length}</span>` : '',
      card.comments.length ? `<span class="badge" title="Comments">${icon('message')}${card.comments.length}</span>` : '',
      card.attachments.length ? `<span class="badge" title="Attachments">${icon('paperclip')}${card.attachments.length}</span>` : '',
    ]
      .filter(Boolean)
      .join('');
    const memberHtml = card.members.length
      ? `<div class="card-members">${card.members
          .map((id) => board.members.find((m) => m.id === id))
          .filter(Boolean)
          .slice(0, 4)
          .map((m) => avatar(m, 24))
          .join('')}</div>`
      : '';
    const cover = card.cover
      ? card.cover.type === 'color'
        ? `<div class="card-cover" style="background:${card.cover.value}"></div>`
        : `<div class="card-cover image" style="background-image:url('${card.cover.value}')"></div>`
      : '';
    return `
      <article class="card" data-card-id="${card.id}" tabindex="0" aria-label="${esc(card.title)}">
        ${cover}
        ${labelHtml}
        <div class="card-title">${esc(card.title)}</div>
        ${badges || memberHtml ? `<div class="card-meta">${badges}${memberHtml ? `<span class="spacer"></span>${memberHtml}` : ''}</div>` : ''}
        <button class="card-menu-btn" data-action="card-menu" data-card-id="${card.id}" aria-label="Card actions">${icon('dots')}</button>
      </article>`;
  }

  function renderBoard() {
    const board = activeBoard();
    const total = board.lists.reduce((n, l) => n + l.cards.length, 0);
    const shownMembers = board.members.slice(0, 4).map((m) => avatar(m, 28, 'board-avatar')).join('');
    const extra = board.members.length > 4 ? `<span class="avatar more" style="width:28px;height:28px;font-size:10px">+${board.members.length - 4}</span>` : '';
    const count = activeFilterCount();
    return `
      <main class="board-view bg-${esc(board.bg)}">
        <div class="board-head">
          <div class="board-head-main">
            <button class="icon-btn glass" data-action="go-home" aria-label="Back to boards">${icon('arrow-left')}</button>
            <div class="board-title-wrap">
              <h1 class="board-title" data-action="rename-board" title="Rename board">${esc(board.title)}</h1>
              <div class="board-sub">${board.lists.length} lists · ${total} cards</div>
            </div>
            <button class="icon-btn glass ${board.starred ? 'is-starred' : ''}" data-action="star-board" aria-label="Star board" style="${board.starred ? 'color:#ffd166' : ''}">${icon(board.starred ? 'star-filled' : 'star')}</button>
          </div>
          <div class="board-head-tools">
            <div class="board-members" data-action="open-members" role="button" tabindex="0" title="Board members">${shownMembers}${extra}</div>
            <button class="btn glass sm" data-action="open-members">${icon('users')}<span class="label">Invite</span></button>
            <button class="btn glass sm" data-action="toggle-filters">${icon('filter')}<span class="label">Filter</span><span class="pill-count" data-filter-count ${count ? '' : 'hidden'}>${count}</span></button>
          </div>
        </div>
        <div id="filter-bar-slot">${filterChips(board)}</div>
        <div class="board-canvas" id="canvas">
          ${board.lists.map((l) => renderList(board, l)).join('')}
          <div class="add-list-wrap">
            <button class="add-list-btn" data-action="add-list">${icon('plus')} Add another list</button>
          </div>
        </div>
      </main>`;
  }

  function render() {
    const canvas = $('#canvas');
    const scrollLeft = canvas ? canvas.scrollLeft : 0;
    const listScrolls = $$('.cards').map((el) => [el.dataset.cards, el.scrollTop]);
    if (ui.view === 'board' && !activeBoard()) ui.view = 'home';

    document.documentElement.dataset.theme = ui.theme;
    $('#app').innerHTML = renderTopbar() + (ui.view === 'board' ? renderBoard() : renderHome());

    if (ui.view === 'board') {
      const c = $('#canvas');
      if (c) c.scrollLeft = scrollLeft;
      listScrolls.forEach(([id, top]) => {
        const el = $(`.cards[data-cards="${id}"]`);
        if (el) el.scrollTop = top;
      });
      applyBoardFilter();
    } else {
      applyHomeFilter();
    }
  }

  /* ------------------------------ toast ------------------------------ */
  function toast(message, opts = {}) {
    const root = $('#toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    const text = document.createElement('span');
    text.textContent = message;
    el.appendChild(text);
    if (opts.action) {
      const btn = document.createElement('button');
      btn.textContent = opts.action;
      btn.addEventListener('click', () => {
        opts.onAction?.();
        el.remove();
      });
      el.appendChild(btn);
    }
    root.appendChild(el);
    const ttl = opts.duration ?? 4200;
    setTimeout(() => {
      el.style.transition = 'opacity .2s, transform .2s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 220);
    }, ttl);
  }

  /* ------------------------------ popovers ------------------------------ */
  let activePopover = null;

  function closePopover() {
    if (activePopover) {
      activePopover.remove();
      activePopover = null;
    }
  }

  function openPopover(anchor, html, opts = {}) {
    closePopover();
    const pop = document.createElement('div');
    pop.className = `popover ${opts.className || ''}`;
    pop.innerHTML = html;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    let left = r.left;
    let top = r.bottom + 6;
    if (left + pr.width > innerWidth - 10) left = innerWidth - pr.width - 10;
    if (left < 10) left = 10;
    if (top + pr.height > innerHeight - 10) {
      const above = r.top - pr.height - 6;
      top = above >= 10 ? above : Math.max(10, innerHeight - pr.height - 10);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    activePopover = pop;
    opts.onMount?.(pop);
    return pop;
  }

  function openMenu(anchor, items) {
    const html = `<div class="menu">${items
      .map((item, i) =>
        item.sep
          ? '<div class="menu-sep"></div>'
          : `<button class="menu-item ${item.danger ? 'danger' : ''}" data-menu-index="${i}">${item.icon ? icon(item.icon) : ''}<span>${esc(item.label)}</span></button>`
      )
      .join('')}</div>`;
    const pop = openPopover(anchor, html, { className: 'menu-pop' });
    pop.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-menu-index]');
      if (!btn) return;
      const item = items[Number(btn.dataset.menuIndex)];
      closePopover();
      item?.onSelect?.();
    });
    return pop;
  }

  /* ------------------------------ dialogs ------------------------------ */
  function openDialog(html, opts = {}) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="dialog ${opts.className || ''}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(backdrop);
    const dialog = $('.dialog', backdrop);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(null);
      }
    };
    const close = (value) => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      opts.onClose?.(value);
    };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close(null);
    });
    $$('[data-close]', dialog).forEach((btn) => btn.addEventListener('click', () => close(null)));
    opts.onMount?.(dialog, close);
    return { dialog, close, backdrop };
  }

  function confirmDialog({ title, message, confirmText = 'Delete' }) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true">
          <h2>${esc(title)}</h2>
          <p>${esc(message)}</p>
          <div class="dialog-actions">
            <button class="btn ghost" data-cancel>Cancel</button>
            <button class="btn danger" data-confirm>${esc(confirmText)}</button>
          </div>
        </div>`;
      document.body.appendChild(backdrop);
      const done = (value) => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') done(false);
      };
      document.addEventListener('keydown', onKey);
      $('[data-cancel]', backdrop).addEventListener('click', () => done(false));
      $('[data-confirm]', backdrop).addEventListener('click', () => done(true));
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) done(false);
      });
      $('[data-confirm]', backdrop).focus();
    });
  }

  /* ------------------------------ inline edit ------------------------------ */
  function editInline(el, value, onSave) {
    if (el.dataset.editing) return;
    el.dataset.editing = '1';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-edit';
    input.value = value;
    input.setAttribute('aria-label', 'Edit title');
    el.style.display = 'none';
    el.parentElement.insertBefore(input, el.nextSibling);
    input.focus();
    input.select();
    let finished = false;
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      const next = input.value.trim();
      input.remove();
      el.style.display = '';
      delete el.dataset.editing;
      if (commit && next && next !== value) {
        onSave(next);
        render();
      }
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
  }

  /* ------------------------------ composers ------------------------------ */
  function startAddCard(listId) {
    const listEl = $(`.list[data-list-id="${listId}"]`);
    if (!listEl) return;
    const foot = $('.list-foot', listEl);
    if ($('.composer', foot)) {
      $('textarea', foot)?.focus();
      return;
    }
    foot.innerHTML = `<div class="composer">
        <textarea placeholder="Enter a title…" rows="1" aria-label="Card title"></textarea>
        <div class="composer-actions">
          <button class="btn primary sm" data-action="commit-card" data-list-id="${listId}">Add card</button>
          <button class="icon-btn small" data-action="cancel-composer" aria-label="Cancel">${icon('x')}</button>
        </div>
      </div>`;
    const ta = $('textarea', foot);
    ta.focus();
    autosize(ta, 200);
    ta.addEventListener('input', () => autosize(ta, 200));
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        commitCard(listId, ta.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelComposer(ta.closest('.composer'));
      }
    });
    foot.scrollIntoView({ block: 'nearest' });
  }

  function commitCard(listId, title) {
    const board = activeBoard();
    if (!board) return;
    const list = board.lists.find((l) => l.id === listId);
    if (!list) return;
    const clean = title.trim();
    if (!clean) return;
    const now = Date.now();
    list.cards.push({
      id: uid('c'),
      title: clean,
      desc: '',
      labels: [],
      due: null,
      dueDone: false,
      members: [],
      checklist: [],
      comments: [],
      attachments: [],
      cover: null,
      createdAt: now,
      updatedAt: now,
    });
    logActivity(board, `You added “${clean}” to ${list.title}`, 'plus');
    save();
    render();
    startAddCard(listId);
    const cardsEl = $(`.list[data-list-id="${listId}"] .cards`);
    if (cardsEl) cardsEl.scrollTop = cardsEl.scrollHeight;
  }

  function cancelComposer(composer) {
    if (!composer) return;
    const foot = composer.closest('.list-foot');
    const listEl = composer.closest('.list');
    if (foot && listEl) {
      foot.innerHTML = `<button class="add-card-btn" data-action="add-card" data-list-id="${listEl.dataset.listId}">${icon('plus')} Add a card</button>`;
    } else {
      render();
    }
  }

  function startAddList() {
    const wrap = $('.add-list-wrap');
    if (!wrap) return;
    wrap.innerHTML = `<div class="list new-list">
        <div class="composer">
          <input type="text" placeholder="Enter list title…" aria-label="List title" maxlength="60" />
          <div class="composer-actions">
            <button class="btn primary sm" data-action="commit-list">Add list</button>
            <button class="icon-btn small" data-action="cancel-list" aria-label="Cancel">${icon('x')}</button>
          </div>
        </div>
      </div>`;
    const input = $('input', wrap);
    input.focus();
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commitList(input.value);
      else if (e.key === 'Escape') render();
    });
    wrap.scrollIntoView({ block: 'nearest', inline: 'end' });
  }

  function commitList(title) {
    const board = activeBoard();
    if (!board) return;
    const clean = title.trim();
    if (!clean) return;
    board.lists.push({ id: uid('l'), title: clean, cards: [] });
    logActivity(board, `You added list “${clean}”`, 'plus');
    save();
    render();
    startAddList();
  }

  /* ------------------------------ drag & drop ------------------------------ */
  let suppressClick = false;
  let dragState = null;
  let autoScrollRAF = null;

  function startAutoScroll() {
    if (autoScrollRAF) return;
    const step = () => {
      if (!dragState) {
        autoScrollRAF = null;
        return;
      }
      const { lastX, lastY } = dragState;
      const canvas = $('#canvas');
      if (canvas) {
        if (lastX > innerWidth - 80) canvas.scrollLeft += 16;
        else if (lastX < 80) canvas.scrollLeft -= 16;
      }
      const under = document.elementFromPoint(lastX, lastY);
      const cardsEl = under?.closest?.('.list')?.querySelector('.cards');
      if (cardsEl) {
        const r = cardsEl.getBoundingClientRect();
        if (lastY > r.bottom - 48) cardsEl.scrollTop += 12;
        else if (lastY < r.top + 48) cardsEl.scrollTop -= 12;
      }
      if (dragState?.cardEl) updateCardDrop(lastX, lastY);
      autoScrollRAF = requestAnimationFrame(step);
    };
    autoScrollRAF = requestAnimationFrame(step);
  }

  function stopAutoScroll() {
    if (autoScrollRAF) cancelAnimationFrame(autoScrollRAF);
    autoScrollRAF = null;
  }

  function updateCardDrop(x, y) {
    if (!dragState) return;
    const el = document.elementFromPoint(x, y);
    const listEl = el?.closest?.('.list');
    $$('.list.drop-target').forEach((l) => l.classList.remove('drop-target'));
    if (!listEl || !listEl.dataset.listId) return;
    listEl.classList.add('drop-target');
    const cardsEl = $('.cards', listEl);
    if (!cardsEl) return;
    const others = $$('.card:not(.drag-source):not(.is-filtered-out)', cardsEl);
    let before = null;
    for (const other of others) {
      const r = other.getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        before = other;
        break;
      }
    }
    if (before) cardsEl.insertBefore(dragState.cardEl, before);
    else cardsEl.appendChild(dragState.cardEl);
  }

  function persistCardDrop(sourceListId, cardId) {
    const board = activeBoard();
    if (!board) return;
    const all = new Map();
    board.lists.forEach((l) => l.cards.forEach((c) => all.set(c.id, c)));
    const order = {};
    $$('.board-view .cards').forEach((cardsEl) => {
      order[cardsEl.dataset.cards] = $$('.card', cardsEl).map((c) => c.dataset.cardId);
    });
    board.lists.forEach((list) => {
      if (order[list.id]) list.cards = order[list.id].map((id) => all.get(id)).filter(Boolean);
    });
    const card = all.get(cardId);
    const targetListEl = $(`.card[data-card-id="${cardId}"]`)?.closest('.list');
    const targetListId = targetListEl?.dataset.listId;
    const from = board.lists.find((l) => l.id === sourceListId);
    const to = board.lists.find((l) => l.id === targetListId);
    if (card && to && sourceListId && sourceListId !== targetListId) {
      card.updatedAt = Date.now();
      logActivity(board, `You moved “${card.title}” from ${from?.title || 'another list'} to ${to.title}`, 'move');
    }
    save();
    render();
  }

  function beginCardDrag(e, cardEl) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    const pointerId = e.pointerId;
    const isTouch = e.pointerType === 'touch';
    let active = false;
    let ghost = null;
    let longPress = null;

    const onTouchMove = (ev) => {
      if (active) ev.preventDefault();
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('touchmove', onTouchMove);
      if (longPress) clearTimeout(longPress);
      if (ghost) ghost.remove();
      cardEl.classList.remove('drag-source');
      document.body.classList.remove('is-dragging');
      $$('.list.drop-target').forEach((l) => l.classList.remove('drop-target'));
      stopAutoScroll();
      dragState = null;
      if (active) {
        suppressClick = true;
        setTimeout(() => {
          suppressClick = false;
        }, 250);
      }
    };

    const activate = () => {
      if (active) return;
      active = true;
      if (longPress) clearTimeout(longPress);
      const rect = cardEl.getBoundingClientRect();
      ghost = cardEl.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.classList.remove('drag-source');
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      ghost.style.left = `${rect.left}px`;
      ghost.style.top = `${rect.top}px`;
      ghost.style.margin = '0';
      document.body.appendChild(ghost);
      cardEl.classList.add('drag-source');
      document.body.classList.add('is-dragging');
      dragState = {
        cardEl,
        ghost,
        offsetX: start.x - rect.left,
        offsetY: start.y - rect.top,
        cardId: cardEl.dataset.cardId,
        sourceListId: cardEl.closest('.cards')?.dataset.cards,
        lastX: start.x,
        lastY: start.y,
      };
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      navigator.vibrate?.(8);
      startAutoScroll();
    };

    const onMove = (ev) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!active) {
        if (isTouch) {
          if (Math.hypot(dx, dy) > 10) cleanup();
          return;
        }
        if (Math.hypot(dx, dy) < 5) return;
        activate();
      }
      ev.preventDefault();
      if (!dragState) return;
      dragState.lastX = ev.clientX;
      dragState.lastY = ev.clientY;
      ghost.style.left = `${ev.clientX - dragState.offsetX}px`;
      ghost.style.top = `${ev.clientY - dragState.offsetY}px`;
      updateCardDrop(ev.clientX, ev.clientY);
    };

    const onUp = () => {
      if (!active) {
        cleanup();
        return;
      }
      const cardId = dragState?.cardId;
      const sourceListId = dragState?.sourceListId;
      cleanup();
      if (cardId) persistCardDrop(sourceListId, cardId);
    };

    const onCancel = () => cleanup();

    if (isTouch) {
      longPress = setTimeout(() => {
        if (!active) activate();
      }, 280);
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function beginListDrag(e, grip) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const listEl = grip.closest('.list');
    const canvas = $('#canvas');
    if (!listEl || !canvas) return;
    const rect = listEl.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY };
    const pointerId = e.pointerId;
    let active = false;
    let ghost = null;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (ghost) ghost.remove();
      listEl.classList.remove('drag-source');
      document.body.classList.remove('is-dragging');
      dragState = null;
      if (active) {
        suppressClick = true;
        setTimeout(() => {
          suppressClick = false;
        }, 250);
      }
    };

    const onMove = (ev) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - start.x;
      if (!active) {
        if (Math.hypot(dx, ev.clientY - start.y) < 6) return;
        active = true;
        ghost = listEl.cloneNode(true);
        ghost.classList.add('drag-ghost', 'list-ghost');
        ghost.classList.remove('drag-source');
        ghost.style.width = `${rect.width}px`;
        ghost.style.height = `${rect.height}px`;
        ghost.style.left = `${rect.left}px`;
        ghost.style.top = `${rect.top}px`;
        ghost.style.margin = '0';
        document.body.appendChild(ghost);
        listEl.classList.add('drag-source');
        document.body.classList.add('is-dragging');
        dragState = { listEl };
        navigator.vibrate?.(8);
      }
      ev.preventDefault();
      ghost.style.left = `${rect.left + dx}px`;
      const lists = $$('#canvas > .list').filter((l) => l !== listEl);
      let before = null;
      for (const l of lists) {
        const r = l.getBoundingClientRect();
        if (ev.clientX < r.left + r.width / 2) {
          before = l;
          break;
        }
      }
      const addWrap = $('.add-list-wrap', canvas);
      if (before) canvas.insertBefore(listEl, before);
      else if (addWrap) canvas.insertBefore(listEl, addWrap);
    };

    const onUp = () => {
      if (!active) {
        cleanup();
        return;
      }
      const board = activeBoard();
      cleanup();
      if (!board) return;
      const ids = $$('#canvas > .list').map((l) => l.dataset.listId).filter(Boolean);
      const byId = new Map(board.lists.map((l) => [l.id, l]));
      const next = ids.map((id) => byId.get(id)).filter(Boolean);
      if (next.length === board.lists.length) board.lists = next;
      save();
      render();
    };

    const onCancel = () => cleanup();

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  /* ------------------------------ notifications ------------------------------ */
  let notifEl = null;

  function closeNotifications() {
    if (notifEl) {
      notifEl.remove();
      notifEl = null;
    }
  }

  function toggleNotifications() {
    if (notifEl) {
      closeNotifications();
      return;
    }
    const board = activeBoard();
    if (board) {
      board.lastSeen = Date.now();
      save();
      render();
    }
    const items = board
      ? board.activity
      : state.boards
          .flatMap((b) => b.activity.map((a) => ({ ...a, boardTitle: b.title })))
          .sort((a, b) => b.ts - a.ts)
          .slice(0, 40);
    const panel = document.createElement('div');
    panel.className = 'notif-panel';
    panel.innerHTML = `
      <div class="notif-head"><h3>Notifications</h3><button class="icon-btn small" data-close-notif aria-label="Close">${icon('x')}</button></div>
      <div class="notif-list">
        ${
          items.length
            ? items
                .map(
                  (a) => `<div class="notif-item">
            <span class="notif-icon">${icon(a.icon || 'activity')}</span>
            <div>
              ${a.boardTitle ? `<div class="notif-board">${esc(a.boardTitle)}</div>` : ''}
              <div class="notif-text">${esc(a.text)}</div>
              <div class="notif-time">${timeAgo(a.ts)}</div>
            </div>
          </div>`
                )
                .join('')
            : `<div class="notif-empty">You're all caught up.</div>`
        }
      </div>`;
    document.body.appendChild(panel);
    notifEl = panel;
    $('[data-close-notif]', panel).addEventListener('click', closeNotifications);
  }

  /* ------------------------------ board dialogs ------------------------------ */
  function defaultLabels() {
    return [
      { id: uid('lb'), name: 'Design', color: '#a855f7' },
      { id: uid('lb'), name: 'Dev', color: '#3b82f6' },
      { id: uid('lb'), name: 'Bug', color: '#ef4444' },
    ];
  }

  function openBoardDialog(board = null) {
    const editing = !!board;
    const chosen = { bg: board?.bg || BG_KEYS[state.boards.length % BG_KEYS.length] };
    openDialog(
      `<h2>${editing ? 'Edit board' : 'Create board'}</h2>
       <p>${editing ? 'Rename your board or give it a fresh look.' : 'Boards hold lists, and lists hold cards.'}</p>
       <div class="field">
         <label for="boardName">Board title</label>
         <input id="boardName" type="text" maxlength="60" value="${esc(board?.title || '')}" placeholder="e.g. Product launch" autocomplete="off" />
       </div>
       <div class="field">
         <label>Background</label>
         <div class="swatches" data-bg-swatches>
           ${BG_KEYS.map((k) => `<button class="swatch bg-${k}" data-bg="${k}" style="background-image:var(--board-grad)" aria-label="${k}"></button>`).join('')}
         </div>
       </div>
       <div class="dialog-actions">
         <button class="btn ghost" data-close>Cancel</button>
         <button class="btn primary" data-save>${editing ? 'Save' : 'Create board'}</button>
       </div>`,
      {
        onMount(dialog, close) {
          const input = $('#boardName', dialog);
          const swatches = $$('[data-bg]', dialog);
          const sync = () => swatches.forEach((s) => s.classList.toggle('selected', s.dataset.bg === chosen.bg));
          sync();
          swatches.forEach((s) =>
            s.addEventListener('click', () => {
              chosen.bg = s.dataset.bg;
              sync();
            })
          );
          input.focus();
          input.select();
          const submit = () => {
            const title = input.value.trim();
            if (!title) {
              input.focus();
              return;
            }
            if (editing) {
              board.title = title;
              board.bg = chosen.bg;
              logActivity(board, `You updated the board`, 'edit');
              save();
              close();
              render();
            } else {
              const now = Date.now();
              const newBoard = {
                id: uid('b'),
                title,
                bg: chosen.bg,
                starred: false,
                createdAt: now,
                labels: defaultLabels(),
                members: [{ id: uid('m'), name: 'You', color: '#10b981' }],
                lists: [
                  { id: uid('l'), title: 'To do', cards: [] },
                  { id: uid('l'), title: 'In progress', cards: [] },
                  { id: uid('l'), title: 'Done', cards: [] },
                ],
                activity: [{ id: uid('a'), ts: now, icon: 'plus', text: `You created “${title}”` }],
                lastSeen: now,
              };
              state.boards.unshift(newBoard);
              ui.view = 'board';
              ui.boardId = newBoard.id;
              ui.q = '';
              resetFilters();
              try {
                localStorage.setItem(LAST_BOARD_KEY, newBoard.id);
              } catch (err) {
                /* ignore */
              }
              save();
              close();
              render();
              toast(`Board “${title}” created`);
            }
          };
          $('[data-save]', dialog).addEventListener('click', submit);
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') submit();
          });
        },
      }
    );
  }

  function openBoardMenu(boardId, anchor) {
    const board = state.boards.find((b) => b.id === boardId);
    if (!board) return;
    openMenu(anchor, [
      { label: 'Rename & background', icon: 'edit', onSelect: () => openBoardDialog(board) },
      {
        label: board.starred ? 'Remove star' : 'Star board',
        icon: 'star',
        onSelect: () => {
          board.starred = !board.starred;
          save();
          render();
        },
      },
      { label: 'Duplicate board', icon: 'copy', onSelect: () => duplicateBoard(board) },
      { sep: true },
      {
        label: 'Delete board',
        icon: 'trash',
        danger: true,
        onSelect: async () => {
          const ok = await confirmDialog({
            title: `Delete “${board.title}”?`,
            message: 'The board, its lists, and every card will be removed. This cannot be undone.',
            confirmText: 'Delete board',
          });
          if (!ok) return;
          state.boards = state.boards.filter((b) => b.id !== board.id);
          if (ui.boardId === board.id) {
            ui.view = 'home';
            ui.boardId = null;
          }
          save();
          render();
          toast('Board deleted');
        },
      },
    ]);
  }

  function openMembersDialog() {
    const board = activeBoard();
    if (!board) {
      toast('Open a board to manage its members.');
      return;
    }
    openDialog(
      `<h2>Board members</h2>
       <p>Members can be assigned to cards and appear on the board.</p>
       <div class="member-list" data-member-list></div>
       <div class="field">
         <label for="memberName">Add a member</label>
         <div style="display:flex;gap:8px">
           <input id="memberName" type="text" placeholder="Full name" maxlength="40" autocomplete="off" />
           <button class="btn primary" data-add-member>Add</button>
         </div>
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const list = $('[data-member-list]', dialog);
          const paint = () => {
            list.innerHTML = board.members
              .map(
                (m) => `<div class="member-row">
                  ${avatar(m, 30)}
                  <span class="name">${esc(m.name)}</span>
                  ${m.name === 'You' ? '<span class="role">Owner</span>' : `<button class="icon-btn small" data-remove-member="${m.id}" aria-label="Remove ${esc(m.name)}">${icon('x')}</button>`}
                </div>`
              )
              .join('');
            $$('[data-remove-member]', list).forEach((btn) =>
              btn.addEventListener('click', () => {
                const id = btn.dataset.removeMember;
                const member = board.members.find((m) => m.id === id);
                board.members = board.members.filter((m) => m.id !== id);
                board.lists.forEach((l) => l.cards.forEach((c) => (c.members = c.members.filter((x) => x !== id))));
                if (member) logActivity(board, `You removed ${member.name} from the board`, 'user');
                save();
                paint();
                render();
              })
            );
          };
          paint();
          const input = $('#memberName', dialog);
          const add = () => {
            const name = input.value.trim();
            if (!name) {
              input.focus();
              return;
            }
            const colors = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#0ea5e9'];
            board.members.push({ id: uid('m'), name, color: colors[board.members.length % colors.length] });
            logActivity(board, `You added ${name} to the board`, 'user');
            save();
            input.value = '';
            paint();
            render();
            toast(`${name} added to the board`);
          };
          $('[data-add-member]', dialog).addEventListener('click', add);
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') add();
          });
        },
      }
    );
  }

  /* ------------------------------ filters UI ------------------------------ */
  function resetFilters() {
    ui.filters = { labels: [], members: [], due: '' };
  }

  function refreshFilterUI() {
    const board = activeBoard();
    if (!board) return;
    const slot = $('#filter-bar-slot');
    if (slot) slot.innerHTML = filterChips(board);
    const badge = $('[data-filter-count]');
    if (badge) {
      const count = activeFilterCount();
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }
    applyBoardFilter();
  }

  function openFilterPopover(anchor) {
    const board = activeBoard();
    if (!board) return;
    const f = ui.filters;
    openPopover(
      anchor,
      `<div class="popover-title">Filter cards</div>
       <div class="popover-title" style="padding-top:0">Labels</div>
       ${
         board.labels.length
           ? board.labels
               .map(
                 (l) => `<label class="check-row"><input type="checkbox" data-filter-label="${l.id}" ${f.labels.includes(l.id) ? 'checked' : ''} /><span class="label-pill" style="background:${l.color};color:${inkFor(l.color)}">${esc(l.name)}</span></label>`
               )
               .join('')
           : '<div class="empty-note" style="padding:0 6px 6px">No labels yet.</div>'
       }
       <div class="popover-title" style="padding-top:8px">Members</div>
       ${board.members
         .map(
           (m) => `<label class="check-row"><input type="checkbox" data-filter-member="${m.id}" ${f.members.includes(m.id) ? 'checked' : ''} />${avatar(m, 24)}<span class="grow">${esc(m.name)}</span></label>`
         )
         .join('')}
       <div class="popover-title" style="padding-top:8px">Due date</div>
       <div class="field">
         <select data-filter-due>
           <option value="">Any due date</option>
           <option value="overdue" ${f.due === 'overdue' ? 'selected' : ''}>Overdue</option>
           <option value="week" ${f.due === 'week' ? 'selected' : ''}>Due within 7 days</option>
         </select>
       </div>
       <div class="popover-actions"><button class="btn ghost sm" data-filter-clear>Clear filters</button></div>`,
      {
        onMount(pop) {
          $$('[data-filter-label]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.filterLabel;
              f.labels = cb.checked ? [...new Set([...f.labels, id])] : f.labels.filter((x) => x !== id);
              refreshFilterUI();
            })
          );
          $$('[data-filter-member]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.filterMember;
              f.members = cb.checked ? [...new Set([...f.members, id])] : f.members.filter((x) => x !== id);
              refreshFilterUI();
            })
          );
          $('[data-filter-due]', pop).addEventListener('change', (e) => {
            f.due = e.target.value;
            refreshFilterUI();
          });
          $('[data-filter-clear]', pop).addEventListener('click', () => {
            resetFilters();
            closePopover();
            refreshFilterUI();
          });
        },
      }
    );
  }

  /* ------------------------------ card modal ------------------------------ */
  function modalContext() {
    if (!ui.modal) return null;
    const board = state.boards.find((b) => b.id === ui.modal.boardId);
    if (!board) return null;
    const found = getCard(board, ui.modal.cardId);
    if (!found) return null;
    return { board, card: found.card, list: found.list };
  }

  function openCard(cardId) {
    const board = activeBoard();
    if (!board) return;
    ui.modal = { boardId: board.id, cardId };
    renderModal();
  }

  function closeCard() {
    if (!ui.modal) return;
    ui.modal = null;
    renderModal();
    render();
  }

  function labelChipsHtml(board, card) {
    const labels = card.labels.map((id) => board.labels.find((l) => l.id === id)).filter(Boolean);
    return labels.length
      ? labels
          .map((l) => `<span class="label-pill" style="background:${l.color};color:${inkFor(l.color)}">${esc(l.name)}</span>`)
          .join('')
      : '<span class="empty-note">No labels yet</span>';
  }

  function memberChipsHtml(board, card) {
    const members = card.members.map((id) => board.members.find((m) => m.id === id)).filter(Boolean);
    return members.length
      ? members.map((m) => avatar(m, 26)).join('')
      : '<span class="empty-note">Unassigned</span>';
  }

  function authorAvatar(board, name) {
    const member = board.members.find((m) => m.name === name);
    const color = member?.color || '#6366f1';
    return `<span class="avatar" style="--av:${color};width:28px;height:28px;font-size:10px">${esc(initials(name))}</span>`;
  }

  function checklistStats(card) {
    const total = card.checklist.length;
    const done = card.checklist.filter((i) => i.done).length;
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  function updateChecklistProgress(card) {
    const { total, done, pct } = checklistStats(card);
    const count = $('#modal-check-count');
    if (count) count.textContent = `${done}/${total}`;
    const bar = $('#modal-check-bar > i');
    if (bar) bar.style.width = `${pct}%`;
  }

  function renderModal() {
    const root = $('#modal-root');
    if (!ui.modal) {
      root.innerHTML = '';
      return;
    }
    const ctx = modalContext();
    if (!ctx) {
      ui.modal = null;
      root.innerHTML = '';
      return;
    }
    const { board, card, list } = ctx;
    const prevScroll = $('.modal-body', root)?.scrollTop || 0;
    const stats = checklistStats(card);
    const dueTxt = card.due ? fmtDue(card.due) : 'Due date';

    root.innerHTML = `
      <div class="modal-backdrop" data-modal-backdrop>
        <div class="modal card-modal" role="dialog" aria-modal="true" aria-label="${esc(card.title)}">
          <header class="modal-head">
            <div class="modal-head-text">
              <div class="crumb">${icon('board')}<span>${esc(board.title)}</span><span>/</span><span>${esc(list.title)}</span></div>
              <textarea class="modal-title" rows="1" aria-label="Card title">${esc(card.title)}</textarea>
            </div>
            <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('x')}</button>
          </header>
          <div class="modal-body">
            <div class="modal-main">
              <section>
                <div class="section-title">${icon('tag')} Labels</div>
                <div class="chips" id="modal-labels">
                  ${labelChipsHtml(board, card)}
                  <button class="chip-add" data-action="card-labels">${icon('plus')} Add</button>
                </div>
              </section>

              <section>
                <div class="section-title">${icon('users')} Members</div>
                <div class="chips" id="modal-members">
                  ${memberChipsHtml(board, card)}
                  <button class="chip-add" data-action="card-members">${icon('plus')} Add</button>
                </div>
              </section>

              <section class="desc-wrap">
                <div class="section-title">${icon('align')} Description</div>
                <textarea data-role="card-desc" placeholder="Add a more detailed description…">${esc(card.desc)}</textarea>
              </section>

              <section>
                <div class="section-title">
                  ${icon('check-square')} Checklist
                  <span class="muted-count" id="modal-check-count">${stats.done}/${stats.total}</span>
                </div>
                <div class="progress" id="modal-check-bar"><i style="width:${stats.pct}%"></i></div>
                <div class="checklist">
                  ${
                    card.checklist.length
                      ? card.checklist
                          .map(
                            (item) => `<div class="check-item ${item.done ? 'done' : ''}">
                        <input type="checkbox" id="chk_${item.id}" data-check-item="${item.id}" ${item.done ? 'checked' : ''} />
                        <label class="check-text" for="chk_${item.id}">${esc(item.text)}</label>
                        <button class="icon-btn small remove-item" data-action="remove-check" data-item-id="${item.id}" aria-label="Remove item">${icon('x')}</button>
                      </div>`
                          )
                          .join('')
                      : '<div class="empty-note">No checklist items yet.</div>'
                  }
                </div>
                <form class="inline-form" data-role="checklist-form">
                  <input type="text" data-role="checklist-input" placeholder="Add an item…" maxlength="140" autocomplete="off" />
                  <button class="btn sm" type="submit">Add</button>
                </form>
              </section>

              <section>
                <div class="section-title">${icon('paperclip')} Attachments <span class="muted-count">${card.attachments.length || ''}</span></div>
                <div class="attachments">
                  ${
                    card.attachments.length
                      ? card.attachments
                          .map((att) => {
                            const isImg = att.type.startsWith('image/');
                            return `<div class="attachment">
                        <span class="att-thumb" ${isImg ? `style="background-image:url('${att.data}')"` : ''}>${isImg ? '' : icon('folder')}</span>
                        <div class="att-info">
                          <div class="att-name">${esc(att.name)}</div>
                          <div class="att-size">${formatBytes(att.size)}${isImg ? ' · image' : ''}</div>
                        </div>
                        <div class="att-actions">
                          <a class="icon-btn small" href="${att.data}" download="${esc(att.name)}" title="Download" aria-label="Download ${esc(att.name)}">${icon('download')}</a>
                          <button class="icon-btn small" data-action="attachment-menu" data-att-id="${att.id}" title="More" aria-label="Attachment actions">${icon('dots')}</button>
                        </div>
                      </div>`;
                          })
                          .join('')
                      : '<div class="empty-note">No attachments yet.</div>'
                  }
                </div>
                <button class="btn ghost sm" data-action="card-attachment" style="margin-top:6px">${icon('plus')} Add attachment</button>
              </section>

              <section>
                <div class="section-title">${icon('message')} Comments <span class="muted-count">${card.comments.length || ''}</span></div>
                <div class="comments">
                  ${
                    card.comments.length
                      ? card.comments
                          .map(
                            (c) => `<div class="comment">
                        ${authorAvatar(board, c.author)}
                        <div class="comment-body">
                          <div class="comment-head">
                            <span class="comment-author">${esc(c.author)}</span>
                            <span class="comment-time">${timeAgo(c.ts)}</span>
                            <button class="icon-btn small remove-item" data-action="remove-comment" data-comment-id="${c.id}" aria-label="Delete comment" style="margin-left:auto">${icon('x')}</button>
                          </div>
                          <div class="comment-text">${esc(c.text)}</div>
                        </div>
                      </div>`
                          )
                          .join('')
                      : '<div class="empty-note">No comments yet. Start the conversation.</div>'
                  }
                </div>
                <form class="comment-form" data-role="comment-form">
                  ${authorAvatar(board, 'You')}
                  <div class="composer">
                    <textarea data-role="comment-input" placeholder="Write a comment…" rows="2" aria-label="Comment"></textarea>
                    <div class="composer-actions"><button class="btn primary sm" type="submit">Comment</button></div>
                  </div>
                </form>
              </section>
            </div>

            <aside class="modal-side">
              <div class="side-title">Add to card</div>
              <button class="side-btn" data-action="card-members">${icon('users')} Members</button>
              <button class="side-btn" data-action="card-labels">${icon('tag')} Labels</button>
              <button class="side-btn" data-action="card-due" ${card.due ? `style="color:${card.dueDone ? 'var(--ok)' : dueState(card) === 'overdue' ? 'var(--danger)' : 'var(--text)'}"` : ''}>
                ${icon(card.dueDone ? 'check' : 'clock')} ${esc(dueTxt)}${card.dueDone ? ' · done' : ''}
              </button>
              <button class="side-btn" data-action="card-cover">${icon('image')} Cover</button>
              <button class="side-btn" data-action="card-attachment">${icon('paperclip')} Attachment</button>
              <button class="side-btn" data-action="focus-checklist">${icon('check-square')} Checklist</button>
              <button class="side-btn" data-action="card-move">${icon('move')} Move</button>
              <div class="side-title">Actions</div>
              <button class="side-btn" data-action="duplicate-card">${icon('copy')} Duplicate</button>
              <button class="side-btn" data-action="delete-card" style="color:var(--danger)">${icon('trash')} Delete</button>
              <div class="empty-note" style="margin-top:10px;line-height:1.5">
                Created ${new Date(card.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}<br />
                Updated ${timeAgo(card.updatedAt)}
              </div>
            </aside>
          </div>
        </div>
      </div>`;

    const body = $('.modal-body', root);
    if (body) body.scrollTop = prevScroll;

    const titleEl = $('.modal-title', root);
    if (titleEl) {
      autosize(titleEl, 160);
      titleEl.addEventListener('input', () => {
        card.title = titleEl.value;
        autosize(titleEl, 160);
        save();
        const cardEl = $(`.card[data-card-id="${card.id}"]`);
        if (cardEl) {
          const t = $('.card-title', cardEl);
          if (t) t.textContent = card.title;
          cardEl.setAttribute('aria-label', card.title);
        }
      });
      titleEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          titleEl.blur();
        }
      });
    }

    const descEl = $('[data-role="card-desc"]', root);
    if (descEl) {
      descEl.addEventListener('input', () => {
        card.desc = descEl.value;
        card.updatedAt = Date.now();
        save();
      });
      descEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation(); // blur only — don't let the global handler close the card
          descEl.blur();
        }
      });
    }

    const checkForm = $('[data-role="checklist-form"]', root);
    checkForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('[data-role="checklist-input"]', checkForm);
      const text = input.value.trim();
      if (!text) return;
      card.checklist.push({ id: uid('chk'), text, done: false });
      card.updatedAt = Date.now();
      save();
      render();
      renderModal();
      $('[data-role="checklist-input"]', $('#modal-root'))?.focus();
    });

    const commentForm = $('[data-role="comment-form"]', root);
    if (commentForm) {
      const ta = $('[data-role="comment-input"]', commentForm);
      commentForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = ta.value.trim();
        if (!text) return;
        card.comments.push({ id: uid('cm'), author: 'You', text, ts: Date.now() });
        card.updatedAt = Date.now();
        logActivity(board, `You commented on “${card.title}”`, 'message');
        save();
        render();
        renderModal();
        const next = $('[data-role="comment-input"]', $('#modal-root'));
        next?.focus();
        next?.scrollIntoView({ block: 'nearest' });
      });
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          commentForm.requestSubmit();
        }
      });
    }
  }

  /* ------------------------------ card pickers ------------------------------ */
  function openLabelPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Labels</div>
       <div data-label-list>
         ${
           board.labels.length
             ? board.labels
                 .map(
                   (l) => `<label class="check-row"><input type="checkbox" data-pick-label="${l.id}" ${card.labels.includes(l.id) ? 'checked' : ''} /><span class="label-pill" style="background:${l.color};color:${inkFor(l.color)}">${esc(l.name)}</span></label>`
                 )
                 .join('')
             : '<div class="empty-note" style="padding:0 6px 6px">No labels yet — create one below.</div>'
         }
       </div>
       <div class="menu-sep"></div>
       <div class="popover-title">Create label</div>
       <div class="field"><input type="text" data-new-label placeholder="Label name" maxlength="24" autocomplete="off" /></div>
       <div class="swatches" data-new-label-colors>
         ${LABEL_COLORS.map((c, i) => `<button class="swatch ${i === 0 ? 'selected' : ''}" data-label-color="${c}" style="background:${c}" aria-label="Color ${i + 1}"></button>`).join('')}
       </div>
       <div class="popover-actions"><button class="btn primary sm" data-create-label>Create label</button></div>`,
      {
        onMount(pop) {
          let color = LABEL_COLORS[0];
          $$('[data-pick-label]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.pickLabel;
              card.labels = cb.checked ? [...new Set([...card.labels, id])] : card.labels.filter((x) => x !== id);
              card.updatedAt = Date.now();
              save();
              render();
              const el = $('#modal-labels');
              if (el) el.innerHTML = `${labelChipsHtml(board, card)}<button class="chip-add" data-action="card-labels">${icon('plus')} Add</button>`;
            })
          );
          $$('[data-label-color]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              color = btn.dataset.labelColor;
              $$('[data-label-color]', pop).forEach((b) => b.classList.toggle('selected', b === btn));
            })
          );
          const nameInput = $('[data-new-label]', pop);
          const create = () => {
            const name = nameInput.value.trim();
            if (!name) {
              nameInput.focus();
              return;
            }
            const label = { id: uid('lb'), name, color };
            board.labels.push(label);
            card.labels.push(label.id);
            card.updatedAt = Date.now();
            logActivity(board, `You created label “${name}”`, 'tag');
            save();
            closePopover();
            render();
            renderModal();
            toast(`Label “${name}” created`);
          };
          $('[data-create-label]', pop).addEventListener('click', create);
          nameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') create();
          });
        },
      }
    );
  }

  function openMembersPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Members</div>
       ${
         board.members.length
           ? board.members
               .map(
                 (m) => `<label class="check-row"><input type="checkbox" data-pick-member="${m.id}" ${card.members.includes(m.id) ? 'checked' : ''} />${avatar(m, 24)}<span class="grow">${esc(m.name)}</span></label>`
               )
               .join('')
           : '<div class="empty-note" style="padding:0 6px 6px">No members yet.</div>'
       }
       <div class="popover-actions"><button class="btn ghost sm" data-manage-members>${icon('users')} Manage board members</button></div>`,
      {
        onMount(pop) {
          $$('[data-pick-member]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.pickMember;
              card.members = cb.checked ? [...new Set([...card.members, id])] : card.members.filter((x) => x !== id);
              card.updatedAt = Date.now();
              save();
              render();
              const el = $('#modal-members');
              if (el) el.innerHTML = `${memberChipsHtml(board, card)}<button class="chip-add" data-action="card-members">${icon('plus')} Add</button>`;
            })
          );
          $('[data-manage-members]', pop).addEventListener('click', () => {
            closePopover();
            openMembersDialog();
          });
        },
      }
    );
  }

  function openDuePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Due date</div>
       <div class="field"><input type="date" data-due-input value="${card.due ? toISODate(card.due) : ''}" /></div>
       <label class="check-row"><input type="checkbox" data-due-done ${card.dueDone ? 'checked' : ''} ${card.due ? '' : 'disabled'} /> Mark complete</label>
       <div class="popover-actions">
         <button class="btn primary sm" data-due-save>Save</button>
         <button class="btn ghost sm" data-due-remove>Remove</button>
       </div>`,
      {
        onMount(pop) {
          const input = $('[data-due-input]', pop);
          const done = $('[data-due-done]', pop);
          input.addEventListener('change', () => {
            done.disabled = !input.value;
          });
          $('[data-due-save]', pop).addEventListener('click', () => {
            if (!input.value) {
              toast('Pick a date first.');
              return;
            }
            card.due = new Date(`${input.value}T12:00:00`).getTime();
            card.dueDone = done.checked;
            card.updatedAt = Date.now();
            logActivity(board, `You set a due date on “${card.title}”`, 'calendar');
            save();
            closePopover();
            render();
            renderModal();
          });
          $('[data-due-remove]', pop).addEventListener('click', () => {
            card.due = null;
            card.dueDone = false;
            card.updatedAt = Date.now();
            save();
            closePopover();
            render();
            renderModal();
          });
        },
      }
    );
  }

  function openCoverPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const images = card.attachments.filter((a) => a.type.startsWith('image/'));
    openPopover(
      anchor,
      `<div class="popover-title">Cover</div>
       <div class="cover-options">
         ${COVER_COLORS.map((c) => `<button class="cover-option" data-cover-color="${c}" style="background:${c}" aria-label="Cover color"></button>`).join('')}
       </div>
       ${
         images.length
           ? `<div class="popover-title" style="padding-top:8px">From attachments</div>
              <div class="cover-options">
                ${images.map((a) => `<button class="cover-thumb" data-cover-att="${a.id}" style="background-image:url('${a.data}')" aria-label="${esc(a.name)}"></button>`).join('')}
              </div>`
           : ''
       }
       <div class="popover-actions"><button class="btn ghost sm" data-cover-remove>Remove cover</button></div>`,
      {
        onMount(pop) {
          $$('[data-cover-color]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              card.cover = { type: 'color', value: btn.dataset.coverColor };
              card.updatedAt = Date.now();
              save();
              closePopover();
              render();
              renderModal();
            })
          );
          $$('[data-cover-att]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              const att = card.attachments.find((a) => a.id === btn.dataset.coverAtt);
              if (!att) return;
              card.cover = { type: 'image', value: att.data };
              card.updatedAt = Date.now();
              save();
              closePopover();
              render();
              renderModal();
            })
          );
          $('[data-cover-remove]', pop).addEventListener('click', () => {
            card.cover = null;
            card.updatedAt = Date.now();
            save();
            closePopover();
            render();
            renderModal();
          });
        },
      }
    );
  }

  function openMovePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card, list } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Move card</div>
       ${board.lists
         .map(
           (l) => `<button class="menu-item" data-move-to="${l.id}" ${l.id === list.id ? 'style="opacity:.55"' : ''}>${icon('board')}<span>${esc(l.title)}</span>${l.id === list.id ? '<span class="muted" style="margin-left:auto;font-size:11px">current</span>' : ''}</button>`
         )
         .join('')}`,
      {
        onMount(pop) {
          $$('[data-move-to]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              const targetId = btn.dataset.moveTo;
              if (targetId === list.id) {
                closePopover();
                return;
              }
              const to = board.lists.find((l) => l.id === targetId);
              if (!to) return;
              list.cards = list.cards.filter((c) => c.id !== card.id);
              to.cards.push(card);
              card.updatedAt = Date.now();
              logActivity(board, `You moved “${card.title}” from ${list.title} to ${to.title}`, 'move');
              save();
              closePopover();
              render();
              renderModal();
              toast(`Moved to ${to.title}`);
            })
          );
        },
      }
    );
  }

  /* ------------------------------ attachments ------------------------------ */
  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function pickAttachments() {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const files = Array.from(input.files || []);
      input.remove();
      if (!files.length) return;
      let added = 0;
      for (const file of files) {
        if (file.size > 1.8 * 1024 * 1024) {
          toast(`“${file.name}” is larger than 1.8 MB.`);
          continue;
        }
        try {
          const data = await readFileAsDataURL(file);
          card.attachments.push({
            id: uid('att'),
            name: file.name,
            size: file.size,
            type: file.type || 'application/octet-stream',
            data,
            ts: Date.now(),
          });
          added++;
        } catch (err) {
          toast(`Could not read “${file.name}”.`);
        }
      }
      if (added) {
        card.updatedAt = Date.now();
        logActivity(board, `You added ${added} attachment${added === 1 ? '' : 's'} to “${card.title}”`, 'paperclip');
        save();
        render();
        renderModal();
        toast(`${added} attachment${added === 1 ? '' : 's'} added`);
      }
    });
    input.click();
  }

  function openAttachmentMenu(anchor, attId) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const att = card.attachments.find((a) => a.id === attId);
    if (!att) return;
    const items = [
      {
        label: 'Download',
        icon: 'download',
        onSelect: () => {
          const a = document.createElement('a');
          a.href = att.data;
          a.download = att.name;
          a.click();
        },
      },
    ];
    if (att.type.startsWith('image/')) {
      items.push({
        label: 'Use as cover',
        icon: 'image',
        onSelect: () => {
          card.cover = { type: 'image', value: att.data };
          card.updatedAt = Date.now();
          save();
          render();
          renderModal();
        },
      });
    }
    items.push({
      label: 'Remove attachment',
      icon: 'trash',
      danger: true,
      onSelect: () => {
        card.attachments = card.attachments.filter((a) => a.id !== att.id);
        if (card.cover?.type === 'image' && card.cover.value === att.data) card.cover = null;
        card.updatedAt = Date.now();
        save();
        render();
        renderModal();
        toast('Attachment removed');
      },
    });
    openMenu(anchor, items);
  }

  /* ------------------------------ card actions ------------------------------ */
  function duplicateCard() {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card, list } = ctx;
    const clone = JSON.parse(JSON.stringify(card));
    clone.id = uid('c');
    clone.title = `${card.title} (copy)`;
    clone.createdAt = Date.now();
    clone.updatedAt = Date.now();
    clone.comments = [];
    clone.checklist = clone.checklist.map((i) => ({ ...i, id: uid('chk') }));
    clone.attachments = clone.attachments.map((a) => ({ ...a, id: uid('att') }));
    list.cards.push(clone);
    logActivity(board, `You duplicated “${card.title}”`, 'copy');
    save();
    ui.modal = { boardId: board.id, cardId: clone.id };
    render();
    renderModal();
    toast('Card duplicated');
  }

  async function deleteCard() {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card, list } = ctx;
    const ok = await confirmDialog({
      title: `Delete “${card.title}”?`,
      message: 'The card, its checklist, comments, and attachments will be removed.',
      confirmText: 'Delete card',
    });
    if (!ok) return;
    const index = list.cards.findIndex((c) => c.id === card.id);
    if (index < 0) return;
    list.cards.splice(index, 1);
    logActivity(board, `You deleted “${card.title}”`, 'trash');
    save();
    ui.modal = null;
    renderModal();
    render();
    toast('Card deleted', {
      action: 'Undo',
      onAction: () => {
        list.cards.splice(index, 0, card);
        save();
        render();
        toast('Card restored');
      },
    });
  }

  function duplicateBoard(board) {
    const clone = JSON.parse(JSON.stringify(board));
    clone.id = uid('b');
    clone.title = `${board.title} (copy)`;
    clone.starred = false;
    clone.createdAt = Date.now();
    clone.lastSeen = Date.now();
    clone.lists = clone.lists.map((list) => ({
      ...list,
      id: uid('l'),
      cards: list.cards.map((card) => ({
        ...card,
        id: uid('c'),
        checklist: card.checklist.map((i) => ({ ...i, id: uid('chk') })),
        attachments: card.attachments.map((a) => ({ ...a, id: uid('att') })),
        comments: card.comments.map((cm) => ({ ...cm, id: uid('cm') })),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })),
    }));
    clone.activity = [{ id: uid('a'), ts: Date.now(), icon: 'copy', text: `You duplicated the board from “${board.title}”` }];
    state.boards.unshift(clone);
    save();
    render();
    toast('Board duplicated');
  }

  /* ------------------------------ list & card menus ------------------------------ */
  function openListMenu(listId, anchor) {
    const board = activeBoard();
    if (!board) return;
    const list = board.lists.find((l) => l.id === listId);
    if (!list) return;
    openMenu(anchor, [
      { label: 'Add card', icon: 'plus', onSelect: () => startAddCard(list.id) },
      {
        label: 'Rename list',
        icon: 'edit',
        onSelect: () => {
          const el = $(`.list[data-list-id="${list.id}"] .list-title`);
          if (el) editInline(el, list.title, (value) => {
            list.title = value;
            save();
          });
        },
      },
      {
        label: 'Sort by due date',
        icon: 'sort',
        onSelect: () => {
          // `due` is an epoch timestamp; undated cards sort to the end.
          list.cards.sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity));
          save();
          render();
          toast('List sorted by due date');
        },
      },
      { sep: true },
      {
        label: 'Delete list',
        icon: 'trash',
        danger: true,
        onSelect: async () => {
          const ok = await confirmDialog({
            title: `Delete list “${list.title}”?`,
            message: `Its ${list.cards.length} card${list.cards.length === 1 ? '' : 's'} will also be deleted.`,
            confirmText: 'Delete list',
          });
          if (!ok) return;
          board.lists = board.lists.filter((l) => l.id !== list.id);
          logActivity(board, `You deleted list “${list.title}”`, 'trash');
          save();
          render();
          toast('List deleted');
        },
      },
    ]);
  }

  function openCardMenu(cardId, anchor) {
    const board = activeBoard();
    if (!board) return;
    const found = getCard(board, cardId);
    if (!found) return;
    const { card, list } = found;
    openMenu(anchor, [
      { label: 'Open card', icon: 'edit', onSelect: () => openCard(card.id) },
      {
        label: 'Move to list…',
        icon: 'move',
        onSelect: () => {
          const items = board.lists
            .filter((l) => l.id !== list.id)
            .map((l) => ({
              label: l.title,
              icon: 'board',
              onSelect: () => {
                list.cards = list.cards.filter((c) => c.id !== card.id);
                l.cards.push(card);
                card.updatedAt = Date.now();
                logActivity(board, `You moved “${card.title}” from ${list.title} to ${l.title}`, 'move');
                save();
                render();
                toast(`Moved to ${l.title}`);
              },
            }));
          if (!items.length) {
            toast('This board only has one list.');
            return;
          }
          openMenu(anchor, items);
        },
      },
      {
        label: 'Duplicate',
        icon: 'copy',
        onSelect: () => {
          const clone = JSON.parse(JSON.stringify(card));
          clone.id = uid('c');
          clone.title = `${card.title} (copy)`;
          clone.createdAt = Date.now();
          clone.updatedAt = Date.now();
          clone.comments = [];
          clone.checklist = clone.checklist.map((i) => ({ ...i, id: uid('chk') }));
          clone.attachments = clone.attachments.map((a) => ({ ...a, id: uid('att') }));
          list.cards.push(clone);
          logActivity(board, `You duplicated “${card.title}”`, 'copy');
          save();
          render();
          toast('Card duplicated');
        },
      },
      { sep: true },
      {
        label: 'Delete card',
        icon: 'trash',
        danger: true,
        onSelect: async () => {
          const ok = await confirmDialog({
            title: `Delete “${card.title}”?`,
            message: 'The card, its checklist, comments, and attachments will be removed.',
            confirmText: 'Delete card',
          });
          if (!ok) return;
          list.cards = list.cards.filter((c) => c.id !== card.id);
          logActivity(board, `You deleted “${card.title}”`, 'trash');
          save();
          render();
          toast('Card deleted');
        },
      },
    ]);
  }

  /* ------------------------------ actions ------------------------------ */
  function handleAction(action, el, e) {
    const board = activeBoard();
    switch (action) {
      case 'go-home':
        ui.view = 'home';
        ui.boardId = null;
        ui.q = '';
        resetFilters();
        closePopover();
        try {
          localStorage.removeItem(LAST_BOARD_KEY);
        } catch (err) {
          /* ignore */
        }
        render();
        return true;

      case 'open-board': {
        const id = el.dataset.id;
        if (!state.boards.some((b) => b.id === id)) return true;
        ui.boardId = id;
        ui.view = 'board';
        ui.q = '';
        resetFilters();
        try {
          localStorage.setItem(LAST_BOARD_KEY, id);
        } catch (err) {
          /* ignore */
        }
        render();
        return true;
      }

      case 'new-board':
        openBoardDialog();
        return true;

      case 'star-board': {
        const target = el.dataset.id ? state.boards.find((b) => b.id === el.dataset.id) : board;
        if (!target) return true;
        target.starred = !target.starred;
        save();
        render();
        return true;
      }

      case 'board-menu':
        openBoardMenu(el.dataset.id, el);
        return true;

      case 'toggle-theme':
        ui.theme = ui.theme === 'light' ? 'dark' : 'light';
        try {
          localStorage.setItem(THEME_KEY, ui.theme);
        } catch (err) {
          /* ignore */
        }
        render();
        return true;

      case 'toggle-notifs':
        toggleNotifications();
        return true;

      case 'clear-search':
        ui.q = '';
        render();
        $('[data-role="search"]')?.focus();
        return true;

      case 'add-list':
        startAddList();
        return true;

      case 'commit-list': {
        const wrap = el.closest('.new-list');
        const input = wrap ? $('input', wrap) : null;
        if (input) commitList(input.value);
        return true;
      }

      case 'cancel-list':
        render();
        return true;

      case 'rename-list': {
        const list = board?.lists.find((l) => l.id === el.dataset.listId);
        if (!list) return true;
        editInline(el, list.title, (value) => {
          list.title = value;
          logActivity(board, `You renamed a list to “${value}”`, 'edit');
          save();
        });
        return true;
      }

      case 'list-menu':
        openListMenu(el.dataset.listId, el);
        return true;

      case 'add-card':
        startAddCard(el.dataset.listId);
        return true;

      case 'commit-card': {
        const composer = el.closest('.composer');
        const ta = composer ? $('textarea', composer) : null;
        if (ta) commitCard(el.dataset.listId, ta.value);
        return true;
      }

      case 'cancel-composer':
        cancelComposer(el.closest('.composer'));
        return true;

      case 'rename-board': {
        if (!board) return true;
        editInline(el, board.title, (value) => {
          board.title = value;
          logActivity(board, `You renamed the board to “${value}”`, 'edit');
          save();
        });
        return true;
      }

      case 'toggle-filters':
        openFilterPopover(el);
        return true;

      case 'open-members':
        openMembersDialog();
        return true;

      case 'remove-filter': {
        const kind = el.dataset.kind;
        if (kind === 'label') ui.filters.labels = ui.filters.labels.filter((id) => id !== el.dataset.id);
        if (kind === 'member') ui.filters.members = ui.filters.members.filter((id) => id !== el.dataset.id);
        if (kind === 'due') ui.filters.due = '';
        refreshFilterUI();
        return true;
      }

      case 'clear-filters':
        resetFilters();
        refreshFilterUI();
        return true;

      /* ---- card modal ---- */
      case 'close-modal':
        closeCard();
        return true;

      case 'card-menu':
        openCardMenu(el.dataset.cardId, el);
        return true;

      case 'card-labels':
        openLabelPicker(el);
        return true;

      case 'card-members':
        openMembersPicker(el);
        return true;

      case 'card-due':
        openDuePicker(el);
        return true;

      case 'card-cover':
        openCoverPicker(el);
        return true;

      case 'card-attachment':
        pickAttachments();
        return true;

      case 'card-move':
        openMovePicker(el);
        return true;

      case 'focus-checklist': {
        const input = $('[data-role="checklist-input"]');
        input?.scrollIntoView({ block: 'center' });
        input?.focus();
        return true;
      }

      case 'duplicate-card':
        duplicateCard();
        return true;

      case 'delete-card':
        deleteCard();
        return true;

      case 'attachment-menu':
        openAttachmentMenu(el, el.dataset.attId);
        return true;

      case 'remove-check': {
        const ctx = modalContext();
        if (!ctx) return true;
        const item = ctx.card.checklist.find((i) => i.id === el.dataset.itemId);
        ctx.card.checklist = ctx.card.checklist.filter((i) => i.id !== el.dataset.itemId);
        ctx.card.updatedAt = Date.now();
        if (item) logActivity(ctx.board, `You removed a checklist item from “${ctx.card.title}”`, 'check-square');
        save();
        render();
        renderModal();
        return true;
      }

      case 'remove-comment': {
        const ctx = modalContext();
        if (!ctx) return true;
        ctx.card.comments = ctx.card.comments.filter((c) => c.id !== el.dataset.commentId);
        ctx.card.updatedAt = Date.now();
        save();
        render();
        renderModal();
        toast('Comment deleted');
        return true;
      }

      default:
        return false;
    }
  }

  /* ------------------------------ event wiring ------------------------------ */
  document.addEventListener(
    'click',
    (e) => {
      if (suppressClick) {
        suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (e.target.matches('[data-modal-backdrop]')) {
        closeCard();
        return;
      }

      const actionEl = e.target.closest('[data-action]');
      if (actionEl && handleAction(actionEl.dataset.action, actionEl, e)) {
        return;
      }

      const cardEl = e.target.closest('.card');
      if (cardEl && !e.target.closest('button, a, input, textarea, label, select')) {
        openCard(cardEl.dataset.cardId);
      }
    },
    true
  );

  document.addEventListener('input', (e) => {
    if (e.target.matches('[data-role="search"]')) {
      ui.q = e.target.value;
      const clear = $('.search-clear');
      if (clear) clear.hidden = !ui.q;
      if (ui.view === 'board') applyBoardFilter();
      else applyHomeFilter();
    }
  });

  document.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-check-item]');
    if (!cb) return;
    const ctx = modalContext();
    if (!ctx) return;
    const item = ctx.card.checklist.find((i) => i.id === cb.dataset.checkItem);
    if (!item) return;
    item.done = cb.checked;
    cb.closest('.check-item')?.classList.toggle('done', item.done);
    ctx.card.updatedAt = Date.now();
    updateChecklistProgress(ctx.card);
    save();
    render();
  });

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (notifEl && !notifEl.contains(e.target) && !e.target.closest('[data-action="toggle-notifs"]')) {
        closeNotifications();
      }
      if (activePopover && !activePopover.contains(e.target)) {
        closePopover();
      }

      if (e.button !== undefined && e.button !== 0) return;
      const grip = e.target.closest('[data-drag-list]');
      if (grip) {
        beginListDrag(e, grip);
        return;
      }
      const cardEl = e.target.closest('.card');
      if (!cardEl) return;
      if (e.target.closest('button, a, input, textarea, select, label')) return;
      beginCardDrag(e, cardEl);
    },
    true
  );

  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const cardEl = e.target.closest?.('.card');
      if (cardEl && !e.target.closest('button, a, input, textarea, select, label')) {
        e.preventDefault();
        openCard(cardEl.dataset.cardId);
        return;
      }
    }
    if (e.key === 'Escape') {
      if (activePopover) {
        closePopover();
        return;
      }
      if (notifEl) {
        closeNotifications();
        return;
      }
      // While typing in the card modal, Escape should leave the field first,
      // not close the whole card.
      const active = document.activeElement;
      if (ui.modal && active?.matches('input, textarea, [contenteditable]') && active.closest('.modal')) {
        active.blur();
        return;
      }
      if (ui.modal) {
        closeCard();
        return;
      }
      if (active?.matches('[data-role="search"]')) {
        if (ui.q) {
          ui.q = '';
          active.value = '';
          const clear = $('.search-clear');
          if (clear) clear.hidden = true;
          if (ui.view === 'board') applyBoardFilter();
          else applyHomeFilter();
        } else {
          active.blur();
        }
        return;
      }
      if (active?.matches('input, textarea')) active.blur();
      return;
    }
    if (e.key === '/' && !e.target.closest('input, textarea, [contenteditable]')) {
      e.preventDefault();
      $('[data-role="search"]')?.focus();
    }
  });

  window.addEventListener('resize', () => closePopover());

  /* ------------------------------ multi-tab sync ------------------------------ */
  function applyExternalState(next) {
    if (!next || !Array.isArray(next.boards)) return;
    if (dragState) return;
    state = next;
    if (ui.boardId && !state.boards.some((b) => b.id === ui.boardId)) {
      ui.view = 'home';
      ui.boardId = null;
    }
    render();
    if (ui.modal) renderModal();
  }

  if (channel) {
    channel.onmessage = () => applyExternalState(loadState());
  }

  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      applyExternalState(JSON.parse(e.newValue));
    } catch (err) {
      /* ignore malformed payloads */
    }
  });

  /* ------------------------------ init ------------------------------ */
  render();
})();
