/* Flowboard — 10-render.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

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
          <button class="icon-btn" data-action="undo" title="Undo (Ctrl/⌘+Z)" aria-label="Undo" ${undoStack.length ? '' : 'disabled'}>${icon('undo')}</button>
          <button class="icon-btn" data-action="redo" title="Redo (Ctrl/⌘+Shift+Z)" aria-label="Redo" ${redoStack.length ? '' : 'disabled'}>${icon('redo')}</button>
          <button class="icon-btn" data-action="shortcuts" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">${icon('help')}</button>
          <button class="icon-btn" data-action="toggle-theme" title="Toggle theme" aria-label="Toggle theme">${ui.theme === 'light' ? icon('moon') : icon('sun')}</button>
          <button class="icon-btn notif" data-action="toggle-notifs" title="Notifications" aria-label="Notifications">${icon('bell')}${unread ? `<span class="notif-dot">${unread > 9 ? '9+' : unread}</span>` : ''}</button>
          <button class="avatar-btn" data-action="open-members" title="Members" aria-label="Members">Y</button>
        </div>
      </header>`;
  }

  function boardTile(board) {
    const total = boardCardCount(board);
    return `
      <button class="board-tile bg-${esc(board.bg)}" data-action="open-board" data-id="${board.id}" data-title="${esc(board.title)}" aria-label="Open ${esc(board.title)}">
        <span class="tile-top">
          <span class="tile-star ${board.starred ? 'is-starred' : ''}" data-action="star-board" data-id="${board.id}" role="button" aria-label="Star board">${icon(board.starred ? 'star-filled' : 'star')}</span>
          <span class="tile-menu" data-action="board-menu" data-id="${board.id}" role="button" aria-label="Board menu">${icon('dots')}</span>
        </span>
        <span class="tile-title">${esc(board.title)}</span>
        <span class="tile-sub">${visibleLists(board).length} lists · ${total} cards</span>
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
          <div class="home-actions">
            <button class="btn ghost sm" data-action="export-all" title="Download all boards as JSON">${icon('download')} Export all</button>
            <button class="btn primary" data-action="new-board">${icon('plus')} Create board</button>
          </div>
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
          <span class="list-count" data-count="${list.id}">${visibleCards(list).length}</span>
          <button class="icon-btn small" data-action="list-menu" data-list-id="${list.id}" aria-label="List actions">${icon('dots')}</button>
        </header>
        <div class="cards" data-cards="${list.id}">
          ${visibleCards(list).map((card) => renderCard(board, card)).join('')}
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
      <article class="card ${ui.selection.has(card.id) ? 'is-selected' : ''}" data-card-id="${card.id}" tabindex="0" aria-label="${esc(card.title)}">
        ${cover}
        ${labelHtml}
        <div class="card-title">${esc(card.title)}</div>
        ${badges || memberHtml ? `<div class="card-meta">${badges}${memberHtml ? `<span class="spacer"></span>${memberHtml}` : ''}</div>` : ''}
        <button class="card-menu-btn" data-action="card-menu" data-card-id="${card.id}" aria-label="Card actions">${icon('dots')}</button>
      </article>`;
  }

  function renderBoard() {
    const board = activeBoard();
    const total = boardCardCount(board);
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
              <div class="board-sub">${visibleLists(board).length} lists · ${total} cards</div>
            </div>
            <button class="icon-btn glass ${board.starred ? 'is-starred' : ''}" data-action="star-board" aria-label="Star board" style="${board.starred ? 'color:#ffd166' : ''}">${icon(board.starred ? 'star-filled' : 'star')}</button>
          </div>
          <div class="board-head-tools">
            <div class="board-members" data-action="open-members" role="button" tabindex="0" title="Board members">${shownMembers}${extra}</div>
            <button class="btn glass sm" data-action="open-members">${icon('users')}<span class="label">Invite</span></button>
            <button class="btn glass sm" data-action="toggle-filters">${icon('filter')}<span class="label">Filter</span><span class="pill-count" data-filter-count ${count ? '' : 'hidden'}>${count}</span></button>
            <button class="btn glass sm" data-action="manage-labels" title="Manage board labels">${icon('tag')}<span class="label">Labels</span></button>
            <button class="btn glass sm" data-action="open-archive" title="Archived cards and lists">${icon('archive')}<span class="label">Archive</span><span class="pill-count" ${archivedCount(board) ? '' : 'hidden'}>${archivedCount(board)}</span></button>
          </div>
        </div>
        <div id="filter-bar-slot">${filterChips(board)}</div>
        <div class="board-canvas" id="canvas">
          ${visibleLists(board).map((l) => renderList(board, l)).join('')}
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
    refreshHistoryButtons();
    renderSelectionBar();
  }
