/* Flowboard — 10-render.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ render ------------------------------ */
  function renderTopbar() {
    const board = activeBoard();
    const unread = board ? board.activity.filter((a) => !a.read && a.ts > (board.lastSeen || 0)).length : 0;
    const searching = ['board', 'work', 'today'].includes(ui.view);
    const dueToday = todayDueCount();
    return `
      <header class="topbar">
        <div class="brand" data-action="go-home" role="button" tabindex="0" aria-label="Flowboard — All boards">
          ${LOGO}
          <span class="brand-name">Flowboard</span>
        </div>
        <div class="topbar-center">
          <div class="search-box">
            ${icon('search')}
            <input data-role="search" type="text" data-i18n="${searching ? 'search.cards' : 'search.boards'}" placeholder="${searching ? 'Search cards…' : 'Search boards…'}" value="${esc(ui.q)}" aria-label="Search" autocomplete="off" />
            <button class="search-clear" data-action="clear-search" aria-label="Clear search" ${ui.q ? '' : 'hidden'}>${icon('x')}</button>
          </div>
        </div>
        <div class="topbar-actions">
          <button class="icon-btn" data-action="undo" title="Undo (Ctrl/⌘+Z)" aria-label="Undo" ${undoStack.length ? '' : 'disabled'}>${icon('undo')}</button>
          <button class="icon-btn" data-action="redo" title="Redo (Ctrl/⌘+Shift+Z)" aria-label="Redo" ${redoStack.length ? '' : 'disabled'}>${icon('redo')}</button>
          ${ui.server.connected ? `<span id="sync-badge" class="sync-badge ${ui.pendingSync ? 'pending' : ''}" title="Sync status">${ui.pendingSync ? 'Sync pending' : 'Synced'}</span><button class="icon-btn" data-action="sync-now" title="Sync now" aria-label="Sync now" ${ui.pendingSync ? '' : 'hidden'}>${icon('repeat')}</button>` : ''}
          ${typeof supabaseConfig === 'function' && supabaseConfig() ? `<span class="conn-dot supabase-dot ${ui.supabaseRealtime === 'live' ? 'is-live' : ''}" title="Supabase: ${esc(ui.supabase || 'connecting')} · realtime ${esc(ui.supabaseRealtime || 'off')}${typeof supabaseHasPending === 'function' && supabaseHasPending() ? ' · queued changes' : ''}"></span><span id="supabase-presence" class="presence" aria-label="Supabase presence"></span>` : ''}
          ${ui.conflicts.length ? `<button class="icon-btn conflict-btn" data-action="open-conflicts" title="${ui.conflicts.length} sync conflict${ui.conflicts.length === 1 ? '' : 's'}" aria-label="${ui.conflicts.length} sync conflicts">${icon('alert')}<span class="notif-dot">${ui.conflicts.length > 9 ? '9+' : ui.conflicts.length}</span></button>` : ''}
          ${!ui.online ? `<span class="offline-badge" title="You are offline — changes stay on this device">${icon('alert')}<span class="label">Offline</span></span>` : ''}
          ${ui.server.connected ? `<span class="conn-dot" title="Connected to ${esc(ui.server.url)}"></span><span class="presence" title="${ui.server.presence.map((p) => esc(p.name)).join(', ')}">${ui.server.presence.map((p) => avatar({ name: p.name, color: '#6366f1' }, 24)).join('')}</span>` : ''}
          <button class="icon-btn" data-action="connect-server" title="Shared workspace" aria-label="Shared workspace">${icon('users')}</button>
          <button class="icon-btn today-btn ${ui.view === 'today' ? 'is-active' : ''}" data-action="open-today" title="Today (T)" aria-label="Today${dueToday ? `, ${dueToday} due` : ''}">${icon('calendar')}${dueToday ? `<span class="today-badge" aria-hidden="true">${dueToday > 9 ? '9+' : dueToday}</span>` : ''}</button>
          <button class="icon-btn" data-action="open-work" title="My work" aria-label="My work">${icon('target')}</button>
          ${deferredInstallPrompt ? `<button class="icon-btn" data-action="install-app" title="Install app" aria-label="Install app">${icon('download')}</button>` : ''}
          <button class="icon-btn" data-action="shortcuts" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">${icon('help')}</button>
          <button class="icon-btn" data-action="toggle-theme" title="Toggle theme" aria-label="Toggle theme">${ui.theme === 'light' ? icon('moon') : icon('sun')}</button>
          <button class="icon-btn" data-action="toggle-contrast" title="Toggle high contrast" aria-label="Toggle high contrast" aria-pressed="${!!ui.highContrast}">${icon('shield')}</button>
          <button class="icon-btn notif" data-action="toggle-notifs" title="Notifications" aria-label="Notifications${unread ? `, ${unread} unread` : ''}">${icon('bell')}${unread ? `<span class="notif-dot">${unread > 9 ? '9+' : unread}</span>` : ''}</button>
          <button class="avatar-btn" data-action="open-members" title="Members" aria-label="Members"><span aria-hidden="true">Y</span></button>
        </div>
      </header>`;
  }

  function boardTile(board) {
    const lists = visibleLists(board);
    const cards = lists.flatMap((l) => visibleCards(l));
    const total = cards.length;
    const doneList = lists.find((l) => /done|complete|published|shipped/i.test(l.title));
    const done = doneList ? visibleCards(doneList).length : cards.filter((c) => c.dueDone).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const dueCount = cards.filter((c) => c.due && !c.dueDone && ['overdue', 'today', 'soon'].includes(dueState(c))).length;
    const people = (board.members || []).slice(0, 3);
    return `
      <div class="board-tile-wrap" data-board-id="${board.id}">
        <button class="board-tile bg-${esc(board.bg)}" ${board.bg === 'custom' ? `style="--board-custom:${esc(board.bgColor || '#6366f1')}"` : ''} ${board.bgImageKey ? `data-blob-key="${esc(board.bgImageKey)}" data-blob-role="bg"` : ''} data-action="open-board" data-id="${board.id}" data-title="${esc(board.title)}">
          <span class="tile-top"><span class="tile-badge" aria-hidden="true">${icon('board')}</span></span>
          <span class="tile-body">
            <span class="tile-title">${esc(board.title)}</span>
            <span class="tile-sub">${lists.length} list${lists.length === 1 ? '' : 's'} · ${total} card${total === 1 ? '' : 's'}</span>
          </span>
          <span class="tile-progress" aria-hidden="true"><i style="width:${pct}%"></i></span>
          <span class="tile-foot">
            <span class="tile-stat">${pct}% done</span>
            ${dueCount ? `<span class="tile-due">${icon('clock')}${dueCount} due</span>` : ''}
            ${people.length ? `<span class="tile-avatars" aria-hidden="true">${people.map((m) => avatar(m, 20)).join('')}</span>` : `<span class="tile-open" aria-hidden="true">Open ${icon('move')}</span>`}
          </span>
        </button>
        <span class="tile-actions" data-board-id="${board.id}">
          <button class="tile-star ${board.starred ? 'is-starred' : ''}" data-action="star-board" data-id="${board.id}" title="${board.starred ? 'Unstar' : 'Star'} board" aria-label="${board.starred ? 'Unstar' : 'Star'} ${esc(board.title)}" aria-pressed="${!!board.starred}">${icon(board.starred ? 'star-filled' : 'star')}</button>
          <button class="tile-menu" data-action="board-menu" data-id="${board.id}" title="Board menu" aria-label="Board menu for ${esc(board.title)}">${icon('dots')}</button>
        </span>
      </div>`;
  }

  function renderSearchResults() {
    const groups = visibleBoards()
      .map((board) => ({
        board,
        cards: board.lists.flatMap((l) => l.cards).filter((c) => !c.archived && cardMatches(board, c)),
      }))
      .filter((g) => g.cards.length);
    const total = groups.reduce((n, g) => n + g.cards.length, 0);
    if (!total) return '<p class="empty-state">No cards match your search.</p>';
    return `<section class="search-results">
      <h2>${total} card${total === 1 ? '' : 's'} found</h2>
      ${groups
        .map(
          (g) => `<div class="search-group">
            <div class="search-group-title">${icon('board')} ${esc(g.board.title)} <span class="muted-count">${g.cards.length}</span></div>
            ${g.cards
              .map(
                (c) => `<button class="search-card" data-action="search-result" data-board-id="${g.board.id}" data-card-id="${c.id}">
                  <span>${esc(c.title)}</span>
                  ${c.due ? `<span class="badge due-${dueState(c)}">${fmtDue(c.due)}</span>` : ''}
                </button>`
              )
              .join('')}
          </div>`
        )
        .join('')}
    </section>`;
  }

  function homeGreeting() {
    const h = new Date().getHours();
    if (h < 5) return 'Working late';
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }

  function homeMetrics(boards) {
    let total = 0;
    let done = 0;
    let due = 0;
    let overdue = 0;
    boards.forEach((board) => {
      const lists = visibleLists(board);
      const cards = lists.flatMap((list) => visibleCards(list));
      total += cards.length;
      const doneList = lists.find((l) => /done|complete|published|shipped/i.test(l.title));
      done += doneList ? visibleCards(doneList).length : cards.filter((c) => c.dueDone).length;
      cards.forEach((card) => {
        if (!card.due || card.dueDone) return;
        const state = dueState(card);
        if (state === 'overdue' || state === 'today' || state === 'soon') due++;
        if (state === 'overdue') overdue++;
      });
    });
    return { total, done, due, overdue, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  function homeTodayPanel(cards, indexed) {
    const open = cards.filter((card) => !card.archived);
    const today = open
      .filter((card) => card.due && !card.dueDone && ['overdue', 'today'].includes(dueState(card)))
      .sort((a, b) => a.due - b.due);
    const blocked = open.filter((card) => {
      const board = indexed.get(card.id)?.board;
      return board && typeof isCardBlocked === 'function' && isCardBlocked(board, card).length;
    });
    const doneWeek = open.filter((card) => card.doneAt && card.doneAt >= Date.now() - 7 * DAY).length;
    const inFlight = open.filter((card) => !card.dueDone && !card.doneAt).length;
    const agenda = (today.length ? today : open.filter((card) => card.assignee === 'm_you' || (card.members || []).includes('m_you'))).slice(0, 5);
    const dateLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    const row = (card) => {
      const board = indexed.get(card.id)?.board;
      return `<div class="today-row">
        ${card.due ? `<button class="today-check" data-action="work-toggle-done" data-board-id="${board?.id || ''}" data-card-id="${card.id}" aria-label="Mark complete: ${esc(card.title)}">${icon('check')}</button>` : `<span class="today-dot" aria-hidden="true">${icon('target')}</span>`}
        <button class="today-open" data-action="search-result" data-board-id="${board?.id || ''}" data-card-id="${card.id}">
          <span class="today-title">${esc(card.title)}</span>
          <span class="today-meta">${icon('board')}${esc(board?.title || '')}${card.due ? ` · ${fmtDue(card.due)}` : ''}</span>
        </button>
        ${card.due ? `<span class="badge due-${dueState(card)}">${fmtDue(card.due)}</span>` : ''}
        <div class="today-row-actions">
          <button class="today-action" data-action="focus-card" data-card-id="${card.id}" title="Start a focus session" aria-label="Start a focus session: ${esc(card.title)}">${icon('target')}</button>
          ${card.due && !card.dueDone ? `<button class="today-action" data-action="today-reschedule" data-board-id="${board?.id || ''}" data-card-id="${card.id}" data-days="1" title="Move to tomorrow" aria-label="Move to tomorrow: ${esc(card.title)}">${icon('calendar')}</button>` : ''}
          <button class="today-action ${(state.dock || []).includes(card.id) ? 'is-on' : ''}" data-action="pin-card" data-card-id="${card.id}" title="${(state.dock || []).includes(card.id) ? 'Unpin from focus dock' : 'Pin to focus dock'}" aria-label="${(state.dock || []).includes(card.id) ? 'Unpin' : 'Pin'} ${esc(card.title)} to focus dock" aria-pressed="${(state.dock || []).includes(card.id)}">${icon((state.dock || []).includes(card.id) ? 'star-filled' : 'star')}</button>
        </div>
      </div>`;
    };
    return `<section class="home-today" aria-label="Today">
      <div class="home-today-agenda">
        <header class="home-today-head">
          <span class="home-today-date">${icon('calendar')}${esc(dateLabel)}</span>
          <h2>Today</h2>
          <span class="home-today-sub">${today.length ? `${today.length} due or overdue` : 'Nothing due today'}</span>
          <button class="btn ghost sm home-today-all" data-action="open-today">${icon('calendar')} Open day</button>
          <button class="btn ghost sm" data-action="open-work" aria-label="My work">${icon('target')}<span class="label">My work</span></button>
        </header>
        <div class="today-rows">
          ${agenda.length ? agenda.map(row).join('') : `<div class="widget-empty">${icon('check')}<p>You are clear for today</p><small>Pick something from a board or plan tomorrow.</small></div>`}
        </div>
      </div>
      <aside class="home-today-side">
        <div class="today-stat-grid">
          <div class="today-stat"><strong>${today.length}</strong><span>Due today</span></div>
          <div class="today-stat"><strong>${inFlight}</strong><span>In flight</span></div>
          <div class="today-stat ${blocked.length ? 'warn' : ''}"><strong>${blocked.length}</strong><span>Blocked</span></div>
          <div class="today-stat ok"><strong>${doneWeek}</strong><span>Done this week</span></div>
        </div>
        <button class="today-focus" data-action="focus-timer">${icon('clock')} Start focus session <span class="kbd">F</span></button>
      </aside>
    </section>`;
  }

  function renderHome() {
    const q = ui.q.trim();
    const boards = visibleBoards();
    const ws = state.workspaces.find((w) => w.id === ui.workspaceId);
    const wsName = ws?.title || 'Workspace';
    const metrics = homeMetrics(boards);
    const ring = 2 * Math.PI * 52;
    const offset = ring * (1 - metrics.pct / 100);
    const indexed = new Map();
    boards.forEach((board) => board.lists.forEach((list) => list.cards.forEach((card) => indexed.set(card.id, { board, list }))));
    const allCards = boards.flatMap((b) => visibleLists(b).flatMap((l) => visibleCards(l)));
    const dueSoon = allCards
      .filter((c) => c.due && !c.dueDone && ['overdue', 'today', 'soon'].includes(dueState(c)))
      .sort((a, b) => a.due - b.due)
      .slice(0, 6);
    const mine = allCards.filter((c) => c.assignee === 'm_you' || (c.members || []).includes('m_you')).slice(0, 6);
    const recent = boards
      .flatMap((b) => (b.activity || []).slice(0, 3).map((a) => ({ ...a, boardTitle: b.title })))
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 5);
    const cardRow = (card) => {
      const board = indexed.get(card.id)?.board;
      return `<button class="home-row" data-action="search-result" data-board-id="${board?.id || ''}" data-card-id="${card.id}">
        <span class="home-row-main"><span class="home-row-title">${esc(card.title)}</span><span class="home-row-meta">${icon('board')}${esc(board?.title || '')}</span></span>
        ${card.due ? `<span class="badge due-${dueState(card)}">${fmtDue(card.due)}</span>` : ''}
      </button>`;
    };
    const widget = (iconName, title, count, body, tone = '', action = '') => `
      <section class="home-widget ${tone}">
        <header class="home-widget-head"><span class="widget-icon">${icon(iconName)}</span><h2>${title}</h2>${count ? `<span class="widget-count">${count}</span>` : ''}${action ? `<button class="widget-action" data-action="${action}" aria-label="View all ${title.toLowerCase()}">View all ${icon('move')}</button>` : ''}</header>
        <div class="home-widget-body">${body}</div>
      </section>`;
    const stat = (iconName, value, label, tone = '') => `
      <div class="home-stat ${tone}">
        <span class="stat-icon">${icon(iconName)}</span>
        <div><strong>${value}</strong><span>${label}</span></div>
      </div>`;
    return `
      <main class="home">
        <div id="search-results-slot">${q ? renderSearchResults() : ''}</div>
        <section class="home-hero">
          <div class="home-hero-main">
            <p class="home-eyebrow">${icon('sparkle')} ${esc(wsName)}</p>
            <h1>${homeGreeting()}, You</h1>
            <p class="home-sub">${metrics.due ? `You have <strong>${metrics.due}</strong> card${metrics.due === 1 ? '' : 's'} that need attention across ${boards.length} board${boards.length === 1 ? '' : 's'}.` : `Everything is on track across ${boards.length} board${boards.length === 1 ? '' : 's'}.`}</p>
            <div class="home-hero-actions">
              <button class="btn primary" data-action="new-board">${icon('plus')} Create board</button>
              <button class="btn ghost" data-action="board-starters">${icon('inbox')} From template</button>
            </div>
          </div>
          <div class="home-hero-side">
            <div class="hero-ring" style="--ring:${ring};--offset:${offset}" role="img" aria-label="${metrics.pct}% complete">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle class="ring-track" cx="60" cy="60" r="52"></circle>
                <circle class="ring-fill" cx="60" cy="60" r="52" style="stroke-dasharray:${ring};stroke-dashoffset:${offset}"></circle>
              </svg>
              <span><strong>${metrics.pct}%</strong><small>complete</small></span>
            </div>
          </div>
        </section>
        ${homeTodayPanel(allCards, indexed)}
        <section class="home-stats" aria-label="Workspace summary">
          ${stat('board', boards.length, `board${boards.length === 1 ? '' : 's'}`, 'tone-accent')}
          ${stat('inbox', metrics.total, `card${metrics.total === 1 ? '' : 's'} in flight`)}
          ${stat('clock', metrics.due, 'due soon', metrics.overdue ? 'tone-warn' : '')}
          ${stat('check', metrics.done, 'completed', 'tone-ok')}
        </section>
        ${typeof heatmapHtml === 'function' ? heatmapHtml(boards) : ''}
        <div class="home-toolbar">
          <div class="home-toolbar-title"><h2 data-i18n="home.title">Your boards</h2><span class="home-count" id="home-count">${boards.length}</span></div>
          <div class="home-actions">
            <button class="workspace-chip" data-action="workspace-menu" title="Switch workspace">${icon('folder')}<span>${esc(wsName)}</span>${icon('chevron')}</button>
            <button class="btn ghost sm" data-action="marketplace" title="Template marketplace" aria-label="Template marketplace">${icon('grid')}<span class="label">Marketplace</span></button>
            <button class="btn ghost sm" data-action="open-portfolio" title="Workspace portfolio" aria-label="Workspace portfolio">${icon('activity')}<span class="label">Portfolio</span></button>
            <button class="btn ghost sm" data-action="community-boards" title="Community boards" aria-label="Community boards">${icon('users')}<span class="label">Community</span></button>
            <button class="btn ghost sm" data-action="import-trello" title="Import a Trello JSON export" aria-label="Import a Trello JSON export">${icon('folder')}<span class="label">Import</span></button>
            <button class="btn ghost sm" data-action="export-all" title="Download all boards as JSON" aria-label="Export all boards">${icon('download')}<span class="label">Export</span></button>
            ${state.boards.some((b) => b.archived) ? `<button class="btn ghost sm" data-action="archived-boards" title="Restore archived boards" aria-label="Archived boards">${icon('archive')}<span class="label">Archived</span></button>` : ''}
          </div>
        </div>
        <div class="board-grid">
          ${boards.map(boardTile).join('')}
          <button class="board-tile new" data-action="new-board">${icon('plus')}<span>Create board</span><small>Start from scratch</small></button>
        </div>
        <p class="empty-state" id="homeEmpty" hidden>No boards match your search.</p>
        <section class="home-insights" aria-label="Workspace insights">
          ${widget('clock', 'Due soon', dueSoon.length, dueSoon.length ? dueSoon.map(cardRow).join('') : `<div class="widget-empty">${icon('check')}<p>Nothing due soon</p><small>Your deadlines are under control.</small></div>`, 'tone-warn')}
          ${widget('user', 'Assigned to you', mine.length, mine.length ? mine.map(cardRow).join('') : `<div class="widget-empty">${icon('target')}<p>No cards assigned</p><small>Pick something up from a board.</small></div>`, '', 'open-work')}
          ${widget('activity', 'Recent activity', '', recent.length ? recent.map((a) => `<div class="home-activity-row">${icon(a.icon)}<span class="home-activity-text">${esc(a.text)}</span><time>${timeAgo(a.ts)}</time></div>`).join('') : `<div class="widget-empty">${icon('activity')}<p>No activity yet</p><small>Changes will show up here.</small></div>`)}
        </section>
      </main>`;
  }

  function workItems(includeDone = false) {
    const items = [];
    visibleBoards().forEach((board) => {
      visibleLists(board).forEach((list) => {
        visibleCards(list).forEach((card) => {
          if (card.assignee !== 'm_you' && !(card.members || []).includes('m_you')) return;
          if (!includeDone && card.dueDone) return;
          items.push({ card, board, list });
        });
      });
    });
    return items;
  }

  function todayDueCount() {
    let count = 0;
    visibleBoards().forEach((board) => {
      visibleLists(board).forEach((list) => {
        visibleCards(list).forEach((card) => {
          if (card.due && !card.dueDone && ['overdue', 'today'].includes(dueState(card))) count++;
        });
      });
    });
    return count;
  }

  function todayAgendaItems() {
    const items = [];
    visibleBoards().forEach((board) => {
      visibleLists(board).forEach((list) => {
        visibleCards(list).forEach((card) => {
          const mine = card.assignee === 'm_you' || (card.members || []).includes('m_you');
          if (card.due || (mine && !card.dueDone)) items.push({ card, board, list, mine });
        });
      });
    });
    return items;
  }

  function renderWork() {
    const items = workItems(ui.workShowDone);
    const groups = groupWorkCards(items.map((item) => item.card));
    const byCard = new Map(items.map((item) => [item.card.id, item]));
    const openCount = workItems(false).length;
    const row = ({ card, board, list }) => {
      const labels = card.labels.map((id) => board.labels.find((l) => l.id === id)).filter(Boolean).slice(0, 3);
      const search = `${card.title} ${board.title} ${list.title} ${labels.map((l) => l.name).join(' ')}`.toLowerCase();
      return `<div class="work-row" data-search="${esc(search)}">
        <button class="work-check ${card.dueDone ? 'is-done' : ''}" data-action="work-toggle-done" data-board-id="${board.id}" data-card-id="${card.id}" title="${card.dueDone ? 'Mark incomplete' : 'Mark complete'}" aria-label="${card.dueDone ? 'Mark incomplete' : 'Mark complete'}: ${esc(card.title)}" ${card.due ? '' : 'disabled'}>${icon(card.dueDone ? 'check-square' : 'check')}</button>
        <button class="work-open" data-action="search-result" data-board-id="${board.id}" data-card-id="${card.id}">
          <span class="work-row-main">
            <span class="work-title">${esc(card.title)}</span>
            <span class="work-meta">${icon('board')}${esc(board.title)} · ${esc(list.title)}${labels.length ? ` · ${labels.map((l) => esc(l.name)).join(', ')}` : ''}</span>
          </span>
          ${card.due ? `<span class="badge due-${dueState(card)}">${fmtDue(card.due)}</span>` : ''}
          ${icon('arrow-left')}
        </button>
      </div>`;
    };
    const group = (key, title, iconName, tone = '') => {
      const cards = groups[key];
      if (!cards.length) return '';
      return `<section class="work-group ${tone}">
        <header class="work-group-head"><span class="work-group-icon">${icon(iconName)}</span><h2>${title}</h2><span class="work-group-count">${cards.length}</span></header>
        <div class="work-rows">${cards.map((card) => row(byCard.get(card.id))).join('')}</div>
      </section>`;
    };
    return `
      <main class="work-view">
        <div class="work-head">
          <div>
            <p class="home-eyebrow">${icon('target')} Focus</p>
            <h1>My work</h1>
            <p class="work-sub">${openCount} open card${openCount === 1 ? '' : 's'} assigned to you across ${visibleBoards().length} board${visibleBoards().length === 1 ? '' : 's'}.</p>
          </div>
          <div class="work-actions">
            <button class="btn ghost sm ${ui.workShowDone ? 'active' : ''}" data-action="work-toggle-completed">${icon('check-square')} ${ui.workShowDone ? 'Hide completed' : 'Show completed'}</button>
            <button class="btn ghost sm" data-action="go-home">${icon('board')} All boards</button>
          </div>
        </div>
        <div class="work-groups">
          ${group('overdue', 'Overdue', 'alert', 'tone-danger')}
          ${group('today', 'Today', 'clock', 'tone-warn')}
          ${group('week', 'Next 7 days', 'calendar')}
          ${group('later', 'Later', 'calendar')}
          ${group('noDate', 'No due date', 'inbox')}
          ${group('done', 'Completed', 'check', 'tone-ok')}
        </div>
        <div class="work-empty" id="workEmpty" ${ui.q ? '' : 'hidden'}>${icon('search')}<p>No cards match your search.</p></div>
        ${!items.length ? `<div class="work-empty work-empty-all">${icon('target')}<h2>Nothing assigned to you</h2><p>Assign yourself to a card on any board and it will appear here.</p><button class="btn primary" data-action="go-home">${icon('board')} Browse boards</button></div>` : ''}
      </main>`;
  }

  function renderToday() {
    const filterCount = todayFilterCount();
    const filtering = filterCount > 0;
    const items = todayAgendaItems().filter(({ card }) => todayCardMatches(card));
    const groups = { overdue: [], today: [], tomorrow: [], week: [], later: [], unscheduled: [], done: [] };
    items.forEach(({ card }) => {
      if (card.dueDone) {
        if ((card.updatedAt || 0) >= todayStart()) groups.done.push(card);
        return;
      }
      if (!card.due) {
        groups.unscheduled.push(card);
        return;
      }
      const diff = Math.round((startOfDay(card.due) - todayStart()) / DAY);
      if (diff < 0) groups.overdue.push(card);
      else if (diff === 0) groups.today.push(card);
      else if (diff === 1) groups.tomorrow.push(card);
      else if (diff <= 7) groups.week.push(card);
      else groups.later.push(card);
    });
    ['overdue', 'today', 'tomorrow', 'week', 'later'].forEach((key) => groups[key].sort((a, b) => a.due - b.due));
    groups.unscheduled.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    groups.done.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const byCard = new Map(items.map((item) => [item.card.id, item]));
    const dueToday = groups.overdue.length + groups.today.length;
    const planned = dueToday + groups.done.length;
    const pct = planned ? Math.round((groups.done.length / planned) * 100) : 0;
    const archivedToday = visibleBoards().reduce(
      (n, b) => n + (b.activity || []).filter((entry) => entry.icon === 'archive' && entry.cardId && entry.ts >= todayStart()).length,
      0
    );
    const dateLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    const row = (card) => {
      const item = byCard.get(card.id);
      if (!item) return '';
      const { board, list } = item;
      const labels = card.labels.map((id) => board.labels.find((l) => l.id === id)).filter(Boolean).slice(0, 3);
      const pinned = (state.dock || []).includes(card.id);
      const search = `${card.title} ${board.title} ${list.title} ${labels.map((l) => l.name).join(' ')}`.toLowerCase();
      const diff = card.due ? Math.round((startOfDay(card.due) - todayStart()) / DAY) : null;
      const days = diff !== null && diff <= 0 ? 1 : 0;
      const rescheduleLabel = diff === null ? 'Schedule for today' : days === 0 ? 'Move to today' : 'Move to tomorrow';
      const cursor = ui.todayCursor === card.id;
      return `<div class="work-row today-row${cursor ? ' is-cursor' : ''}" data-search="${esc(search)}" data-card-id="${card.id}" tabindex="-1">
        <button class="work-check ${card.dueDone ? 'is-done' : ''}" data-action="work-toggle-done" data-board-id="${board.id}" data-card-id="${card.id}" title="${card.dueDone ? 'Mark incomplete' : 'Mark complete'}" aria-label="${card.dueDone ? 'Mark incomplete' : 'Mark complete'}: ${esc(card.title)}" ${card.due ? '' : 'disabled'}>${icon(card.dueDone ? 'check-square' : 'check')}</button>
        <button class="work-open" data-action="search-result" data-board-id="${board.id}" data-card-id="${card.id}">
          <span class="work-row-main">
            <span class="work-title">${esc(card.title)}</span>
            <span class="work-meta">${icon('board')}${esc(board.title)} · ${esc(list.title)}${labels.length ? ` · ${labels.map((l) => esc(l.name)).join(', ')}` : ''}</span>
          </span>
          ${card.dueDone ? `<span class="badge due-done">Done</span>` : card.due ? `<span class="badge due-${dueState(card)}">${fmtDue(card.due)}</span>` : ''}
        </button>
        <span class="today-row-actions">
          ${card.dueDone ? '' : `<button class="today-action" data-action="focus-card" data-card-id="${card.id}" title="Start a focus session" aria-label="Start a focus session: ${esc(card.title)}">${icon('target')}</button>
          <button class="today-action" data-action="${days === 0 ? 'today-schedule' : 'today-reschedule'}" data-board-id="${board.id}" data-card-id="${card.id}" data-days="${days}" title="${rescheduleLabel}" aria-label="${rescheduleLabel}: ${esc(card.title)}">${icon(days === 0 ? 'clock' : 'calendar')}</button>`}
          <button class="today-action ${pinned ? 'is-on' : ''}" data-action="pin-card" data-card-id="${card.id}" title="${pinned ? 'Unpin from focus dock' : 'Pin to focus dock'}" aria-label="${pinned ? 'Unpin' : 'Pin'} ${esc(card.title)} to focus dock" aria-pressed="${pinned}">${icon(pinned ? 'star-filled' : 'star')}</button>
        </span>
      </div>`;
    };
    const group = (key, title, iconName, tone = '') => {
      let cards = groups[key];
      if (!cards.length) return '';
      if (key === 'unscheduled') cards = cards.slice(0, 6);
      return `<section class="work-group today-group ${tone}" data-group="${key}">
        <header class="work-group-head"><span class="work-group-icon">${icon(iconName)}</span><h2>${title}</h2><span class="work-group-count">${groups[key].length}</span>${key === 'done' ? `<button class="btn ghost sm work-group-clear" data-action="today-clear-done">${icon('archive')} Clear</button>` : ''}</header>
        <div class="work-rows">${cards.map(row).join('')}</div>
      </section>`;
    };
    const hasAny = Object.values(groups).some((cards) => cards.length);
    const wrapVisible = groups.done.length || archivedToday || groups.tomorrow.length;
    const wrapPhrase = groups.done.length && groups.done.length >= dueToday ? 'Day wrapped — nice work.' : groups.done.length ? 'Good progress today.' : 'Ready to wrap up?';
    const wrapCard = (card) => {
      const item = byCard.get(card.id);
      if (!item) return '';
      return `<button class="today-wrap-card" data-action="search-result" data-board-id="${item.board.id}" data-card-id="${card.id}">
        <span class="today-wrap-title">${esc(card.title)}</span>
        <small>${esc(item.board.title)}</small>
      </button>`;
    };
    return `
      <main class="work-view today-view">
        <div class="work-head">
          <div>
            <p class="home-eyebrow">${icon('calendar')} Daily plan</p>
            <h1>Today</h1>
            <p class="work-sub">${esc(dateLabel)} · ${dueToday} due or overdue${groups.done.length ? ` · ${groups.done.length} completed` : ''}</p>
            <p class="today-kbd"><kbd>J</kbd><kbd>K</kbd> move · <kbd>X</kbd> done · <kbd>S</kbd> reschedule · <kbd>P</kbd> pin · <kbd>F</kbd> focus</p>
          </div>
          <div class="work-actions">
            <button class="btn ghost sm ${filtering ? 'active' : ''}" data-action="today-filters">${icon('filter')}<span class="label">Filter</span><span class="pill-count" data-today-filter-count ${filterCount ? '' : 'hidden'}>${filterCount}</span></button>
            <button class="btn ghost sm" data-action="open-work">${icon('target')} My work</button>
            <button class="btn ghost sm" data-action="focus-timer">${icon('clock')} Focus</button>
            <button class="btn ghost sm" data-action="go-home">${icon('board')} All boards</button>
          </div>
        </div>
        <div class="today-summary">
          <div class="today-tile ${groups.overdue.length ? 'warn' : ''}" data-action="open-today" role="button" tabindex="0" aria-label="Open Today"><strong>${groups.overdue.length}</strong><span>Overdue</span></div>
          <div class="today-tile"><strong>${groups.today.length}</strong><span>Due today</span></div>
          <div class="today-tile ok"><strong>${groups.done.length}</strong><span>Done today</span></div>
          <div class="today-tile"><strong>${groups.tomorrow.length + groups.week.length}</strong><span>Next 7 days</span></div>
        </div>
        <div class="today-progress">
          <span class="today-progress-label"><strong>${groups.done.length}</strong> of ${planned} planned done today</span>
          <span class="today-progress-bar" role="progressbar" aria-label="Today progress" aria-valuemin="0" aria-valuemax="${planned}" aria-valuenow="${groups.done.length}"><i style="width:${pct}%"></i></span>
        </div>
        <div id="today-filter-bar-slot">${todayFilterChips()}</div>
        <div class="work-groups">
          ${group('overdue', 'Overdue', 'alert', 'tone-danger')}
          ${group('today', 'Today', 'clock', 'tone-warn')}
          ${group('tomorrow', 'Tomorrow', 'calendar')}
          ${group('week', 'Next 7 days', 'calendar')}
          ${group('later', 'Later', 'calendar')}
          ${group('unscheduled', 'Needs a date', 'inbox')}
          ${group('done', 'Completed today', 'check', 'tone-ok')}
        </div>
        ${wrapVisible ? `<section class="today-wrap" aria-label="Daily wrap-up">
          <div class="today-wrap-main">
            <p class="home-eyebrow">${icon('sun')} Daily wrap-up</p>
            <h2>${wrapPhrase}</h2>
            <p class="today-wrap-sub">${groups.done.length} completed today · ${archivedToday} archived · ${groups.tomorrow.length} due tomorrow</p>
            <div class="today-wrap-stats">
              <div><strong>${groups.done.length}</strong><span>Done</span></div>
              <div><strong>${archivedToday}</strong><span>Archived</span></div>
              <div><strong>${groups.tomorrow.length}</strong><span>Tomorrow</span></div>
            </div>
            <div class="today-wrap-actions">
              <button class="btn primary sm" data-action="today-clear-done" ${groups.done.length ? '' : 'disabled'}>${icon('archive')} Clear completed</button>
              <button class="btn ghost sm" data-action="focus-timer">${icon('clock')} Focus</button>
            </div>
          </div>
          <div class="today-wrap-tomorrow">
            <div class="today-wrap-label">${icon('calendar')} Tomorrow</div>
            ${groups.tomorrow.length ? groups.tomorrow.slice(0, 4).map(wrapCard).join('') : `<p class="today-wrap-empty">Nothing scheduled for tomorrow yet.</p>`}
            ${groups.tomorrow.length > 4 ? `<p class="today-wrap-more">+${groups.tomorrow.length - 4} more</p>` : ''}
          </div>
        </section>` : ''}
        <div class="work-empty" id="workEmpty" ${ui.q ? '' : 'hidden'}>${icon('search')}<p>No cards match your search.</p></div>
        ${!hasAny
          ? filtering
            ? `<div class="work-empty work-empty-all">${icon('filter')}<h2>No cards match these filters</h2><p>Clear the filters to see the full day.</p><button class="btn ghost" data-action="clear-today-filters">${icon('x')} Clear filters</button></div>`
            : `<div class="work-empty work-empty-all">${icon('check')}<h2>You are clear for today</h2><p>Pick something from a board or schedule the next piece of work.</p><button class="btn primary" data-action="go-home">${icon('board')} Browse boards</button></div>`
          : ''}
      </main>`;
  }

  function renderPortfolio() {
    const boards = visibleBoards();
    const summary = portfolioSummary(boards);
    const milestones = boards
      .flatMap((board) => [
        ...(board.goals || []).filter((g) => g.target).map((g) => ({ title: g.title, date: g.target, board, kind: 'Goal' })),
        ...(board.sprints || []).filter((s) => s.active && s.end).map((s) => ({ title: s.title, date: s.end, board, kind: 'Sprint' })),
      ])
      .filter((m) => m.date >= Date.now() - DAY)
      .sort((a, b) => a.date - b.date)
      .slice(0, 6);
    const stat = (iconName, value, label) => `<div class="portfolio-stat"><span class="stat-icon">${icon(iconName)}</span><div><strong>${value}</strong><span>${label}</span></div></div>`;
    return `
      <main class="portfolio-view">
        <div class="work-head">
          <div>
            <p class="home-eyebrow">${icon('grid')} Workspace</p>
            <h1>Portfolio</h1>
            <p class="work-sub">Progress across ${summary.boards} board${summary.boards === 1 ? '' : 's'} in this workspace.</p>
          </div>
          <div class="work-actions"><button class="btn ghost sm" data-action="portfolio-forecast">${icon('bar-chart')} Forecast</button><button class="btn ghost sm" data-action="go-home">${icon('board')} All boards</button></div>
        </div>
        <section class="portfolio-stats" aria-label="Portfolio summary">
          ${stat('board', summary.boards, 'boards')}
          ${stat('check-square', summary.done, 'cards done')}
          ${stat('zap', summary.points, 'story points')}
          ${stat('target', summary.goals, 'goals')}
          ${stat('repeat', summary.sprints, 'active sprints')}
          ${stat('clock', summary.due, 'due in 7 days')}
        </section>
        <div class="portfolio-grid">
          ${boards.map((board) => {
            const lists = visibleLists(board);
            const cards = lists.flatMap((list) => visibleCards(list));
            const pct = portfolioSummary([board]).pct;
            const sprint = (board.sprints || []).find((s) => s.active);
            return `<button class="portfolio-board" data-action="open-board" data-id="${board.id}">
              <span class="portfolio-board-top"><strong>${esc(board.title)}</strong><span class="portfolio-pct">${pct}%</span></span>
              <span class="tile-progress"><i style="width:${pct}%"></i></span>
              <span class="portfolio-board-meta">${lists.length} lists · ${cards.length} cards · ${(board.goals || []).length} goals${sprint ? ` · ${esc(sprint.title)}` : ''}</span>
            </button>`;
          }).join('') || '<p class="empty-note">No boards in this workspace.</p>'}
        </div>
        <section class="portfolio-milestones">
          <header class="work-group-head"><span class="work-group-icon">${icon('calendar')}</span><h2>Upcoming milestones</h2><span class="work-group-count">${milestones.length}</span></header>
          ${milestones.length ? milestones.map((m) => `<div class="home-activity-row">${icon(m.kind === 'Goal' ? 'target' : 'repeat')}<span class="home-activity-text"><strong>${esc(m.kind)}</strong> · ${esc(m.title)} · ${esc(m.board.title)}</span><time>${fmtDue(m.date)}</time></div>`).join('') : '<p class="empty-note">No goals or active sprint dates yet.</p>'}
        </section>
      </main>`;
  }

  function renderList(board, list, cardFilter) {
    const cards = visibleCards(list).filter(cardFilter || (() => true));
    const page = ui.listPages[list.id] || 1;
    const limit = page * 150;
    const collapsed = cards.length > limit;
    const shown = collapsed ? cards.slice(0, limit) : cards;
    return `
      <section class="list ${cards.length > 60 ? 'virtualized' : ''}" data-list-id="${list.id}">
        <header class="list-head">
          <button class="list-grip" data-drag-list="${list.id}" title="Drag list" aria-label="Drag list">${icon('grip')}</button>
          <h2 class="list-title" data-action="rename-list" data-list-id="${list.id}" title="Rename list">${esc(list.title)}</h2>
          ${typeof wipBadge === 'function' ? wipBadge(list) : ''}
          <span class="list-count" data-count="${list.id}">${cards.length}</span>
          <button class="icon-btn small" data-action="list-menu" data-list-id="${list.id}" aria-label="List actions">${icon('dots')}</button>
        </header>
        <div class="cards" data-cards="${list.id}">
          ${shown.map((card) => renderCard(board, card)).join('')}
          ${collapsed ? `<button class="load-sentinel" data-action="expand-list" data-list-id="${list.id}">${icon('chevron')} Load ${Math.min(150, cards.length - limit)} more cards</button>` : ''}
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
          .map((l) => `<span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span>`)
          .join('')}</div>`
      : '';
    const done = card.checklist.filter((i) => i.done).length;
    const due = card.due
      ? `<span class="badge due-${dueState(card)}">${icon(card.dueDone ? 'check' : 'clock')}${fmtDue(card.due)}</span>`
      : '';
    const start = card.start ? `<span class="badge" title="Starts ${fmtDue(card.start)}">${icon('calendar')}${fmtDue(card.start)}</span>` : '';
    const geo = card.geo ? `<span class="badge" title="Location: ${esc(card.geo.label || '')}">${icon('pin')}</span>` : '';
    const badges = [
      typeof cardTypeBadge === 'function' ? cardTypeBadge(card) : '',
      typeof priorityBadge === 'function' ? priorityBadge(card) : '',
      typeof blockedBadge === 'function' ? blockedBadge(board, card) : '',
      due,
      start,
      geo,
      card.desc ? `<span class="badge" title="This card has a description">${icon('align')}</span>` : '',
      card.checklist.length ? `<span class="badge" title="Checklist">${icon('check-square')}${done}/${card.checklist.length}</span>` : '',
      card.comments.length ? `<span class="badge" title="Comments">${icon('message')}${card.comments.length}</span>` : '',
      card.attachments.length ? `<span class="badge" title="Attachments">${icon('paperclip')}${card.attachments.length}</span>` : '',
      cardTimeTotal(card) ? `<span class="badge" title="Time logged">${icon('clock')}${fmtDuration(cardTimeTotal(card))}</span>` : '',
      card.links?.length ? `<span class="badge" title="Linked cards">${icon('link')}${card.links.length}</span>` : '',
      card.votes?.length ? `<span class="badge" title="Votes">${icon('heart')}${card.votes.length}</span>` : '',
      subcardStats(board, card).subs.length ? `<span class="badge" title="Subcards">${icon('check-square')}${subcardStats(board, card).done}/${subcardStats(board, card).steps}</span>` : '',
      cardRisk(board, card).score >= 50 ? `<span class="badge due-overdue" title="At risk: ${esc(cardRisk(board, card).reasons.join(', '))}">${icon('alert')}</span>` : '',
      card.points ? `<span class="badge" title="Story points">${card.points}pt</span>` : '',
      ...(board.fields || [])
        .filter((field) => field.showOnCard)
        .map((field) => {
          const label = fieldDisplayValue(field, card, board);
          return label ? `<span class="badge field-badge" title="${esc(field.name)}: ${esc(label)}">${esc(field.name)}: ${esc(label)}</span>` : '';
        }),
      board.incident?.active ? `<span class="badge due-overdue" title="Incident active">${esc(board.incident.severity)}</span>` : '',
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
        : String(card.cover.value).startsWith('data:')
          ? `<div class="card-cover image" style="background-image:url('${card.cover.value}')"></div>`
          : `<div class="card-cover image" data-blob-key="${esc(card.cover.value)}" data-blob-thumb="1" data-blob-role="bg"></div>`
      : '';
    return `
      <article class="card ${ui.selection.has(card.id) ? 'is-selected' : ''}" data-card-id="${card.id}" tabindex="0" aria-label="${esc(card.title)}">
        ${cover}
        ${labelHtml}
        <div class="card-title">${esc(card.title)}</div>
        ${(card.stickers || []).length ? `<div class="card-stickers">${card.stickers.map((s) => `<span class="sticker-chip">${esc(s)}</span>`).join('')}</div>` : ''}
        ${badges || memberHtml ? `<div class="card-meta">${badges}${memberHtml ? `<span class="spacer"></span>${memberHtml}` : ''}</div>` : ''}
        <div class="card-quick" role="toolbar" aria-label="Quick actions for ${esc(card.title)}">
          ${card.due ? `<button data-action="work-toggle-done" data-board-id="${board.id}" data-card-id="${card.id}" title="${card.dueDone ? 'Reopen due date' : 'Complete due date'}" aria-label="${card.dueDone ? 'Reopen due date' : 'Complete due date'}">${icon(card.dueDone ? 'check-square' : 'check')}</button>` : ''}
          <button data-action="open-card" data-card-id="${card.id}" title="Quick open" aria-label="Quick open">${icon('edit')}</button>
          <button data-action="duplicate-card" data-card-id="${card.id}" title="Quick duplicate" aria-label="Quick duplicate">${icon('copy')}</button>
          <button data-action="archive-card" data-card-id="${card.id}" title="Quick archive" aria-label="Quick archive">${icon('archive')}</button>
        </div>
        <button class="card-menu-btn" data-action="card-menu" data-card-id="${card.id}" aria-label="Card actions">${icon('dots')}</button>
      </article>`;
  }

  function renderCalendar(board) {
    const anchor = new Date(ui.calendarMonth || todayStart());
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const first = new Date(year, month, 1);
    const offset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    const start = new Date(year, month, 1 - offset);
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const dayStart = startOfDay(d.getTime());
      const inMonth = d.getMonth() === month;
      const cards = board.lists
        .flatMap((l) => l.cards)
        .filter((c) => !c.archived && c.due && startOfDay(c.due) === dayStart && cardMatches(board, c));
      const external = typeof externalEventsForDay === 'function' ? externalEventsForDay(board, dayStart) : [];
      cells.push(`<div class="cal-day ${inMonth ? '' : 'outside'} ${dayStart === todayStart() ? 'today' : ''}">
        <div class="cal-day-num">${d.getDate()}</div>
        ${cards
          .map(
            (c) => `<button class="cal-card due-${dueState(c)}" data-action="search-result" data-board-id="${board.id}" data-card-id="${c.id}">${esc(c.title)}</button>`
          )
          .join('')}
        ${external.map((event) => `<span class="cal-card cal-external" title="${esc(event.calendar || 'Calendar')} · ${esc(event.title)}">${icon('calendar')}${esc(event.title)}</span>`).join('')}
      </div>`);
    }
    const label = anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    return `<div class="calendar-view">
      <div class="cal-head">
        <button class="btn glass sm" data-action="cal-prev" aria-label="Previous month">${icon('arrow-left')}</button>
        <h2>${label}</h2>
        <button class="btn glass sm" data-action="cal-next" aria-label="Next month">${icon('move')}</button>
        <button class="btn glass sm" data-action="cal-today">Today</button>
      </div>
      <div class="cal-weekdays">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div>
    </div>`;
  }

  function renderTimeline(board) {
    const cards = board.lists
      .flatMap((l) => l.cards)
      .filter((c) => !c.archived && c.due && cardMatches(board, c))
      .sort((a, b) => a.due - b.due);
    if (!cards.length) return '<div class="table-view"><p class="empty-state">No dated cards to show.</p></div>';
    const min = Math.min(...cards.map((c) => Math.min(c.createdAt || c.due, c.due)));
    const max = Math.max(...cards.map((c) => c.due));
    const span = Math.max(1, max - min);
    const pct = (ts) => Math.max(0, Math.min(100, ((ts - min) / span) * 100));
    return `<div class="timeline-view">
      <div class="timeline-head"><strong>${cards.length} dated cards</strong><span>${fmtDue(min)} → ${fmtDue(max)}</span></div>
      ${cards
        .map((c) => {
          const left = pct(Math.min(c.createdAt || c.due, c.due));
          const width = Math.max(2, pct(c.due) - left);
          return `<div class="timeline-row">
            <button class="timeline-name" data-action="search-result" data-board-id="${board.id}" data-card-id="${c.id}">${esc(c.title)}</button>
            <div class="timeline-track">
              <button class="timeline-bar due-${dueState(c)}" style="left:${left}%;width:${width}%" data-action="search-result" data-board-id="${board.id}" data-card-id="${c.id}" title="${esc(c.title)} · due ${fmtDue(c.due)}">
                <span>${fmtDue(c.due)}</span>
              </button>
            </div>
          </div>`;
        })
        .join('')}
    </div>`;
  }

  function renderSwimlanes(board) {
    const lane = ui.swimlane;
    const groups =
      lane.type === 'member'
        ? board.members.map((m) => ({ id: m.id, title: m.name, avatar: avatar(m, 22) }))
        : board.labels.map((l) => ({
            id: l.id,
            title: l.name,
            avatar: `<span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span>`,
          }));
    if (!groups.length) return '<div class="table-view"><p class="empty-state">No members or labels to group by.</p></div>';
    return `<div class="swimlanes">
      ${groups
        .map((g) => {
          const filter = (c) => (lane.type === 'member' ? c.members.includes(g.id) : c.labels.includes(g.id));
          const count = board.lists.reduce((n, l) => n + l.cards.filter((c) => !c.archived && filter(c)).length, 0);
          return `<section class="swimlane">
            <div class="swimlane-title">${g.avatar}<strong>${esc(g.title)}</strong><span class="muted-count">${count}</span></div>
            <div class="swimlane-lists">${visibleLists(board).map((l) => renderList(board, l, filter)).join('')}</div>
          </section>`;
        })
        .join('')}
    </div>`;
  }

  function tableSortValue(row, key, board) {
    const { card, list } = row;
    if (key === 'title') return card.title.toLowerCase();
    if (key === 'list') return list.title.toLowerCase();
    if (key === 'due') return card.due || Infinity;
    if (key === 'priority') return typeof priorityRank === 'function' ? priorityRank(card) : 0;
    if (key === 'points') return Number(card.points) || 0;
    if (key === 'checklist') {
      const items = card.checklist || [];
      return items.length ? items.filter((i) => i.done).length / items.length : 0;
    }
    if (key.startsWith('field:')) {
      const field = (board.fields || []).find((f) => f.id === key.slice(6));
      if (!field) return '';
      if (field.type === 'formula') return evaluateFormula(field.options?.[0] || field.name, card, board) ?? 0;
      if (field.type === 'rollup') return rollupNumeric(card, field) ?? 0;
      const value = card.fieldValues?.[field.id];
      if (field.type === 'number') return Number(value) || 0;
      if (field.type === 'date') return value || Infinity;
      if (field.type === 'checkbox') return value ? 1 : 0;
      if (field.type === 'multi') return Array.isArray(value) ? value.join(', ').toLowerCase() : '';
      return String(value ?? '').toLowerCase();
    }
    return 0;
  }

  function tableGroupValue(row, key, board) {
    const { card, list } = row;
    if (key === 'list') return list.title;
    if (key === 'priority') {
      return card.priority && CARD_PRIORITY_META[card.priority] ? CARD_PRIORITY_META[card.priority].label : 'No priority';
    }
    if (key.startsWith('field:')) {
      const field = (board.fields || []).find((f) => f.id === key.slice(6));
      if (!field) return '—';
      if (field.type === 'formula') return String(evaluateFormula(field.options?.[0] || field.name, card, board) ?? '—');
      if (field.type === 'rollup') return rollupValue(card, field);
      const value = card.fieldValues?.[field.id];
      if (field.type === 'checkbox') return value ? 'Checked' : 'Unchecked';
      if (field.type === 'multi') return Array.isArray(value) && value.length ? value.join(', ') : '—';
      return value == null || value === '' ? '—' : String(value);
    }
    return '';
  }

  function tableSortOptions(board) {
    const current = `${ui.tableSort?.key || 'manual'}:${ui.tableSort?.dir || 'asc'}`;
    const arrow = (key, label) =>
      ['asc', 'desc']
        .map((dir) => `<option value="${key}:${dir}" ${current === `${key}:${dir}` ? 'selected' : ''}>${esc(label)} ${dir === 'asc' ? '↑' : '↓'}</option>`)
        .join('');
    return [
      '<option value="manual">Manual order</option>',
      arrow('title', 'Title'),
      arrow('due', 'Due'),
      arrow('priority', 'Priority'),
      arrow('checklist', 'Checklist'),
      ...(board.fields || []).map((field) => arrow(`field:${field.id}`, field.name)),
    ].join('');
  }

  function tableGroupOptions(board) {
    const current = ui.tableGroup || '';
    return [
      `<option value="" ${current === '' ? 'selected' : ''}>No grouping</option>`,
      `<option value="list" ${current === 'list' ? 'selected' : ''}>List</option>`,
      `<option value="priority" ${current === 'priority' ? 'selected' : ''}>Priority</option>`,
      ...(board.fields || []).map(
        (field) => `<option value="field:${field.id}" ${current === `field:${field.id}` ? 'selected' : ''}>${esc(field.name)}</option>`
      ),
    ].join('');
  }

  function tableCell(column, row, board) {
    const { card, list } = row;
    if (column.key === 'title') {
      return `<td class="table-title-cell"><input class="table-input" type="text" value="${esc(card.title)}" data-table-title data-card-id="${card.id}" aria-label="Card title" /><button class="icon-btn small table-open" data-action="search-result" data-board-id="${board.id}" data-card-id="${card.id}" aria-label="Open ${esc(card.title)}">${icon('chevron')}</button></td>`;
    }
    if (column.key === 'list') {
      return `<td><select class="table-input" data-table-list data-card-id="${card.id}" aria-label="List for ${esc(card.title)}">${visibleLists(board)
        .map((item) => `<option value="${item.id}" ${item.id === list.id ? 'selected' : ''}>${esc(item.title)}</option>`)
        .join('')}</select></td>`;
    }
    if (column.key === 'labels') {
      const labels = card.labels.map((id) => board.labels.find((l) => l.id === id)).filter(Boolean);
      return `<td>${labels.map((l) => `<span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span>`).join(' ') || '—'}</td>`;
    }
    if (column.key === 'due') {
      return `<td><input class="table-input" type="date" value="${card.due ? toISODate(card.due) : ''}" data-table-due data-card-id="${card.id}" aria-label="Due date for ${esc(card.title)}" /></td>`;
    }
    if (column.key === 'members') {
      const members = card.members.map((id) => board.members.find((m) => m.id === id)).filter(Boolean);
      return `<td>${members.map((m) => avatar(m, 24)).join(' ') || '—'}</td>`;
    }
    if (column.key === 'priority') {
      return `<td><select class="table-input" data-table-priority data-card-id="${card.id}" aria-label="Priority for ${esc(card.title)}"><option value="">—</option>${Object.entries(CARD_PRIORITY_META)
        .map(([id, meta]) => `<option value="${id}" ${card.priority === id ? 'selected' : ''}>${meta.label}</option>`)
        .join('')}</select></td>`;
    }
    if (column.key === 'checklist') {
      const done = card.checklist.filter((i) => i.done).length;
      return `<td>${card.checklist.length ? `${done}/${card.checklist.length}` : '—'}</td>`;
    }
    const field = column.field;
    if (!field) return '<td>—</td>';
    if (field.type === 'formula') {
      return `<td><output class="formula-value">${evaluateFormula(field.options?.[0] || field.name, card, board) ?? '—'}</output></td>`;
    }
    if (field.type === 'rollup') {
      return `<td><output class="formula-value">${esc(rollupValue(card, field))}</output></td>`;
    }
    const value = card.fieldValues?.[field.id] ?? '';
    if (field.type === 'checkbox') {
      return `<td><input type="checkbox" class="table-check" data-table-field data-field-id="${field.id}" data-card-id="${card.id}" ${value ? 'checked' : ''} aria-label="${esc(field.name)} for ${esc(card.title)}" /></td>`;
    }
    if (field.type === 'url') {
      return `<td><input class="table-input" type="url" value="${esc(value)}" data-table-field data-field-id="${field.id}" data-card-id="${card.id}" placeholder="https://…" aria-label="${esc(field.name)} for ${esc(card.title)}" /></td>`;
    }
    if (field.type === 'multi') {
      return `<td><input class="table-input" type="text" value="${esc(Array.isArray(value) ? value.join(', ') : '')}" data-table-field data-field-id="${field.id}" data-card-id="${card.id}" placeholder="a, b" aria-label="${esc(field.name)} for ${esc(card.title)}" /></td>`;
    }
    if (field.type === 'select') {
      return `<td><select class="table-input" data-table-field data-field-id="${field.id}" data-card-id="${card.id}" aria-label="${esc(field.name)} for ${esc(card.title)}"><option value="">—</option>${(field.options || [])
        .map((option) => `<option value="${esc(option)}" ${value === option ? 'selected' : ''}>${esc(option)}</option>`)
        .join('')}</select></td>`;
    }
    if (field.type === 'date') {
      return `<td><input class="table-input" type="date" value="${value ? toISODate(value) : ''}" data-table-field data-field-id="${field.id}" data-card-id="${card.id}" aria-label="${esc(field.name)} for ${esc(card.title)}" /></td>`;
    }
    return `<td><input class="table-input" type="${field.type === 'number' ? 'number' : 'text'}" value="${esc(value)}" data-table-field data-field-id="${field.id}" data-card-id="${card.id}" aria-label="${esc(field.name)} for ${esc(card.title)}" /></td>`;
  }

  function renderTable(board) {
    const rows = board.lists.flatMap((list) =>
      list.cards.filter((c) => !c.archived && cardMatches(board, c)).map((card) => ({ card, list }))
    );
    const columns = tableVisibleColumns(board);
    const head = `<thead><tr>${columns.map((column) => `<th>${esc(column.label)}</th>`).join('')}</tr></thead>`;
    const sortKey = ui.tableSort?.key || 'manual';
    const dir = ui.tableSort?.dir === 'desc' ? -1 : 1;
    const sorted =
      sortKey === 'manual'
        ? rows
        : [...rows].sort((a, b) => {
            const av = tableSortValue(a, sortKey, board);
            const bv = tableSortValue(b, sortKey, board);
            if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
            return String(av).localeCompare(String(bv)) * dir;
          });
    const table = (groupRows) => `<div class="table-scroll"><table class="card-table">${head}<tbody>${groupRows
      .map((row) => `<tr data-card-id="${row.card.id}">${columns.map((column) => tableCell(column, row, board)).join('')}</tr>`)
      .join('')}</tbody></table></div>`;
    let body;
    if (ui.tableGroup) {
      const groups = new Map();
      sorted.forEach((row) => {
        const key = tableGroupValue(row, ui.tableGroup, board);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      });
      body = [...groups.entries()]
        .map(([label, groupRows]) => `<section class="table-group"><h3>${esc(label)} <span class="muted-count">${groupRows.length}</span></h3>${table(groupRows)}</section>`)
        .join('');
    } else {
      body = table(sorted);
    }
    return `<div class="table-view">
      <div class="table-toolbar">
        <label class="table-control"><span>Sort</span><select data-table-sort>${tableSortOptions(board)}</select></label>
        <label class="table-control"><span>Group</span><select data-table-group>${tableGroupOptions(board)}</select></label>
        <button class="btn ghost sm" data-action="table-columns">${icon('align')} Columns</button>
        <span class="muted-count table-count">${rows.length} card${rows.length === 1 ? '' : 's'}</span>
      </div>
      ${rows.length ? body : '<p class="empty-state">No cards to show.</p>'}
    </div>`;
  }

  function renderTv(board) {
    const lists = visibleLists(board);
    const list = lists[ui.tvList % Math.max(1, lists.length)];
    return `<div class="tv-view">
      <h1>${esc(board.title)} <small>${list ? esc(list.title) : 'No lists'}</small></h1>
      <div class="tv-cards">${list ? visibleCards(list).slice(0, 12).map((c) => `<div class="tv-card"><strong>${esc(c.title)}</strong>${c.due ? `<span>${fmtDue(c.due)}</span>` : ''}${cardTimeTotal(c) ? `<span>${fmtDuration(cardTimeTotal(c))}</span>` : ''}</div>`).join('') : ''}</div>
    </div>`;
  }

  function renderCanvas(board) {
    const cards = board.lists.flatMap((list) => list.cards.filter((card) => !card.archived).map((card) => ({ card, list })));
    let auto = 0;
    cards.forEach((entry) => {
      if (typeof entry.card.x !== 'number' || typeof entry.card.y !== 'number') {
        entry.card.x = 40 + (auto % 4) * 260;
        entry.card.y = 40 + Math.floor(auto / 4) * 150;
        auto++;
      }
    });
    const nodes = cards.map((entry) => `<div class="canvas-node" data-card-id="${entry.card.id}" style="left:${entry.card.x}px;top:${entry.card.y}px">
      <strong>${esc(entry.card.title)}</strong>
      <small>${esc(entry.list.title)}</small>
    </div>`).join('');
    return `<main class="canvas-view">
      <div class="canvas-viewport" id="canvas-viewport">
        <div class="canvas-layer" id="canvas-layer" style="transform: translate(${ui.canvasPan.x}px, ${ui.canvasPan.y}px) scale(${ui.canvasZoom})">
          ${nodes}
        </div>
      </div>
      <div class="canvas-controls">
        <button class="btn glass sm" data-action="canvas-zoom-in">+</button>
        <button class="btn glass sm" data-action="canvas-zoom-out">−</button>
        <button class="btn glass sm" data-action="canvas-reset">Reset</button>
      </div>
    </main>`;
  }

  function renderMap(board) {
    const located = visibleLists(board)
      .flatMap((list) => visibleCards(list).filter((card) => cardMatches(board, card)).map((card) => ({ card, list })))
      .filter((item) => item.card.geo && Number.isFinite(item.card.geo.lat) && Number.isFinite(item.card.geo.lng));
    const pins = located.map(({ card }) => {
      const x = Math.max(2, Math.min(98, ((card.geo.lng + 180) / 360) * 100));
      const y = Math.max(2, Math.min(98, ((90 - card.geo.lat) / 180) * 100));
      return `<button class="map-pin" style="left:${x}%;top:${y}%" data-action="search-result" data-board-id="${board.id}" data-card-id="${card.id}" aria-label="${esc(card.title)} at ${esc(card.geo.label || 'location')}">${icon('pin')}<span>${esc(card.title)}</span></button>`;
    });
    return `<div class="map-view">
      <div class="map-head"><h2>${esc(board.title)} · Map</h2><span class="muted-count">${located.length} located card${located.length === 1 ? '' : 's'} · offline equirectangular grid</span></div>
      <div class="map-plane">
        <div class="map-grid" aria-hidden="true"></div>
        <span class="map-axis map-axis-x" aria-hidden="true">180°W — 0° — 180°E</span>
        <span class="map-axis map-axis-y" aria-hidden="true">90°N — 0° — 90°S</span>
        ${pins.join('') || '<p class="empty-note map-empty">Add a location to a card to see it here.</p>'}
      </div>
      ${located.length ? `<div class="map-list">${located.map(({ card, list }) => `<button class="home-row" data-action="search-result" data-board-id="${board.id}" data-card-id="${card.id}"><span class="home-row-main"><span class="home-row-title">${esc(card.title)}</span><span class="home-row-meta">${icon('pin')}${esc(card.geo.label || '')} · ${esc(list.title)}</span></span></button>`).join('')}</div>` : ''}
    </div>`;
  }

  function renderPhotos(board) {
    const items = [];
    visibleLists(board).forEach((list) => {
      visibleCards(list).filter((card) => cardMatches(board, card)).forEach((card) => {
        if (card.cover?.type === 'image' && card.cover.value) items.push({ card, value: card.cover.value, title: card.title });
        (card.attachments || []).filter((att) => (att.type || '').startsWith('image/')).forEach((att) => {
          const value = att.data || att.blobKey || att.id;
          if (value) items.push({ card, value, title: `${card.title} — ${att.name || 'attachment'}` });
        });
      });
    });
    const imageAttrs = (value) => (String(value).startsWith('data:') ? `style="background-image:url('${value}')"` : `data-blob-key="${esc(value)}" data-blob-role="bg"`);
    return `<div class="photos-view">
      <div class="map-head"><h2>${esc(board.title)} · Photos</h2><span class="muted-count">${items.length} image${items.length === 1 ? '' : 's'}</span></div>
      <div class="photos-grid">
        ${items.length ? items.map((item) => `<button class="photo-item" data-action="search-result" data-board-id="${board.id}" data-card-id="${item.card.id}">
          <span class="photo-image" ${imageAttrs(item.value)}></span>
          <span class="photo-caption">${icon('image')}${esc(item.title)}</span>
        </button>`).join('') : '<p class="empty-note">No card covers or image attachments yet.</p>'}
      </div>
    </div>`;
  }

  function boardPulseRail(board) {
    const cards = board.lists.flatMap((list) => list.cards).filter((card) => !card.archived);
    const dayStart = todayStart();
    const touched = cards.filter((card) => (card.updatedAt || 0) >= dayStart).length;
    const doneToday = cards.filter((card) => card.doneAt && card.doneAt >= dayStart).length;
    const overdue = cards.filter((card) => card.due && !card.dueDone && dueState(card) === 'overdue').length;
    const pressure = board.lists.filter((list) => typeof listWipLimit === 'function' && listWipLimit(list) && listActiveCount(list) >= listWipLimit(list)).length;
    const people = new Map();
    (ui.supabasePresence || []).forEach((person) => {
      if (!person.boardId || person.boardId === board.id) people.set(person.id || person.name, person);
    });
    (ui.server.presence || []).forEach((person) => people.set(person.name, { name: person.name, color: person.color || '#6366f1' }));
    people.set('self', { name: 'You', color: '#0ea5e9', self: true });
    const live = !!(ui.server.connected || ui.supabaseRealtime === 'live');
    const events = (board.activity || []).slice(0, 9);
    return `<aside class="pulse-rail" aria-label="Board pulse">
      <header class="pulse-head">
        <div><span class="pulse-eyebrow">Live workspace</span><h2>Board pulse</h2></div>
        <span class="pulse-live ${live ? 'is-live' : ''}"><i></i>${live ? 'Live' : 'Local'}</span>
        <button class="icon-btn small" data-action="toggle-pulse" aria-label="Close board pulse">${icon('x')}</button>
      </header>
      <section class="pulse-section">
        <div class="pulse-label">Here now</div>
        <div class="pulse-people">${[...people.values()].slice(0, 5).map((person) => `<span class="pulse-person">${avatar(person, 24)}<span>${esc(person.name)}</span></span>`).join('')}</div>
      </section>
      <div class="pulse-stats">
        <div class="pulse-stat"><strong>${touched}</strong><span>updated today</span></div>
        <button type="button" class="pulse-stat ok" data-action="open-today" aria-label="Open Today view, ${doneToday} completed today"><strong>${doneToday}</strong><span>done today</span></button>
        <button type="button" class="pulse-stat ${overdue ? 'warn' : ''}" data-action="pulse-filter-overdue" aria-label="Show ${overdue} overdue cards"><strong>${overdue}</strong><span>overdue</span></button>
        <button type="button" class="pulse-stat ${pressure ? 'warn' : ''}" data-action="pulse-wip" aria-label="Jump to ${pressure} lists at their WIP limit"><strong>${pressure}</strong><span>lists at WIP</span></button>
      </div>
      <section class="pulse-section pulse-feed">
        <div class="pulse-label">Today <span>${events.length ? `${events.length} updates` : ''}</span></div>
        ${events.length
          ? events.map((entry) => {
              const content = `<div><span>${esc(entry.text)}</span><time>${timeAgo(entry.ts)}</time></div>`;
              return entry.cardId
                ? `<button class="pulse-event openable" data-action="search-result" data-board-id="${board.id}" data-card-id="${entry.cardId}">${icon(entry.icon || 'activity')}${content}</button>`
                : `<div class="pulse-event">${icon(entry.icon || 'activity')}${content}</div>`;
            }).join('')
          : `<div class="pulse-empty">${icon('activity')}<p>No activity yet</p><small>Card changes will appear here.</small></div>`}
      </section>
      <footer class="pulse-actions">
        <button class="btn ghost sm" data-action="analytics">${icon('activity')} Analytics</button>
        <button class="btn ghost sm" data-action="focus-timer">${icon('clock')} Focus</button>
      </footer>
    </aside>`;
  }

  function savedViewTabs(board) {
    const views = Array.isArray(board.savedViews) ? board.savedViews : [];
    if (ui.savedViewId && !views.some((view) => view.id === ui.savedViewId)) ui.savedViewId = null;
    return `<div class="saved-view-tabs" role="tablist" aria-label="Saved board views">
      <button class="saved-view-tab ${ui.savedViewId ? '' : 'active'}" data-action="apply-saved-view" data-view-id="" role="tab" aria-selected="${ui.savedViewId ? 'false' : 'true'}">${icon('board')}All cards</button>
      ${views.map((view) => `<button class="saved-view-tab ${ui.savedViewId === view.id ? 'active' : ''}" data-action="apply-saved-view" data-view-id="${view.id}" role="tab" aria-selected="${ui.savedViewId === view.id ? 'true' : 'false'}" title="${esc(view.name)}">${icon('filter')}${esc(view.name)}</button>`).join('')}
      <button class="saved-view-tab add" data-action="save-view">${icon('plus')}Save view</button>
      <button class="saved-view-manage" data-action="manage-saved-views" title="Manage saved views" aria-label="Manage saved views">${icon('settings')}</button>
    </div>`;
  }

  function renderBoard() {
    const board = activeBoard();
    const total = boardCardCount(board);
    const shownMembers = board.members.slice(0, 4).map((m) => avatar(m, 28, 'board-avatar')).join('');
    const extra = board.members.length > 4 ? `<span class="avatar more" style="width:28px;height:28px;font-size:10px">+${board.members.length - 4}</span>` : '';
    const count = activeFilterCount();
    const snoozedCount = board.lists.reduce((n, l) => n + l.cards.filter((c) => isSnoozed(c)).length, 0);
    return `
      <main class="board-view bg-${esc(board.bg)}" ${board.bg === 'custom' ? `style="--board-custom:${esc(board.bgColor || '#6366f1')}"` : ''} ${board.bgImageKey ? `data-blob-key="${esc(board.bgImageKey)}" data-blob-role="bg"` : ''}>
        <div class="board-head">
          <div class="board-head-main">
            <button class="icon-btn glass" data-action="go-home" aria-label="Back to boards">${icon('arrow-left')}</button>
            <div class="board-title-wrap">
              <h1 class="board-title" data-action="rename-board" title="Rename board">${esc(board.title)}</h1>
              <div class="board-sub">${visibleLists(board).length} lists · ${total} cards</div>
            </div>
            <button class="icon-btn glass ${board.starred ? 'is-starred' : ''}" data-action="star-board" aria-label="${board.starred ? 'Unstar' : 'Star'} board" aria-pressed="${!!board.starred}" style="${board.starred ? 'color:#ffd166' : ''}">${icon(board.starred ? 'star-filled' : 'star')}</button>
            <button class="icon-btn glass" data-action="board-menu" data-id="${board.id}" aria-label="Board menu" title="Board menu">${icon('dots')}</button>
          </div>
          <div class="board-head-tools">
            <div class="view-toggle" role="group" aria-label="Board view">
              <button class="btn glass sm ${ui.viewMode === 'board' ? 'active' : ''}" data-action="set-view" data-mode="board">${icon('board')}<span class="label">Board</span></button>
              <button class="btn glass sm ${ui.viewMode === 'calendar' ? 'active' : ''}" data-action="set-view" data-mode="calendar">${icon('calendar')}<span class="label">Calendar</span></button>
              <button class="btn glass sm ${ui.viewMode === 'table' ? 'active' : ''}" data-action="set-view" data-mode="table">${icon('align')}<span class="label">Table</span></button>
              <button class="btn glass sm ${ui.viewMode === 'timeline' ? 'active' : ''}" data-action="set-view" data-mode="timeline">${icon('activity')}<span class="label">Timeline</span></button>
              <button class="btn glass sm ${ui.viewMode === 'map' ? 'active' : ''}" data-action="set-view" data-mode="map">${icon('map')}<span class="label">Map</span></button>
              <button class="btn glass sm ${ui.viewMode === 'photos' ? 'active' : ''}" data-action="set-view" data-mode="photos">${icon('camera')}<span class="label">Photos</span></button>
              <button class="btn glass sm ${ui.viewMode === 'canvas' ? 'active' : ''}" data-action="set-view" data-mode="canvas">${icon('grid')}<span class="label">Canvas</span></button>
              <button class="btn glass sm ${ui.viewMode === 'tv' ? 'active' : ''}" data-action="set-view" data-mode="tv">${icon('image')}<span class="label">TV</span></button>
            </div>
            <div class="board-members" data-action="open-members" role="button" tabindex="0" title="Board members">${shownMembers}${extra}</div>
            <button class="btn glass sm" data-action="open-members">${icon('users')}<span class="label">Invite</span></button>
            <button class="btn glass sm" data-action="toggle-filters">${icon('filter')}<span class="label">Filter</span><span class="pill-count" data-filter-count ${count ? '' : 'hidden'}>${count}</span></button>
            <button class="btn glass sm ${ui.presentation ? 'active' : ''}" data-action="presentation" title="Presentation mode (P)">${icon('image')}<span class="label">Present</span></button>
            <button class="btn glass sm" data-action="snoozed" title="Snoozed cards">${icon('clock')}<span class="label">Snoozed</span><span class="pill-count" ${snoozedCount ? '' : 'hidden'}>${snoozedCount}</span></button>
            <button class="btn glass sm" data-action="analytics" title="Board analytics">${icon('activity')}<span class="label">Analytics</span></button>
            <button class="btn glass sm ${ui.pulseOpen ? 'active' : ''}" data-action="toggle-pulse" title="Board pulse" aria-pressed="${!!ui.pulseOpen}">${icon('users')}<span class="label">Pulse</span></button>
            <button class="btn glass sm ${ui.swimlane ? 'active' : ''}" data-action="swimlanes" title="Group cards by member or label">${icon('grid')}<span class="label">Swimlanes</span></button>
            <button class="btn glass sm" data-action="manage-labels" title="Manage board labels">${icon('tag')}<span class="label">Labels</span></button>
            <button class="btn glass sm" data-action="open-archive" title="Archived cards and lists">${icon('archive')}<span class="label">Archive</span><span class="pill-count" ${archivedCount(board) ? '' : 'hidden'}>${archivedCount(board)}</span></button>
          </div>
        </div>
        ${savedViewTabs(board)}
        <div id="filter-bar-slot">${filterChips(board)}</div>
        <div class="board-stage">
          <div class="board-canvas ${ui.viewMode === 'calendar' ? 'calendar-canvas' : ''} ${ui.viewMode === 'table' || ui.viewMode === 'timeline' ? 'table-canvas' : ''} ${ui.viewMode === 'map' ? 'map-canvas' : ''} ${ui.viewMode === 'photos' ? 'photos-canvas' : ''} ${ui.viewMode === 'tv' ? 'tv-canvas' : ''}" id="canvas">
          ${
            ui.viewMode === 'calendar'
              ? renderCalendar(board)
              : ui.viewMode === 'table'
                ? renderTable(board)
                : ui.viewMode === 'timeline'
                  ? renderTimeline(board)
                  : ui.viewMode === 'map'
                    ? renderMap(board)
                    : ui.viewMode === 'photos'
                      ? renderPhotos(board)
                      : ui.viewMode === 'canvas'
                        ? renderCanvas(board)
                      : ui.viewMode === 'tv'
                        ? renderTv(board)
                : ui.swimlane
                  ? renderSwimlanes(board)
                  : `${visibleLists(board).map((l) => renderList(board, l)).join('')}
                 <div class="add-list-wrap">
                   <button class="add-list-btn" data-action="add-list">${icon('plus')} Add another list</button>
                 </div>`
          }
          </div>
          ${ui.pulseOpen ? boardPulseRail(board) : ''}
        </div>
      </main>`;
  }

  function render() {
    rebuildSearchIndex();
    const canvas = $('#canvas');
    const scrollLeft = canvas ? canvas.scrollLeft : 0;
    const listScrolls = $$('.cards').map((el) => [el.dataset.cards, el.scrollTop]);
    if (ui.view === 'board' && !activeBoard()) ui.view = 'home';

    document.documentElement.dataset.theme = ui.theme;
    document.body.classList.toggle('embed-mode', !!ui.embed);
    document.documentElement.classList.toggle('high-contrast', !!ui.highContrast);
    document.body.classList.toggle('presentation', ui.presentation && ui.view === 'board');
    const viewHtml = ui.view === 'board' ? renderBoard() : ui.view === 'today' ? renderToday() : ui.view === 'work' ? renderWork() : ui.view === 'portfolio' ? renderPortfolio() : renderHome();
    $('#app').innerHTML = renderTopbar() + viewHtml;

    if (ui.view === 'board') {
      const c = $('#canvas');
      if (c) c.scrollLeft = scrollLeft;
      listScrolls.forEach(([id, top]) => {
        const el = $(`.cards[data-cards="${id}"]`);
        if (el) el.scrollTop = top;
      });
      applyBoardFilter();
    } else if (ui.view === 'work' || ui.view === 'today') {
      applyWorkFilter();
    } else {
      applyHomeFilter();
    }
    refreshHistoryButtons();
    renderSelectionBar();
    hydrateBlobs();
    renderCursors();
    renderDock();
    applyI18n();
    if (typeof setupListAutoload === 'function') setupListAutoload();
    if (typeof setupCanvasInteractions === 'function') setupCanvasInteractions();
    if (typeof setupTableInteractions === 'function') setupTableInteractions();
  }
