/* Flowboard — 90-events.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ event wiring ------------------------------ */
  let lastCursorSent = 0;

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
      if (ui.server.connected && ui.server.user?.role === 'viewer') return;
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
  setInterval(recordSnapshots, 60 * 60 * 1000);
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
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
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
    toast('Back online');
  });
  window.addEventListener('offline', () => {
    ui.online = false;
    render();
    toast('Offline — changes are saved locally');
  });

  /* ------------------------------ multi-tab sync ------------------------------ */
  function applyExternalState(next) {
    if (!next || !Array.isArray(next.boards)) return;
    if (dragState) return;
    state = ui.server.connected ? mergeStates(state, next) : normalizeState(next) || next;
    historyCurrent = JSON.stringify(state);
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
  applyViewFromHash();
  recordSnapshots();
  render();
  hydrateBlobs();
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
          else disconnectServer();
        })
        .catch(() => disconnectServer());
    }
  } catch (err) {
    /* ignore saved connection errors */
  }
