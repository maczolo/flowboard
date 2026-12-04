/* Flowboard — 90-events.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ event wiring ------------------------------ */
  let lastCursorSent = 0;
  let keyboardDrag = null;

  function finishKeyboardDrag(commit) {
    if (!keyboardDrag) return;
    const { before, cardId } = keyboardDrag;
    keyboardDrag = null;
    if (commit) save('Card moved with keyboard');
    else state = JSON.parse(before);
    render();
    $(`.card[data-card-id="${CSS.escape(cardId)}"]`)?.focus();
    toast(commit ? 'Card dropped' : 'Drag cancelled');
  }

  function moveKeyboardDrag(key) {
    if (!keyboardDrag) return;
    const board = activeBoard();
    const found = board && getCard(board, keyboardDrag.cardId);
    if (!found) return;
    const { card, list } = found;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const cards = list.cards.filter((c) => !c.archived && !isSnoozed(c));
      const i = cards.indexOf(card);
      const j = key === 'ArrowUp' ? i - 1 : i + 1;
      if (i >= 0 && j >= 0 && j < cards.length) {
        const hidden = list.cards.filter((c) => !cards.includes(c));
        const next = [...cards];
        [next[i], next[j]] = [next[j], next[i]];
        list.cards = [...next, ...hidden];
      }
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const lists = visibleLists(board);
      const i = lists.indexOf(list);
      const target = lists[i + (key === 'ArrowRight' ? 1 : -1)];
      if (target && target.id !== list.id) {
        if (/done|complete|published/i.test(target.title)) {
          const blockers = isCardBlocked(board, card);
          if (blockers.length) {
            toast(`Blocked by: ${blockers.map((b) => b.title).join(', ')}`);
            render();
            return;
          }
        }
        list.cards = list.cards.filter((c) => c.id !== card.id);
        target.cards.push(card);
        logActivity(board, `You moved “${card.title}” from ${list.title} to ${target.title}`, 'move', '', card.id);
      }
    }
    render();
    const el = $(`.card[data-card-id="${CSS.escape(card.id)}"]`);
    el?.classList.add('keyboard-dragging');
    el?.focus();
  }

  /* ------------------------------ Today keyboard flow ------------------------------ */
  function todayRows() {
    return $$('.today-view .today-row');
  }

  function todayCursorRow(rows = todayRows()) {
    return (
      rows.find((row) => row.classList.contains('is-cursor')) ||
      (ui.todayCursor ? rows.find((row) => row.dataset.cardId === ui.todayCursor) : null) ||
      null
    );
  }

  function setTodayCursor(row) {
    if (!row) return;
    $$('.today-view .today-row.is-cursor').forEach((el) => el.classList.remove('is-cursor'));
    row.classList.add('is-cursor');
    ui.todayCursor = row.dataset.cardId || null;
    row.focus({ preventScroll: false });
  }

  function moveTodayCursor(direction) {
    const rows = todayRows();
    if (!rows.length) return;
    const current = todayCursorRow(rows);
    const index = current ? rows.indexOf(current) : -1;
    const next = Math.max(0, Math.min(rows.length - 1, index + direction));
    setTodayCursor(rows[next]);
  }

  function activateTodayRow(row, key) {
    if (!row) return false;
    const selector =
      key === 'x' ? '[data-action="work-toggle-done"]'
        : key === 's' ? '[data-action="today-reschedule"], [data-action="today-schedule"]'
          : key === 'p' ? '[data-action="pin-card"]'
            : key === 'f' ? '[data-action="focus-card"]'
              : key === 'enter' ? '[data-action="search-result"]'
                : null;
    const target = selector && $(selector, row);
    if (!target || target.disabled) return false;
    ui.todayCursor = row.dataset.cardId || null;
    target.click();
    // Actions re-render the view; restore the cursor on the fresh row.
    const fresh = todayRows().find((el) => el.dataset.cardId === ui.todayCursor);
    if (fresh) setTodayCursor(fresh);
    return true;
  }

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
        if (e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          const id = cardEl.dataset.cardId;
          if (ui.selection.has(id)) ui.selection.delete(id);
          else ui.selection.add(id);
          cardEl.classList.toggle('is-selected', ui.selection.has(id));
          renderSelectionBar();
          return;
        }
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
      else if (ui.view === 'work' || ui.view === 'today') applyWorkFilter();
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
    logCard(ctx.card, `${item.done ? 'Completed' : 'Unchecked'} “${item.text}”`, 'check-square');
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
      // Swimlanes duplicate list/card nodes, so DOM-based drops are disabled there.
      if (ui.swimlane && ui.viewMode === 'board') return;
      if (ui.publicShare || (ui.server.connected && ui.server.user?.role === 'viewer')) return;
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

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!ui.server.connected || ui.view !== 'board' || e.pointerType === 'touch') return;
      const now = Date.now();
      if (now - lastCursorSent < 60) return;
      lastCursorSent = now;
      const cardId = e.target.closest?.('.card')?.dataset.cardId || '';
      fetch(`${ui.server.url}/api/cursor?token=${encodeURIComponent(ui.server.token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ boardId: ui.boardId, cardId, x: e.clientX, y: e.clientY }),
      }).catch(() => {});
    },
    { passive: true }
  );
  setInterval(() => { recordSnapshots(); runScheduledRules(); }, 60 * 60 * 1000);
  setInterval(() => {
    if (ui.viewMode !== 'tv' || ui.view !== 'board') return;
    const lists = visibleLists(activeBoard() || { lists: [] });
    if (lists.length > 1) {
      ui.tvList = (ui.tvList + 1) % lists.length;
      render();
    }
  }, 15000);
  setInterval(() => {
    const due = state.boards.some((b) => b.lists.some((l) => l.cards.some((c) => c.snoozedUntil && c.snoozedUntil <= Date.now())));
    if (due) render();
  }, 30000);
  setInterval(renderCursors, 5000);
  setInterval(() => {
    if (!ui.modal) return;
    const ctx = modalContext();
    const display = $('[data-timer-display]');
    if (ctx && display) {
      const est = ctx.card.time?.estimate ? ` / ${ctx.card.time.estimate}h est.` : '';
      display.textContent = `${fmtDuration(cardTimeTotal(ctx.card))}${est}`;
    }
  }, 1000);

  document.addEventListener('keydown', (e) => {
    const typing = !!e.target.closest?.('input, textarea, [contenteditable]');
    const cardEl = e.target.closest?.('.card');
    if (e.key.toLowerCase() === 'd' && cardEl && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (keyboardDrag) finishKeyboardDrag(true);
      else {
        keyboardDrag = { cardId: cardEl.dataset.cardId, before: JSON.stringify(state) };
        cardEl.classList.add('keyboard-dragging');
        toast('Keyboard drag: arrows to move, D/Enter to drop, Esc to cancel');
      }
      return;
    }
    if (keyboardDrag && e.key.startsWith('Arrow') && !typing) {
      e.preventDefault();
      moveKeyboardDrag(e.key);
      return;
    }
    if (keyboardDrag && (e.key === 'Escape' || e.key === 'Enter') && !typing) {
      e.preventDefault();
      finishKeyboardDrag(e.key === 'Enter');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
    }
    if (
      ui.view === 'today' &&
      !ui.modal &&
      !typing &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey
    ) {
      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'arrowdown' || key === 'k' || key === 'arrowup') {
        e.preventDefault();
        moveTodayCursor(key === 'j' || key === 'arrowdown' ? 1 : -1);
        return;
      }
      const onControl = !!e.target.closest?.('button, a, input, textarea, select');
      if (['x', 's', 'p', 'f', 'enter'].includes(key) && !(key === 'enter' && onControl)) {
        const row = todayCursorRow();
        if (row && activateTodayRow(row, key)) {
          e.preventDefault();
          return;
        }
      }
    }
    if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.('input, textarea, [contenteditable]') && !ui.modal) {
      e.preventDefault();
      openFocusTimer();
      return;
    }
    if (e.key.toLowerCase() === 't' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.target.closest?.('input, textarea, [contenteditable]') && !ui.modal) {
      e.preventDefault();
      handleAction('open-today', document.body);
      return;
    }
    if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.('input, textarea, [contenteditable]')) {
      e.preventDefault();
      handleAction('open-work', document.body);
      return;
    }
    if (e.key.toLowerCase() === 'h' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.target.closest?.('input, textarea, [contenteditable]')) {
      e.preventDefault();
      handleAction('go-home', document.body);
      return;
    }
    if (e.key.toLowerCase() === 'p' && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.('input, textarea, [contenteditable]')) {
      e.preventDefault();
      handleAction('open-portfolio', document.body);
      return;
    }
    if (ui.view === 'home' && e.key.startsWith('Arrow') && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const tile = document.activeElement?.closest?.('.board-tile');
      if (tile) {
        e.preventDefault();
        focusBoardTile(e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (!document.activeElement?.closest?.('input, textarea, select, [contenteditable]')) {
        const first = $('.board-grid .board-tile:not(.new)');
        if (first) {
          e.preventDefault();
          first.focus();
          return;
        }
      }
    }
    if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.('input, textarea, [contenteditable]') && ui.view === 'board') {
      e.preventDefault();
      ui.presentation = !ui.presentation;
      render();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      // Let text fields keep their native undo stack.
      if (e.target.closest?.('input, textarea, [contenteditable]')) return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const resultRow = e.target.closest?.('tr[data-action="search-result"]');
      if (resultRow) {
        e.preventDefault();
        handleAction('search-result', resultRow, e);
        return;
      }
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
      if (ui.presentation) {
        ui.presentation = false;
        render();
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
          else if (ui.view === 'work' || ui.view === 'today') applyWorkFilter();
          else applyHomeFilter();
        } else {
          active.blur();
        }
        return;
      }
      if (active?.matches('input, textarea')) active.blur();
      return;
    }
    if (e.key === '?' && !e.target.closest?.('input, textarea, [contenteditable]')) {
      e.preventDefault();
      openShortcutsDialog();
      return;
    }
    if (e.key === '/' && !e.target.closest?.('input, textarea, [contenteditable]')) {
      e.preventDefault();
      $('[data-role="search"]')?.focus();
    }
  });

  window.addEventListener('resize', () => closePopover());
  window.addEventListener('online', () => {
    ui.online = true;
    render();
    if (typeof announce === 'function') announce('Back online. Syncing changes.');
    toast('Back online — syncing changes');
    if (ui.server.token && !ui.server.connected) reconnectServer();
    flushSync();
  });
  window.addEventListener('offline', () => {
    ui.online = false;
    markDirty();
    render();
    if (typeof announce === 'function') announce('Offline. Changes are saved locally and will sync later.');
    toast('Offline — changes are saved locally and will sync later');
  });

  /* ------------------------------ multi-tab sync ------------------------------ */
  function applyExternalState(next) {
    if (!next || !Array.isArray(next.boards)) return;
    if (dragState) return;
    const cloudSync = typeof supabaseConfig === 'function' && !!supabaseConfig();
    state = (ui.server.connected || cloudSync) ? mergeStates(state, next) : normalizeState(next) || next;
    state.boards.forEach((b) => b.lists.forEach((l) => l.cards.forEach((c) => {
      if (c.crdt) applyCrdtUpdate(c, c.crdt);
      (c.comments || []).forEach((m) => { if (m.crdt) applyCrdtUpdate(c, m.crdt, `comment:${m.id}`); });
    })));
    historyCurrent = JSON.stringify(state);
    if (ui.boardId && !state.boards.some((b) => b.id === ui.boardId)) {
      ui.view = 'home';
      ui.boardId = null;
    }
    render();
    if (ui.modal) renderModal();
  }

  if (channel) {
    channel.onmessage = (e) => {
      if (e.data?.type === 'crdt') {
        const found = findCardById(state, e.data.cardId);
        const key = e.data.docKey || 'desc';
        if (found && applyCrdtUpdate(found.card, e.data.update, key)) {
          if (ui.modal?.cardId === found.card.id) {
            if (key === 'desc') {
              const area = $('[data-role="card-desc"]');
              if (area) area.value = found.card.desc;
            } else {
              const id = key.split(':')[1];
              const area = $(`[data-comment-edit="${CSS.escape(id)}"]`);
              const comment = found.card.comments.find((c) => c.id === id);
              if (area && comment) area.value = comment.text;
            }
          }
        }
        return;
      }
      applyExternalState(loadState());
    };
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
  applyThemeSettings();
  purgeExpiredTrash();
  try {
    (JSON.parse(localStorage.getItem('flowboard.plugins') || '[]')).forEach((src) => {
      const script = document.createElement('script');
      script.src = src;
      document.body.appendChild(script);
    });
  } catch (err) { /* ignore invalid plugin list */ }
  const cardParam = new URLSearchParams(location.search).get('card');
  const boardParam = new URLSearchParams(location.search).get('board');
  if (cardParam && boardParam && state.boards.some((b) => b.id === boardParam)) {
    ui.boardId = boardParam;
    ui.view = 'board';
    render();
    openCard(cardParam);
  }
  const shareId = new URLSearchParams(location.search).get('share');
  if (shareId) {
    const origin = location.protocol === 'file:' ? 'http://localhost:3000' : location.origin;
    fetch(`${origin}/api/public/boards/${encodeURIComponent(shareId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('not found'))))
      .then((data) => {
        state = normalizeState({ version: 2, boards: [data.board] });
        ui.publicShare = true;
        ui.view = 'board';
        ui.boardId = data.board.id;
        render();
        toast('Viewing a shared board (read-only)');
      })
      .catch(() => toast('Shared board is unavailable — is the server running?'));
  }
  applyViewFromHash();
  window.addEventListener('hashchange', () => {
    applyViewFromHash();
    render();
  });
  recordSnapshots();
  runScheduledRules();
  render();
  hydrateBlobs();
  try {
    if (!localStorage.getItem('flowboard.workspaceSetup')) {
      openWorkspaceSetup();
    } else if (ui.view === 'home' && !localStorage.getItem('flowboard.toured')) {
      openWelcomeDialog();
    }
  } catch (err) {
    /* ignore */
  }
  migrateAttachments().then(() => {
    hydrateBlobs();
  });
  checkReminders();
  setInterval(checkReminders, 60000);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    render();
  });

  try {
    const saved = JSON.parse(localStorage.getItem('flowboard.server') || 'null');
    if (saved?.url && saved?.token) {
      Object.assign(ui.server, { url: saved.url, token: saved.token, user: saved.user, connected: true });
      connectEvents();
      fetch(`${saved.url}/api/state?token=${encodeURIComponent(saved.token)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('stale token'))))
        .then((data) => {
          if (data.state) applyExternalState(data.state);
          else ui.server.connected = false;
        })
        .catch(() => {
          // Keep the saved connection for the next online event.
          ui.server.connected = false;
        });
    }
  } catch (err) {
    /* ignore saved connection errors */
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('message', (event) => {
      const data = event.data || {};
      if (data.type === 'flowboard:openCard' && data.cardId) {
        const found = findCardById(state, data.cardId);
        if (found) openCard(data.cardId);
      }
      if (data.type === 'flowboard:goHome') {
        handleAction('go-home', document.body);
      }
    });
  }

  function setupCanvasInteractions() {
    const viewport = document.getElementById('canvas-viewport');
    const layer = document.getElementById('canvas-layer');
    if (!viewport || !layer) return;
    let panning = false;
    let panStart = null;
    let nodeDrag = null;
    viewport.onpointerdown = (e) => {
      if (e.target.classList && e.target.classList.contains('canvas-node')) return;
      panning = true;
      panStart = { x: e.clientX - (ui.canvasPan?.x || 0), y: e.clientY - (ui.canvasPan?.y || 0) };
      try { viewport.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    viewport.onpointermove = (e) => {
      if (panning && panStart) {
        ui.canvasPan = { x: e.clientX - panStart.x, y: e.clientY - panStart.y };
        layer.style.transform = `translate(${ui.canvasPan.x}px, ${ui.canvasPan.y}px) scale(${ui.canvasZoom || 1})`;
      }
      if (nodeDrag) {
        const rect = viewport.getBoundingClientRect();
        const x = (e.clientX - rect.left - (ui.canvasPan?.x || 0)) / (ui.canvasZoom || 1) - nodeDrag.offsetX;
        const y = (e.clientY - rect.top - (ui.canvasPan?.y || 0)) / (ui.canvasZoom || 1) - nodeDrag.offsetY;
        nodeDrag.el.style.left = `${x}px`;
        nodeDrag.el.style.top = `${y}px`;
        nodeDrag.x = x;
        nodeDrag.y = y;
      }
    };
    const finish = (e) => {
      if (panning) {
        panning = false;
        panStart = null;
        try { viewport.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      if (nodeDrag) {
        const board = activeBoard();
        const card = board?.lists.flatMap((list) => list.cards).find((c) => c.id === nodeDrag.id);
        if (card) {
          card.x = Math.round(nodeDrag.x);
          card.y = Math.round(nodeDrag.y);
          save();
        }
        nodeDrag = null;
      }
    };
    viewport.onpointerup = finish;
    viewport.onpointercancel = finish;
    layer.querySelectorAll('.canvas-node').forEach((node) => {
      node.onpointerdown = (e) => {
        e.stopPropagation();
        const rect = node.getBoundingClientRect();
        const vrect = viewport.getBoundingClientRect();
        const x = (rect.left - vrect.left - (ui.canvasPan?.x || 0)) / (ui.canvasZoom || 1);
        const y = (rect.top - vrect.top - (ui.canvasPan?.y || 0)) / (ui.canvasZoom || 1);
        nodeDrag = {
          el: node,
          id: node.dataset.cardId,
          offsetX: x - parseFloat(node.style.left || 0),
          offsetY: y - parseFloat(node.style.top || 0),
        };
        try { node.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      };
      node.onclick = () => openCard(node.dataset.cardId);
    });
    viewport.onwheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      ui.canvasZoom = Math.min(2, Math.max(0.4, (ui.canvasZoom || 1) + delta));
      layer.style.transform = `translate(${ui.canvasPan?.x || 0}px, ${ui.canvasPan?.y || 0}px) scale(${ui.canvasZoom})`;
    };
  }

  /* ------------------------------ editable table ------------------------------ */
  function setupTableInteractions() {
    if (ui.view !== 'board' || ui.viewMode !== 'table') return;
    const board = activeBoard();
    if (!board) return;

    $$('[data-table-title]').forEach((input) => {
      input.addEventListener('change', () => {
        const found = findCardById(state, input.dataset.cardId);
        if (!found) return;
        const value = input.value.trim();
        if (!value) {
          input.value = found.card.title;
          return;
        }
        found.card.title = value;
        found.card.updatedAt = Date.now();
        logCard(found.card, 'You renamed the card from the table', 'edit');
        save('Card renamed');
        render();
      });
    });

    $$('[data-table-list]').forEach((select) => {
      select.addEventListener('change', () => {
        const found = findCardById(state, select.dataset.cardId);
        if (!found) return;
        const target = board.lists.find((list) => list.id === select.value);
        if (!target || target.id === found.list.id) return;
        found.list.cards = found.list.cards.filter((card) => card.id !== found.card.id);
        target.cards.push(found.card);
        found.card.updatedAt = Date.now();
        logActivity(board, `You moved “${found.card.title}” from ${found.list.title} to ${target.title}`, 'move', '', found.card.id);
        save('Card moved');
        render();
      });
    });

    $$('[data-table-due]').forEach((input) => {
      input.addEventListener('change', () => {
        const found = findCardById(state, input.dataset.cardId);
        if (!found) return;
        found.card.due = input.value ? new Date(`${input.value}T12:00:00`).getTime() : null;
        if (found.card.due) found.card.dueDone = false;
        found.card.updatedAt = Date.now();
        logCard(found.card, input.value ? 'You set the due date from the table' : 'You cleared the due date from the table', 'calendar');
        save();
        render();
      });
    });

    $$('[data-table-priority]').forEach((select) => {
      select.addEventListener('change', () => {
        const found = findCardById(state, select.dataset.cardId);
        if (!found) return;
        if (select.value) found.card.priority = select.value;
        else delete found.card.priority;
        found.card.updatedAt = Date.now();
        logCard(found.card, select.value ? `You set priority to ${select.value} from the table` : 'You cleared priority from the table', 'alert');
        save();
        render();
      });
    });

    $$('[data-table-field]').forEach((input) => {
      input.addEventListener('change', () => {
        const found = findCardById(state, input.dataset.cardId);
        const field = (board.fields || []).find((f) => f.id === input.dataset.fieldId);
        if (!found || !field) return;
        let value = input.type === 'checkbox' ? input.checked : input.value;
        if (field.type === 'date') value = value ? new Date(`${value}T12:00:00`).getTime() : null;
        else if (field.type === 'number') value = value === '' ? null : Number(value);
        else if (field.type === 'multi') value = value.split(',').map((s) => s.trim()).filter(Boolean);
        found.card.fieldValues ||= {};
        if (value === '' || value == null || value === false || (Array.isArray(value) && !value.length)) delete found.card.fieldValues[field.id];
        else found.card.fieldValues[field.id] = value;
        found.card.updatedAt = Date.now();
        logCard(found.card, `You updated “${field.name}” from the table`, 'align');
        save();
        if (field.type === 'checkbox') render();
      });
    });

    $('[data-table-sort]')?.addEventListener('change', (e) => {
      const parts = e.target.value.split(':');
      const dir = parts.length > 1 ? parts.pop() : 'asc';
      ui.tableSort = { key: parts.join(':') || 'manual', dir };
      render();
    });

    $('[data-table-group]')?.addEventListener('change', (e) => {
      ui.tableGroup = e.target.value;
      render();
    });
  }
