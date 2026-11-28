/* Flowboard — 10-render.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ render ------------------------------ */
  function renderTopbar() {
    const board = activeBoard();
    const unread = board ? board.activity.filter((a) => !a.read && a.ts > (board.lastSeen || 0)).length : 0;
    const searching = ui.view === 'board';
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
          ${!ui.online ? `<span class="offline-badge" title="You are offline — changes stay on this device">${icon('alert')}<span class="label">Offline</span></span>` : ''}
          ${ui.server.connected ? `<span class="conn-dot" title="Connected to ${esc(ui.server.url)}"></span><span class="presence" title="${ui.server.presence.map((p) => esc(p.name)).join(', ')}">${ui.server.presence.map((p) => avatar({ name: p.name, color: '#6366f1' }, 24)).join('')}</span>` : ''}
          <button class="icon-btn" data-action="connect-server" title="Shared workspace" aria-label="Shared workspace">${icon('users')}</button>
          ${deferredInstallPrompt ? `<button class="icon-btn" data-action="install-app" title="Install app" aria-label="Install app">${icon('download')}</button>` : ''}
          <button class="icon-btn" data-action="shortcuts" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">${icon('help')}</button>
          <button class="icon-btn" data-action="toggle-theme" title="Toggle theme" aria-label="Toggle theme">${ui.theme === 'light' ? icon('moon') : icon('sun')}</button>
          <button class="icon-btn notif" data-action="toggle-notifs" title="Notifications" aria-label="Notifications${unread ? `, ${unread} unread` : ''}">${icon('bell')}${unread ? `<span class="notif-dot">${unread > 9 ? '9+' : unread}</span>` : ''}</button>
          <button class="avatar-btn" data-action="open-members" title="Members" aria-label="Members">Y</button>
        </div>
      </header>`;
  }

  function boardTile(board) {
    const total = boardCardCount(board);
    return `
      <button class="board-tile bg-${esc(board.bg)}" ${board.bg === 'custom' ? `style="--board-custom:${esc(board.bgColor || '#6366f1')}"` : ''} data-action="open-board" data-id="${board.id}" data-title="${esc(board.title)}" aria-label="${esc(board.title)} ${visibleLists(board).length} lists · ${total} cards">
        <span class="tile-top">
          <span class="tile-star ${board.starred ? 'is-starred' : ''}" data-action="star-board" data-id="${board.id}" role="button" aria-label="Star board">${icon(board.starred ? 'star-filled' : 'star')}</span>
          <span class="tile-menu" data-action="board-menu" data-id="${board.id}" role="button" aria-label="Board menu">${icon('dots')}</span>
        </span>
        <span class="tile-title">${esc(board.title)}</span>
        <span class="tile-sub">${visibleLists(board).length} lists · ${total} cards</span>
      </button>`;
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

  function renderHome() {
    const q = ui.q.trim();
    return `
      <main class="home">
        <div id="search-results-slot">${q ? renderSearchResults() : ''}</div>
        <div class="home-head">
          <div>
            <h1 data-i18n="home.title">Your boards</h1>
            <p>${visibleBoards().length} board${visibleBoards().length === 1 ? '' : 's'} · ${esc(state.workspaces.find((w) => w.id === ui.workspaceId)?.title || 'Workspace')}</p>
          </div>
          <div class="home-actions">
            <button class="workspace-chip" data-action="workspace-menu" title="Switch workspace">${icon('folder')}<span>${esc(state.workspaces.find((w) => w.id === ui.workspaceId)?.title || 'Workspace')}</span>${icon('chevron')}</button>
            <button class="btn ghost sm" data-action="new-workspace">${icon('plus')} Workspace</button>
            <button class="btn ghost sm" data-action="marketplace">${icon('grid')} Marketplace</button>
            <button class="btn ghost sm" data-action="community-boards">${icon('users')} Community</button>
            <button class="btn ghost sm" data-action="import-trello" title="Import a Trello JSON export">${icon('folder')} Import Trello</button>
            <button class="btn ghost sm" data-action="board-starters" title="Create a board from a starter">${icon('inbox')} From template</button>
            <button class="btn ghost sm" data-action="export-all" title="Download all boards as JSON">${icon('download')} Export all</button>
            ${state.boards.some((b) => b.archived) ? `<button class="btn ghost sm" data-action="archived-boards" title="Restore archived boards">${icon('archive')} Archived</button>` : ''}
            <button class="btn primary" data-action="new-board">${icon('plus')} Create board</button>
          </div>
        </div>
        <div class="home-dashboard">
          ${(() => {
            const boards = visibleBoards();
            const cards = boards.flatMap((b) => b.lists.flatMap((l) => l.cards.filter((c) => !c.archived)));
            const due = cards.filter((c) => c.due && dueState(c) !== 'later' && !c.dueDone).slice(0, 6);
            const recent = boards.flatMap((b) => b.activity.slice(0, 3).map((a) => ({ ...a, boardId: b.id }))).sort((a, b) => b.ts - a.ts).slice(0, 5);
            const mine = cards.filter((c) => c.assignee === 'm_you' || c.members.includes('m_you')).slice(0, 6);
            const widget = (title, items) => `<section class="home-widget"><h2>${title}</h2>${items.length ? items.map((c) => `<button class="search-card" data-action="search-result" data-board-id="${c.boardId}" data-card-id="${c.id}"><span>${esc(c.title)}</span><span class="muted-count">${esc(c.boardTitle || '')}</span></button>`).join('') : '<p class="empty-note">Nothing here yet.</p>'}</section>`;
            return widget('Due soon', due.map((c) => ({ ...c, boardId: boards.find((b) => b.lists.some((l) => l.cards.includes(c)))?.id }))) +
              widget('My cards', mine.map((c) => ({ ...c, boardId: boards.find((b) => b.lists.some((l) => l.cards.includes(c)))?.id }))) +
              `<section class="home-widget"><h2>Recent activity</h2>${recent.length ? recent.map((a) => `<div class="activity-entry">${icon(a.icon)}<span>${esc(a.text)}</span></div>`).join('') : '<p class="empty-note">No activity yet.</p>'}</section>`;
          })()}
        </div>
        <div class="board-grid">
          ${visibleBoards().map(boardTile).join('')}
          <button class="board-tile new" data-action="new-board">${icon('plus')}<span>Create board</span></button>
        </div>
        <p class="empty-state" id="homeEmpty" hidden>No boards match your search.</p>
      </main>`;
  }

  function renderList(board, list, cardFilter) {
    const cards = visibleCards(list).filter(cardFilter || (() => true));
    const page = ui.listPages[list.id] || 1;
    const limit = page * 150;
    const collapsed = cards.length > limit;
    const shown = collapsed ? cards.slice(0, limit) : cards;
    return `
      <section class="list" data-list-id="${list.id}">
        <header class="list-head">
          <button class="list-grip" data-drag-list="${list.id}" title="Drag list" aria-label="Drag list">${icon('grip')}</button>
          <h2 class="list-title" data-action="rename-list" data-list-id="${list.id}" title="Rename list">${esc(list.title)}</h2>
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
    const badges = [
      due,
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
          : `<div class="card-cover image" data-blob-key="${esc(card.cover.value)}" data-blob-role="bg"></div>`
      : '';
    return `
      <article class="card ${ui.selection.has(card.id) ? 'is-selected' : ''}" data-card-id="${card.id}" tabindex="0" aria-label="${esc(card.title)}">
        ${cover}
        ${labelHtml}
        <div class="card-title">${esc(card.title)}</div>
        ${badges || memberHtml ? `<div class="card-meta">${badges}${memberHtml ? `<span class="spacer"></span>${memberHtml}` : ''}</div>` : ''}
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
      cells.push(`<div class="cal-day ${inMonth ? '' : 'outside'} ${dayStart === todayStart() ? 'today' : ''}">
        <div class="cal-day-num">${d.getDate()}</div>
        ${cards
          .map(
            (c) => `<button class="cal-card due-${dueState(c)}" data-action="search-result" data-board-id="${board.id}" data-card-id="${c.id}">${esc(c.title)}</button>`
          )
          .join('')}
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

  function renderTable(board) {
    const rows = board.lists.flatMap((list) =>
      list.cards
        .filter((c) => !c.archived && cardMatches(board, c))
        .map((card) => ({ card, list }))
    );
    if (!rows.length) return '<div class="table-view"><p class="empty-state">No cards to show.</p></div>';
    return `<div class="table-view">
      <table class="card-table">
        <thead><tr><th>Card</th><th>List</th><th>Labels</th><th>Due</th><th>Members</th><th>Checklist</th></tr></thead>
        <tbody>
          ${rows
            .map(({ card, list }) => {
              const labels = card.labels.map((id) => board.labels.find((l) => l.id === id)).filter(Boolean);
              const members = card.members.map((id) => board.members.find((m) => m.id === id)).filter(Boolean);
              const done = card.checklist.filter((i) => i.done).length;
              return `<tr data-action="search-result" data-board-id="${board.id}" data-card-id="${card.id}" tabindex="0">
                <td><strong>${esc(card.title)}</strong>${card.comments.length ? `<span class="muted-count"> ${icon('message')} ${card.comments.length}</span>` : ''}</td>
                <td>${esc(list.title)}</td>
                <td>${labels.map((l) => `<span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span>`).join(' ') || '—'}</td>
                <td>${card.due ? `<span class="badge due-${dueState(card)}">${fmtDue(card.due)}</span>` : '—'}</td>
                <td>${members.map((m) => avatar(m, 24)).join(' ') || '—'}</td>
                <td>${card.checklist.length ? `${done}/${card.checklist.length}` : '—'}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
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

  function renderBoard() {
    const board = activeBoard();
    const total = boardCardCount(board);
    const shownMembers = board.members.slice(0, 4).map((m) => avatar(m, 28, 'board-avatar')).join('');
    const extra = board.members.length > 4 ? `<span class="avatar more" style="width:28px;height:28px;font-size:10px">+${board.members.length - 4}</span>` : '';
    const count = activeFilterCount();
    const snoozedCount = board.lists.reduce((n, l) => n + l.cards.filter((c) => isSnoozed(c)).length, 0);
    return `
      <main class="board-view bg-${esc(board.bg)}" ${board.bg === 'custom' ? `style="--board-custom:${esc(board.bgColor || '#6366f1')}"` : ''}>
        <div class="board-head">
          <div class="board-head-main">
            <button class="icon-btn glass" data-action="go-home" aria-label="Back to boards">${icon('arrow-left')}</button>
            <div class="board-title-wrap">
              <h1 class="board-title" data-action="rename-board" title="Rename board">${esc(board.title)}</h1>
              <div class="board-sub">${visibleLists(board).length} lists · ${total} cards</div>
            </div>
            <button class="icon-btn glass ${board.starred ? 'is-starred' : ''}" data-action="star-board" aria-label="Star board" style="${board.starred ? 'color:#ffd166' : ''}">${icon(board.starred ? 'star-filled' : 'star')}</button>
          </div>
          <div class="board-head-tools">
            <div class="view-toggle" role="group" aria-label="Board view">
              <button class="btn glass sm ${ui.viewMode === 'board' ? 'active' : ''}" data-action="set-view" data-mode="board">${icon('board')}<span class="label">Board</span></button>
              <button class="btn glass sm ${ui.viewMode === 'calendar' ? 'active' : ''}" data-action="set-view" data-mode="calendar">${icon('calendar')}<span class="label">Calendar</span></button>
              <button class="btn glass sm ${ui.viewMode === 'table' ? 'active' : ''}" data-action="set-view" data-mode="table">${icon('align')}<span class="label">Table</span></button>
              <button class="btn glass sm ${ui.viewMode === 'timeline' ? 'active' : ''}" data-action="set-view" data-mode="timeline">${icon('activity')}<span class="label">Timeline</span></button>
              <button class="btn glass sm ${ui.viewMode === 'tv' ? 'active' : ''}" data-action="set-view" data-mode="tv">${icon('image')}<span class="label">TV</span></button>
            </div>
            <div class="board-members" data-action="open-members" role="button" tabindex="0" title="Board members">${shownMembers}${extra}</div>
            <button class="btn glass sm" data-action="open-members">${icon('users')}<span class="label">Invite</span></button>
            <button class="btn glass sm" data-action="toggle-filters">${icon('filter')}<span class="label">Filter</span><span class="pill-count" data-filter-count ${count ? '' : 'hidden'}>${count}</span></button>
            <button class="btn glass sm ${ui.presentation ? 'active' : ''}" data-action="presentation" title="Presentation mode (P)">${icon('image')}<span class="label">Present</span></button>
            <button class="btn glass sm" data-action="snoozed" title="Snoozed cards">${icon('clock')}<span class="label">Snoozed</span><span class="pill-count" ${snoozedCount ? '' : 'hidden'}>${snoozedCount}</span></button>
            <button class="btn glass sm" data-action="analytics" title="Board analytics">${icon('activity')}<span class="label">Analytics</span></button>
            <button class="btn glass sm ${ui.swimlane ? 'active' : ''}" data-action="swimlanes" title="Group cards by member or label">${icon('grid')}<span class="label">Swimlanes</span></button>
            <button class="btn glass sm" data-action="manage-labels" title="Manage board labels">${icon('tag')}<span class="label">Labels</span></button>
            <button class="btn glass sm" data-action="open-archive" title="Archived cards and lists">${icon('archive')}<span class="label">Archive</span><span class="pill-count" ${archivedCount(board) ? '' : 'hidden'}>${archivedCount(board)}</span></button>
          </div>
        </div>
        <div id="filter-bar-slot">${filterChips(board)}</div>
        <div class="board-canvas ${ui.viewMode === 'calendar' ? 'calendar-canvas' : ''} ${ui.viewMode === 'table' ? 'table-canvas' : ''} ${ui.viewMode === 'timeline' ? 'table-canvas' : ''} ${ui.viewMode === 'tv' ? 'tv-canvas' : ''}" id="canvas">
          ${
            ui.viewMode === 'calendar'
              ? renderCalendar(board)
              : ui.viewMode === 'table'
                ? renderTable(board)
                : ui.viewMode === 'timeline'
                  ? renderTimeline(board)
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
      </main>`;
  }

  function render() {
    rebuildSearchIndex();
    const canvas = $('#canvas');
    const scrollLeft = canvas ? canvas.scrollLeft : 0;
    const listScrolls = $$('.cards').map((el) => [el.dataset.cards, el.scrollTop]);
    if (ui.view === 'board' && !activeBoard()) ui.view = 'home';

    document.documentElement.dataset.theme = ui.theme;
    document.body.classList.toggle('presentation', ui.presentation && ui.view === 'board');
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
    refreshHistoryButtons();
    renderSelectionBar();
    hydrateBlobs();
    renderCursors();
    renderDock();
    applyI18n();
  }
