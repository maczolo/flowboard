/* Flowboard — 20-ui.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ toast ------------------------------ */
  function announce(message) {
    const status = $('#a11y-status');
    if (!status) return;
    // Clearing first makes repeated messages (e.g. two syncs) speak again.
    status.textContent = '';
    requestAnimationFrame(() => {
      status.textContent = String(message || '');
    });
  }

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

  /* ------------------------------ bulk selection ------------------------------ */
  function renderSelectionBar() {
    let bar = $('#selection-bar');
    if (ui.view !== 'board' || !ui.selection.size) {
      bar?.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'selection-bar';
      bar.className = 'selection-bar';
      document.body.appendChild(bar);
      bar.innerHTML = `<span class="selection-count"><strong data-sel-count></strong> selected</span>
        <button class="btn sm" data-action="bulk-move">${icon('move')} Move</button>
        <button class="btn sm" data-action="bulk-label">${icon('tag')} Label</button>
        <button class="btn sm" data-action="bulk-archive">${icon('archive')} Archive</button>
        <button class="btn sm" data-action="bulk-palette">${icon('grid')} More</button>
        <button class="icon-btn small" data-action="bulk-clear" aria-label="Clear selection">${icon('x')}</button>`;
    }
    $('[data-sel-count]', bar).textContent = ui.selection.size;
  }

  /* ------------------------------ focus dock ------------------------------ */
  function renderDock() {
    let dock = $('#focus-dock');
    const cards = (state.dock || []).map((id) => findCardById(state, id)).filter(Boolean);
    if (!cards.length) {
      dock?.remove();
      return;
    }
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'focus-dock';
      document.body.appendChild(dock);
    }
    dock.innerHTML = `<span class="dock-label">Pinned${cards.length > 1 ? ` · ${cards.length}` : ''}</span><button class="dock-start" data-action="focus-queue" title="Focus through pinned cards" aria-label="Start focus queue">${icon('target')}</button>${cards.map(({ board, card }) => `<button class="dock-chip" data-action="search-result" data-board-id="${board.id}" data-card-id="${card.id}">${esc(card.title)}</button>`).join('')}`;
  }

  /* ------------------------------ sync status ------------------------------ */
  function renderSyncBadge() {
    const badge = $('#sync-badge');
    if (badge) badge.textContent = ui.pendingSync ? 'Sync pending' : 'Synced';
    const btn = $('[data-action="sync-now"]');
    if (btn) btn.hidden = !ui.pendingSync;
  }

  /* ------------------------------ collaboration indicators ------------------------------ */
  function renderCollabIndicators() {
    $$('.collab-indicator').forEach((el) => el.remove());
    if (!ui.modal) return;
    const id = ui.modal.cardId;
    const notes = [
      ...Object.values(ui.remoteFocus || {}).filter((f) => f.cardId === id).map((f) => `${f.name} is viewing`),
      ...Object.values(ui.remoteTyping || {}).filter((t) => t.cardId === id).map((t) => `${t.name} is typing…`),
    ];
    if (!notes.length) return;
    const el = document.createElement('div');
    el.className = 'collab-indicator';
    el.textContent = notes.join(' · ');
    $('.modal-head')?.appendChild(el);
  }

  /* ------------------------------ live cursors ------------------------------ */
  function renderCursors() {
    let layer = $('#cursor-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'cursor-layer';
      document.body.appendChild(layer);
    }
    const now = Date.now();
    const cursors = [...ui.remoteCursors.entries()].filter(
      ([token, c]) => token !== ui.server.token && c.boardId === ui.boardId && now - (c.ts || 0) < 15000
    );
    layer.innerHTML = cursors
      .map(([token, c]) => {
        const hue = [...String(c.name)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 360;
        const color = `hsl(${hue} 70% 55%)`;
        return `<div class="remote-cursor" data-cursor-token="${esc(token)}" style="left:${c.x}px;top:${c.y}px;--cc:${color}">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="${color}" stroke="#fff" stroke-width="1.5"><path d="M4 2l16 10-7 1-3 7z"/></svg>
          <span>${esc(c.name)}</span>
        </div>`;
      })
      .join('');
    $$('.card.remote-viewing').forEach((el) => el.classList.remove('remote-viewing'));
    $$('.remote-viewing-label').forEach((el) => el.remove());
    cursors.forEach(([, c]) => {
      if (!c.cardId) return;
      const card = $(`.card[data-card-id="${CSS.escape(c.cardId)}"]`);
      if (!card) return;
      card.classList.add('remote-viewing');
      const rect = card.getBoundingClientRect();
      const label = document.createElement('div');
      label.className = 'remote-viewing-label';
      label.textContent = c.name;
      label.style.left = `${rect.left}px`;
      label.style.top = `${rect.top - 18}px`;
      layer.appendChild(label);
    });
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
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function trapFocus(root) {
    const onKey = (e) => {
      if (e.key !== 'Tab') return;
      const items = $$(FOCUSABLE, root).filter((el) => el.getClientRects().length);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    root.addEventListener('keydown', onKey);
    return () => root.removeEventListener('keydown', onKey);
  }

  function openDialog(html, opts = {}) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="dialog ${opts.className || ''}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(backdrop);
    const dialog = $('.dialog', backdrop);
    dialog.setAttribute('aria-label', $('h2', dialog)?.textContent?.trim() || 'Dialog');
    const previousFocus = document.activeElement;
    const releaseFocus = trapFocus(dialog);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(null);
      }
    };
    const close = (value) => {
      document.removeEventListener('keydown', onKey);
      releaseFocus();
      backdrop.remove();
      previousFocus?.focus?.();
      opts.onClose?.(value);
    };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close(null);
    });
    $$('[data-close]', dialog).forEach((btn) => btn.addEventListener('click', () => close(null)));
    opts.onMount?.(dialog, close);
    $(FOCUSABLE, dialog)?.focus();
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
      const previousFocus = document.activeElement;
      const dialog = $('.dialog', backdrop);
      const releaseFocus = trapFocus(dialog);
      const done = (value) => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        releaseFocus();
        previousFocus?.focus?.();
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
          <button class="btn ghost sm" data-action="use-template" data-list-id="${listId}">${icon('copy')} Template</button>
          <button class="btn ghost sm" data-action="voice-card" data-list-id="${listId}" title="Dictate a card">${icon('message')} Voice</button>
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
    const tpl = ui.pendingTemplate;
    const card = {
      id: uid('c'),
      title: clean,
      desc: tpl?.desc || '',
      labels: tpl ? [...(tpl.labels || [])] : [],
      due: null,
      dueDone: false,
      members: tpl ? [...(tpl.members || [])] : [],
      checklist: (tpl?.checklist || []).map((text) => ({ id: uid('chk'), text, done: false })),
      comments: [],
      attachments: [],
      activity: [{ id: uid('ca'), ts: now, icon: 'plus', text: `You added this card to ${list.title}${tpl ? ` from the “${tpl.title}” template` : ''}` }],
      cover: null,
      createdAt: now,
      updatedAt: now,
    };
    list.cards.push(card);
    if (typeof triageCard === 'function') triageCard(board, card);
    ui.pendingTemplate = null;
    logActivity(board, `You added “${clean}” to ${list.title}`, 'plus', '', card.id);
    runRules(board, { type: 'card-created', card, list });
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
