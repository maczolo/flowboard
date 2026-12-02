/* Flowboard — 30-drag.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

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
    const targetEl = $(`.card[data-card-id="${cardId}"]`)?.closest('.list');
    const target = board.lists.find((l) => l.id === targetEl?.dataset.listId);
    const moving = findCardById(state, cardId)?.card;
    if (target && moving) {
      const wip = typeof wipBlocksMove === 'function' ? wipBlocksMove(board, moving, target) : '';
      if (wip) {
        toast(wip);
        render();
        return;
      }
    }
    if (target && /done|complete|published/i.test(target.title) && moving) {
      const blockers = isCardBlocked(board, moving);
      if (blockers.length) {
        toast(`Blocked by: ${blockers.map((c) => c.title).join(', ')}`);
        render();
        return;
      }
    }
    const all = new Map();
    board.lists.forEach((l) => l.cards.forEach((c) => all.set(c.id, c)));
    const order = {};
    $$('.board-view .cards').forEach((cardsEl) => {
      order[cardsEl.dataset.cards] = $$('.card', cardsEl).map((c) => c.dataset.cardId);
    });
    board.lists.forEach((list) => {
      if (!order[list.id]) return;
      // Archived cards stay in the model but have no DOM node to read an order from.
      const archived = list.cards.filter((c) => c.archived);
      list.cards = [...order[list.id].map((id) => all.get(id)).filter(Boolean), ...archived];
    });
    const card = all.get(cardId);
    const targetListEl = $(`.card[data-card-id="${cardId}"]`)?.closest('.list');
    const targetListId = targetListEl?.dataset.listId;
    const from = board.lists.find((l) => l.id === sourceListId);
    const to = board.lists.find((l) => l.id === targetListId);
    if (card && to && sourceListId && sourceListId !== targetListId) {
      card.updatedAt = Date.now();
      card.doneAt = /done|complete|published|shipped/i.test(to.title) ? Date.now() : null;
      logCard(card, `You moved this card from ${from?.title || 'another list'} to ${to.title}`, 'move');
      logActivity(board, `You moved “${card.title}” from ${from?.title || 'another list'} to ${to.title}`, 'move', '', card.id);
      runRules(board, { type: 'card-moved', card, from, to });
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
          // Quick horizontal swipes are shortcuts: right opens the card menu,
          // left archives the card. Long-press still starts a drag.
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            const cardId = cardEl.dataset.cardId;
            cleanup();
            suppressClick = true;
            setTimeout(() => { suppressClick = false; }, 250);
            if (dx > 0) {
              const btn = $('[data-action="card-menu"]', cardEl);
              if (btn) openCardMenu(cardId, btn);
              else openCard(cardId);
            } else {
              const board = activeBoard();
              const found = board && getCard(board, cardId);
              if (found) {
                found.card.archived = true;
                logCard(found.card, 'You archived this card with a swipe', 'archive');
                logActivity(board, `You archived “${found.card.title}”`, 'archive', '', found.card.id);
                save('Card archived');
                render();
              }
            }
            return;
          }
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
      if (next.length === visibleLists(board).length) {
        board.lists = [...next, ...board.lists.filter((l) => l.archived)];
      }
      save();
      render();
    };

    const onCancel = () => cleanup();

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }
