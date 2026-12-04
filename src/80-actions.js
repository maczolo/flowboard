/* Flowboard — 80-actions.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ card actions ------------------------------ */
  function selectedCards() {
    const board = activeBoard();
    if (!board) return [];
    return board.lists.flatMap((list) =>
      list.cards.filter((c) => ui.selection.has(c.id)).map((card) => ({ card, list }))
    );
  }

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
    logActivity(board, `You duplicated “${card.title}”`, 'copy', '', card.id);
    save();
    ui.modal = { boardId: board.id, cardId: clone.id };
    render();
    renderModal();
    toast('Card duplicated');
  }

  function archiveCard() {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    card.archived = true;
    logActivity(board, `You archived “${card.title}”`, 'archive', '', card.id);
    ui.modal = null;
    save('Card archived');
    renderModal();
    render();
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
          const archived = list.cards.filter((c) => c.archived);
          const active = list.cards.filter((c) => !c.archived).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity));
          list.cards = [...active, ...archived];
          save();
          render();
          toast('List sorted by due date');
        },
      },
      {
        label: 'Sort by votes',
        icon: 'heart',
        onSelect: () => {
          list.cards.sort((a, b) => (b.votes?.length || 0) - (a.votes?.length || 0));
          save();
          render();
          toast('List sorted by votes');
        },
      },
      {
        label: listWipLimit(list) ? `WIP limit · ${listWipLimit(list)}` : 'Set WIP limit…',
        icon: 'filter',
        onSelect: () => openWipDialog(list.id),
      },
      { sep: true },
      {
        label: 'Archive list',
        icon: 'archive',
        onSelect: () => {
          list.archived = true;
          logActivity(board, `You archived list “${list.title}”`, 'archive');
          save('List archived');
          render();
        },
      },
    ]);
  }

  function duplicateCard(board, list, card) {
    const clone = JSON.parse(JSON.stringify(card));
    clone.id = uid('c');
    clone.title = `${card.title} (copy)`;
    clone.createdAt = Date.now();
    clone.updatedAt = Date.now();
    clone.comments = [];
    clone.checklist = clone.checklist.map((i) => ({ ...i, id: uid('chk') }));
    clone.attachments = clone.attachments.map((a) => ({ ...a, id: uid('att') }));
    list.cards.push(clone);
    logActivity(board, `You duplicated “${card.title}”`, 'copy', '', card.id);
    save();
    render();
    toast('Card duplicated');
  }

  function archiveCard(board, card) {
    card.archived = true;
    ui.selection.delete(card.id);
    logActivity(board, `You archived “${card.title}”`, 'archive', '', card.id);
    save('Card archived');
    render();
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
          const items = visibleLists(board)
            .filter((l) => l.id !== list.id)
            .map((l) => ({
              label: l.title,
              icon: 'board',
              onSelect: () => {
                if (/done|complete|published/i.test(l.title)) {
                  const blockers = isCardBlocked(board, card);
                  if (blockers.length) {
                    toast(`Blocked by: ${blockers.map((b) => b.title).join(', ')}`);
                    return;
                  }
                }
                const wip = wipBlocksMove(board, card, l);
                if (wip) {
                  toast(wip);
                  return;
                }
                list.cards = list.cards.filter((c) => c.id !== card.id);
                l.cards.push(card);
                card.updatedAt = Date.now();
                card.doneAt = /done|complete|published|shipped/i.test(l.title) ? Date.now() : null;
                logCard(card, `You moved this card from ${list.title} to ${l.title}`, 'move');
                logActivity(board, `You moved “${card.title}” from ${list.title} to ${l.title}`, 'move', '', card.id);
                runRules(board, { type: 'card-moved', card, from: list, to: l });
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
        onSelect: () => duplicateCard(board, list, card),
      },
      { sep: true },
      {
        label: 'Archive card',
        icon: 'archive',
        onSelect: () => archiveCard(board, card),
      },
    ]);
  }

  /* ------------------------------ actions ------------------------------ */
  const READ_ONLY_ACTIONS = new Set([
    'go-home', 'open-board', 'open-work', 'open-today', 'open-portfolio', 'search-result', 'toggle-theme', 'toggle-notifs',
    'clear-search', 'toggle-filters', 'remove-filter', 'clear-filters',
    'today-filters', 'remove-today-filter', 'clear-today-filters', 'table-columns', 'filter-connected',
    'shortcuts', 'connect-server', 'disconnect-server', 'set-view', 'work-toggle-completed',
    'cal-prev', 'cal-next', 'cal-today', 'analytics', 'export-all',
    'focus-checklist', 'install-app', 'open-dependencies', 'open-flow', 'open-conflicts', 'open-forecast', 'canvas-zoom-in', 'canvas-zoom-out', 'canvas-reset', 'focus-timer',
    'cloud-templates', 'cloud-audit', 'supabase-auth', 'supabase-sync-now', 'toggle-pulse', 'open-card', 'pulse-filter-overdue', 'pulse-wip',
  ]);

  function handleAction(action, el, e) {
    const board = activeBoard();
    if ((ui.publicShare || (ui.server.connected && ui.server.user?.role === 'viewer')) && !READ_ONLY_ACTIONS.has(action)) {
      toast('Viewers cannot edit this board.');
      return true;
    }
    switch (action) {
      case 'go-home':
        ui.view = 'home';
        ui.boardId = null;
        ui.selection.clear();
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

      case 'open-work':
        ui.view = 'work';
        ui.boardId = null;
        ui.selection.clear();
        ui.q = '';
        resetFilters();
        closePopover();
        render();
        return true;

      case 'open-today':
        ui.view = 'today';
        ui.boardId = null;
        ui.selection.clear();
        ui.q = '';
        resetFilters();
        closePopover();
        render();
        return true;

      case 'open-portfolio':
        ui.view = 'portfolio';
        ui.boardId = null;
        ui.selection.clear();
        ui.q = '';
        resetFilters();
        closePopover();
        render();
        return true;

      case 'work-toggle-completed':
        ui.workShowDone = !ui.workShowDone;
        render();
        return true;

      case 'work-toggle-done': {
        const b = state.boards.find((item) => item.id === el.dataset.boardId);
        const card = b?.lists.flatMap((list) => list.cards).find((c) => c.id === el.dataset.cardId);
        if (!card || !card.due) return true;
        const surface = ui.view === 'work' ? 'My work' : 'Today';
        card.dueDone = !card.dueDone;
        card.updatedAt = Date.now();
        logCard(card, card.dueDone ? `Due date marked complete from ${surface}` : `Due date reopened from ${surface}`, 'check');
        logActivity(b, `You ${card.dueDone ? 'completed' : 'reopened'} “${card.title}” from ${surface}`, 'check', '', card.id);
        save(card.dueDone ? 'Card completed' : 'Card reopened');
        render();
        return true;
      }

      case 'today-reschedule':
      case 'today-schedule': {
        const b = state.boards.find((item) => item.id === el.dataset.boardId);
        const card = b?.lists.flatMap((list) => list.cards).find((c) => c.id === el.dataset.cardId);
        if (!card) return true;
        const days = Math.max(0, Number(el.dataset.days) || 0);
        const hadDue = !!card.due;
        const target = new Date(todayStart() + days * DAY);
        if (card.due) {
          const old = new Date(card.due);
          target.setHours(old.getHours(), old.getMinutes(), 0, 0);
        } else {
          target.setHours(9, 0, 0, 0);
        }
        card.due = target.getTime();
        card.dueDone = false;
        card.updatedAt = Date.now();
        const label = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
        logCard(card, `Due date moved to ${label}`, 'calendar');
        logActivity(b, `You moved “${card.title}” to ${label}`, 'calendar', '', card.id);
        save(days === 0 ? (hadDue ? 'Moved to today' : 'Scheduled for today') : `Moved to ${label}`);
        render();
        return true;
      }

      case 'today-clear-done': {
        const cleared = [];
        visibleBoards().forEach((b) => {
          visibleLists(b).forEach((list) => {
            visibleCards(list).forEach((card) => {
              if (!card.dueDone || (card.updatedAt || 0) < todayStart()) return;
              card.archived = true;
              ui.selection.delete(card.id);
              cleared.push({ board: b, card });
            });
          });
        });
        if (!cleared.length) {
          toast('Nothing completed today');
          return true;
        }
        cleared.forEach(({ board: b, card }) => logActivity(b, `You archived “${card.title}”`, 'archive', '', card.id));
        save(`Archived ${cleared.length} completed card${cleared.length === 1 ? '' : 's'}`);
        render();
        return true;
      }

      case 'pin-card': {
        const found = findCardById(state, el.dataset.cardId);
        if (!found) return true;
        state.dock ||= [];
        const has = state.dock.includes(found.card.id);
        state.dock = has ? state.dock.filter((id) => id !== found.card.id) : [...state.dock, found.card.id];
        save(has ? 'Card unpinned' : 'Card pinned');
        render();
        return true;
      }

      case 'open-board': {
        const id = el.dataset.id;
        if (!state.boards.some((b) => b.id === id)) return true;
        ui.boardId = id;
        ui.view = 'board';
        ui.selection.clear();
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

      case 'search-result': {
        const id = el.dataset.boardId;
        if (!state.boards.some((b) => b.id === id)) return true;
        ui.boardId = id;
        ui.view = 'board';
        ui.selection.clear();
        ui.q = '';
        resetFilters();
        render();
        openCard(el.dataset.cardId);
        return true;
      }

      case 'set-view':
        ui.viewMode = ['calendar', 'table', 'timeline', 'map', 'photos', 'tv', 'canvas'].includes(el.dataset.mode) ? el.dataset.mode : 'board';
        render();
        return true;

      case 'table-columns':
        openTableColumnsPopover(el);
        return true;

      case 'filter-connected': {
        ui.filters.connected = el.dataset.cardId || '';
        ui.savedViewId = null;
        closeCard();
        refreshFilterUI();
        render();
        toast('Filtered to connected cards');
        return true;
      }

      case 'ai-suggest':
        openAISuggestPopover(el);
        return true;

      case 'analytics':
        openAnalyticsDialog();
        return true;

      case 'canvas-zoom-in':
        ui.canvasZoom = Math.min(2, (ui.canvasZoom || 1) + 0.1);
        render();
        return true;

      case 'canvas-zoom-out':
        ui.canvasZoom = Math.max(0.4, (ui.canvasZoom || 1) - 0.1);
        render();
        return true;

      case 'canvas-reset':
        ui.canvasPan = { x: 0, y: 0 };
        ui.canvasZoom = 1;
        render();
        return true;

      case 'portfolio-forecast':
        openPortfolioForecastDialog();
        return true;

      case 'risk-radar':
        openRiskRadarDialog(board || activeBoard());
        return true;

      case 'ask-board':
        openAskBoardDialog(board || activeBoard());
        return true;

      case 'open-forecast':
        openForecastDialog(board || activeBoard());
        return true;

      case 'open-dependencies':
        openDependencyDialog(board || activeBoard());
        return true;

      case 'open-flow':
        openFlowDialog(board || activeBoard());
        return true;

      case 'open-conflicts':
        openConflictsDialog();
        return true;

      case 'calendar-sync':
        openCalendarSyncDialog(board || activeBoard());
        return true;

      case 'publish-template':
        openPublishTemplateDialog(board || activeBoard());
        return true;

      case 'cloud-templates':
        openCloudTemplates();
        return true;

      case 'cloud-audit':
        openCloudAuditDialog();
        return true;

      case 'supabase-auth':
        openSupabaseAuthDialog();
        return true;

      case 'supabase-sync-now':
        supabaseSyncNow().then((ok) => toast(ok ? 'Supabase sync complete' : 'Supabase sync failed'));
        return true;

      case 'swimlanes':
        openSwimlanePopover(el);
        return true;

      case 'cal-prev': {
        const d = new Date(ui.calendarMonth || todayStart());
        ui.calendarMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
        render();
        return true;
      }

      case 'cal-next': {
        const d = new Date(ui.calendarMonth || todayStart());
        ui.calendarMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
        render();
        return true;
      }

      case 'cal-today':
        ui.calendarMonth = todayStart();
        render();
        return true;

      case 'marketplace':
        openMarketplaceDialog();
        return true;

      case 'community-boards':
        openCommunityBoards();
        return true;

      case 'import-trello':
        openTrelloImportDialog();
        return true;

      case 'new-workspace':
        openWorkspaceDialog();
        return true;

      case 'workspace-menu':
        openWorkspaceMenu(el);
        return true;

      case 'board-starters':
        openStartersDialog();
        return true;

      case 'export-all':
        exportAllBoards().catch(() => toast('Could not export boards.'));
        return true;

      case 'undo':
        undo();
        return true;

      case 'redo':
        redo();
        return true;

      case 'open-archive':
        openArchiveDialog();
        return true;

      case 'archived-boards':
        openArchivedBoardsDialog();
        return true;

      case 'manage-labels':
        openLabelsDialog();
        return true;

      case 'sync-now':
        flushSync().then((ok) => {
          if (!ok) toast('Still offline — changes will sync later.');
        });
        return true;

      case 'connect-server':
        openConnectDialog();
        return true;

      case 'disconnect-server':
        disconnectServer();
        return true;

      case 'install-app':
        deferredInstallPrompt?.prompt?.();
        deferredInstallPrompt = null;
        render();
        return true;

      case 'settings':
        openSettingsDialog();
        return true;

      case 'shortcuts':
        openShortcutsDialog();
        return true;

      case 'expand-list': {
        const id = el.dataset.listId;
        ui.listPages[id] = (ui.listPages[id] || 1) + 1;
        render();
        const cardsEl = $(`.list[data-list-id="${CSS.escape(id)}"] .cards`);
        if (cardsEl) cardsEl.scrollTop = cardsEl.scrollHeight;
        return true;
      }

      case 'bulk-palette':
        openBulkPalette();
        return true;

      case 'bulk-clear':
        ui.selection.clear();
        render();
        return true;

      case 'bulk-archive': {
        const items = selectedCards();
        if (!items.length) return true;
        items.forEach(({ card }) => {
          card.archived = true;
          logCard(card, 'You archived this card', 'archive');
        });
        logActivity(board, `You archived ${items.length} card${items.length === 1 ? '' : 's'}`, 'archive');
        ui.selection.clear();
        save(`${items.length} card${items.length === 1 ? '' : 's'} archived`);
        render();
        return true;
      }

      case 'bulk-move': {
        const items = selectedCards();
        if (!items.length) return true;
        openMenu(
          el,
          visibleLists(board).map((target) => ({
            label: target.title,
            icon: 'board',
            onSelect: () => {
              items.forEach(({ card, list }) => {
                if (list.id === target.id) return;
                list.cards = list.cards.filter((c) => c.id !== card.id);
                target.cards.push(card);
                logCard(card, `You moved this card to ${target.title}`, 'move');
                runRules(board, { type: 'card-moved', card, from: list, to: target });
              });
              logActivity(board, `You moved ${items.length} card${items.length === 1 ? '' : 's'} to ${target.title}`, 'move');
              ui.selection.clear();
              save(`${items.length} card${items.length === 1 ? '' : 's'} moved`);
              render();
            },
          }))
        );
        return true;
      }

      case 'use-template': {
        const templates = Array.isArray(board?.templates) ? board.templates : [];
        if (!templates.length) {
          toast('No templates yet — add one from the board menu.');
          openTemplatesDialog();
          return true;
        }
        openMenu(
          el,
          templates.map((tpl) => ({
            label: tpl.title,
            icon: 'inbox',
            onSelect: () => {
              ui.pendingTemplate = tpl;
              const composer = el.closest('.composer');
              const ta = composer ? $('textarea', composer) : null;
              if (ta) {
                ta.value = tpl.title;
                autosize(ta, 200);
                ta.focus();
              }
            },
          }))
        );
        return true;
      }

      case 'bulk-label': {
        const items = selectedCards();
        if (!items.length) return true;
        openMenu(
          el,
          board.labels.map((label) => ({
            label: label.name,
            icon: 'tag',
            onSelect: () => {
              const allHave = items.every(({ card }) => card.labels.includes(label.id));
              items.forEach(({ card }) => {
                card.labels = allHave ? card.labels.filter((id) => id !== label.id) : [...new Set([...card.labels, label.id])];
                logCard(card, `${allHave ? 'Removed' : 'Added'} label “${label.name}”`, 'tag');
              });
              ui.selection.clear();
              save(`Label “${label.name}” updated on ${items.length} cards`);
              render();
            },
          }))
        );
        return true;
      }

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

      case 'toggle-contrast':
        ui.highContrast = !ui.highContrast;
        try {
          localStorage.setItem('flowboard.highContrast', ui.highContrast ? '1' : '0');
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

      case 'today-filters':
        openTodayFilterPopover(el);
        return true;

      case 'remove-today-filter': {
        const kind = el.dataset.kind;
        if (kind === 'label') ui.todayFilters.labels = ui.todayFilters.labels.filter((id) => id !== el.dataset.id);
        if (kind === 'member') ui.todayFilters.members = ui.todayFilters.members.filter((id) => id !== el.dataset.id);
        if (kind === 'priority') ui.todayFilters.priority = '';
        render();
        return true;
      }

      case 'clear-today-filters':
        resetTodayFilters();
        render();
        return true;

      case 'open-members':
        openMembersDialog();
        return true;

      case 'remove-filter': {
        const kind = el.dataset.kind;
        if (kind === 'label') ui.filters.labels = ui.filters.labels.filter((id) => id !== el.dataset.id);
        if (kind === 'member') ui.filters.members = ui.filters.members.filter((id) => id !== el.dataset.id);
        if (kind === 'due') ui.filters.due = '';
        if (kind === 'priority') ui.filters.priority = '';
        if (kind === 'type') ui.filters.type = '';
        if (kind === 'connected') ui.filters.connected = '';
        if (kind === 'field') delete ui.filters.fields[el.dataset.id];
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

      case 'apply-saved-view': {
        if (!board) return true;
        const viewId = el.dataset.viewId;
        if (!viewId) {
          ui.savedViewId = null;
          resetFilters();
          ui.tableSort = { key: 'manual', dir: 'asc' };
          ui.tableGroup = '';
          ui.tableHidden = [];
          refreshFilterUI();
          render();
          return true;
        }
        const view = (board.savedViews || []).find((item) => item.id === viewId);
        if (!view) return true;
        ui.filters = { labels: [], members: [], due: '', priority: '', type: '', fields: {}, connected: '', ...JSON.parse(JSON.stringify(view.filters || {})) };
        ui.savedViewId = view.id;
        ui.viewMode = view.viewMode || 'board';
        ui.swimlane = view.swimlane || null;
        ui.tableSort = view.tableSort ? { key: view.tableSort.key || 'manual', dir: view.tableSort.dir === 'desc' ? 'desc' : 'asc' } : { key: 'manual', dir: 'asc' };
        ui.tableGroup = view.tableGroup || '';
        ui.tableHidden = Array.isArray(view.tableHidden) ? [...view.tableHidden] : [];
        refreshFilterUI(true);
        render();
        toast(`View “${view.name}” applied`);
        return true;
      }

      case 'save-view':
      case 'manage-saved-views':
        openSavedViewsDialog(board);
        return true;

      case 'open-card':
        openCard(el.dataset.cardId);
        return true;

      case 'duplicate-card': {
        const found = getCard(board, el.dataset.cardId);
        if (found) duplicateCard(board, found.list, found.card);
        return true;
      }

      case 'archive-card': {
        const found = getCard(board, el.dataset.cardId);
        if (found) archiveCard(board, found.card);
        return true;
      }

      case 'card-menu':
        openCardMenu(el.dataset.cardId, el);
        return true;

      case 'card-labels':
        openLabelPicker(el);
        return true;

      case 'card-type':
        openCardTypePicker(el);
        return true;

      case 'card-priority':
        openCardPriorityPicker(el);
        return true;

      case 'card-members':
        openMembersPicker(el);
        return true;

      case 'card-due':
        openDuePicker(el);
        return true;

      case 'card-start':
        openStartPicker(el);
        return true;

      case 'card-stickers':
        openStickerPicker(el);
        return true;

      case 'card-location':
        openLocationPicker(el);
        return true;

      case 'apply-checklist-template':
        openChecklistTemplatePicker(el);
        return true;

      case 'remove-sticker': {
        const ctx = modalContext();
        if (!ctx) return true;
        const emoji = el.dataset.emoji;
        ctx.card.stickers = (ctx.card.stickers || []).filter((s) => s !== emoji);
        ctx.card.updatedAt = Date.now();
        logCard(ctx.card, `You removed the ${emoji} sticker`, 'heart');
        save();
        renderModal();
        return true;
      }

      case 'card-cover':
        openCoverPicker(el);
        return true;

      case 'card-attachment':
        pickAttachments();
        return true;

      case 'card-move':
        openMovePicker(el);
        return true;

      case 'send-card':
        openSendToBoardDialog();
        return true;

      case 'card-time': {
        const el2 = $('[data-time-estimate]');
        el2?.scrollIntoView({ block: 'center' });
        el2?.focus();
        return true;
      }

      case 'toggle-approval': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { card } = ctx;
        const id = el.dataset.memberId;
        card.approvals ||= [];
        const had = card.approvals.includes(id);
        card.approvals = had ? card.approvals.filter((x) => x !== id) : [...card.approvals, id];
        logCard(card, had ? 'An approval was withdrawn' : 'A member approved this card', 'check');
        save(had ? 'Approval withdrawn' : 'Card approved');
        render();
        renderModal();
        return true;
      }

      case 'reply-comment':
        ui.commentReply = el.dataset.commentId;
        renderModal();
        $('[data-role="comment-input"]')?.focus();
        return true;

      case 'cancel-reply':
        ui.commentReply = null;
        renderModal();
        return true;

      case 'resolve-comment': {
        const ctx = modalContext();
        if (!ctx) return true;
        const comment = ctx.card.comments.find((c) => c.id === el.dataset.commentId);
        if (!comment) return true;
        comment.resolved = !comment.resolved;
        logCard(ctx.card, comment.resolved ? 'You resolved a comment' : 'You reopened a comment', 'check');
        save();
        renderModal();
        return true;
      }

      case 'record-video': {
        const ctx = modalContext();
        if (!ctx) return true;
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast('Video recording is not supported here.');
        (async () => {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            const chunks = [];
            const recorder = new MediaRecorder(stream);
            recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
            recorder.onstop = () => {
              const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
              const reader = new FileReader();
              reader.onload = () => {
                const now = Date.now();
                ctx.card.comments.push({
                  id: uid('cm'), author: ui.server.user?.name || 'You',
                  text: $('[data-role="comment-input"]')?.value.trim() || 'Video update',
                  ts: now, mentions: [], parentId: ui.commentReply || null, resolved: false, reactions: {}, video: reader.result,
                });
                ui.commentReply = null;
                logCard(ctx.card, 'You recorded a video reply', 'image');
                save('Video reply added');
                render();
                renderModal();
              };
              reader.readAsDataURL(blob);
              stream.getTracks().forEach((t) => t.stop());
            };
            recorder.start();
            toast('Recording… click the button again to stop.');
            const stop = () => {
              if (recorder.state !== 'inactive') recorder.stop();
              el.removeEventListener('click', stop);
            };
            setTimeout(() => el.addEventListener('click', stop), 0);
            setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, 60000);
          } catch (err) {
            toast('Could not start recording.');
          }
        })();
        return true;
      }

      case 'edit-comment': {
        const key = `${modalContext()?.card.id}|${el.dataset.commentId}`;
        ui.editingComment = ui.editingComment === key ? null : key;
        renderModal();
        $(`[data-comment-edit="${CSS.escape(el.dataset.commentId)}"]`)?.focus();
        return true;
      }

      case 'toggle-vote': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { card } = ctx;
        card.votes ||= [];
        const had = card.votes.includes('m_you');
        card.votes = had ? card.votes.filter((id) => id !== 'm_you') : [...card.votes, 'm_you'];
        logCard(card, had ? 'You removed your vote' : 'You voted for this card', 'heart');
        save(had ? 'Vote removed' : 'Vote added');
        render();
        renderModal();
        return true;
      }

      case 'toggle-reaction': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { card, board } = ctx;
        const target = el.dataset.reactTarget;
        const id = el.dataset.reactId;
        const emoji = el.dataset.emoji;
        const item = target === 'card' ? card : board.lists.flatMap((l) => l.cards).flatMap((c) => c.comments).find((c) => c.id === id);
        if (!item) return true;
        item.reactions ||= {};
        const users = item.reactions[emoji] || [];
        item.reactions[emoji] = users.includes('m_you') ? users.filter((u) => u !== 'm_you') : [...users, 'm_you'];
        if (!item.reactions[emoji].length) delete item.reactions[emoji];
        logCard(card, `You reacted ${emoji}`, 'activity');
        save();
        renderModal();
        return true;
      }

      case 'toggle-timer': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { card } = ctx;
        if (card.timerStart) {
          card.time ||= { estimate: 0, entries: [] };
          card.time.entries ||= [];
          card.time.entries.push({ start: card.timerStart, end: Date.now() });
          delete card.timerStart;
          logCard(card, 'You stopped the timer', 'clock');
          save('Timer stopped');
        } else {
          card.timerStart = Date.now();
          logCard(card, 'You started the timer', 'clock');
          save('Timer started');
        }
        render();
        renderModal();
        return true;
      }

      case 'remove-link': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { card } = ctx;
        const id = el.dataset.linkId;
        card.links = (card.links || []).filter((x) => x !== id);
        if (card.linkTypes) delete card.linkTypes[id];
        const found = findCardById(state, id);
        if (found) {
          found.card.links = (found.card.links || []).filter((x) => x !== card.id);
          if (found.card.linkTypes) delete found.card.linkTypes[card.id];
        }
        logCard(card, 'You removed a card link', 'link');
        save();
        render();
        renderModal();
        return true;
      }

      case 'voice-card': {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return toast('Voice input is not supported in this browser.');
        const recognition = new SR();
        recognition.lang = navigator.language || 'en-US';
        recognition.interimResults = false;
        recognition.onstart = () => toast('Listening…');
        recognition.onresult = (event) => {
          const transcript = event.results[0][0].transcript;
          const composer = $('.composer');
          const ta = composer && $('textarea', composer);
          if (ta) {
            ta.value = transcript;
            autosize(ta, 200);
            ta.focus();
          }
        };
        recognition.onerror = () => toast('Could not hear you — try again.');
        recognition.start();
        return true;
      }

      case 'card-sprint':
        openSprintPicker(el);
        return true;

      case 'card-assignee':
        openAssigneePicker(el);
        return true;

      case 'card-links':
        openLinkPicker(el);
        return true;

      case 'toggle-dock': {
        const ctx = modalContext();
        if (!ctx) return true;
        state.dock ||= [];
        const has = state.dock.includes(ctx.card.id);
        state.dock = has ? state.dock.filter((id) => id !== ctx.card.id) : [...state.dock, ctx.card.id];
        save(has ? 'Card unpinned' : 'Card pinned');
        render();
        renderModal();
        return true;
      }

      case 'card-qr': {
        const ctx = modalContext();
        if (!ctx) return true;
        if (typeof QRCode === 'undefined') return toast('QR generator is unavailable.');
        const link = `${location.origin}${location.pathname}?board=${encodeURIComponent(ctx.board.id)}&card=${encodeURIComponent(ctx.card.id)}`;
        QRCode.toDataURL(link, { width: 320, margin: 2 }).then((url) => {
          openDialog(`<h2>Card QR</h2><img src="${url}" alt="QR code" style="display:block;margin:0 auto 12px;max-width:100%" /><p class="empty-note">Scan to open this card on another device.</p><div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`);
        }).catch(() => toast('Could not generate QR code.'));
        return true;
      }

      case 'toggle-follow': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { board, card } = ctx;
        board.follows ||= { labels: [], cards: [] };
        board.follows.cards ||= [];
        const has = board.follows.cards.includes(card.id);
        board.follows.cards = has ? board.follows.cards.filter((id) => id !== card.id) : [...board.follows.cards, card.id];
        save(has ? 'Unfollowed card' : 'Following card');
        render();
        renderModal();
        return true;
      }

      case 'toggle-watch': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { board, card } = ctx;
        card.watching = !card.watching;
        logActivity(board, card.watching ? `You are watching “${card.title}”` : `You stopped watching “${card.title}”`, 'bell', 'm_you');
        logCard(card, card.watching ? 'You started watching this card' : 'You stopped watching this card', 'bell');
        save(card.watching ? 'Watching card' : 'Stopped watching');
        render();
        renderModal();
        return true;
      }

      case 'toggle-recurring': {
        const ctx = modalContext();
        if (!ctx) return true;
        const { card } = ctx;
        if (card.recurring) {
          delete card.recurring;
          logCard(card, 'You stopped the recurrence', 'repeat');
        } else {
          card.recurring = true;
          card.dueRecurrence ||= 'weekly';
          if (!card.due) card.due = Date.now() + 7 * DAY;
          logCard(card, `You made this card recurring (${card.dueRecurrence})`, 'repeat');
        }
        save(card.recurring ? 'Card is now recurring' : 'Recurrence removed');
        render();
        renderModal();
        return true;
      }

      case 'card-snooze':
        openSnoozePicker(el);
        return true;

      case 'snoozed':
        openSnoozedDialog();
        return true;

      case 'presentation':
        ui.presentation = !ui.presentation;
        render();
        return true;

      case 'toggle-pulse':
        ui.pulseOpen = !ui.pulseOpen;
        render();
        return true;

      case 'pulse-filter-overdue': {
        if (!board) return true;
        ui.filters.due = 'overdue';
        ui.q = '';
        refreshFilterUI();
        render();
        toast('Showing overdue cards');
        return true;
      }

      case 'pulse-wip': {
        if (!board) return true;
        const atLimit = visibleLists(board).filter((l) => listWipLimit(l) && listActiveCount(l) >= listWipLimit(l));
        if (!atLimit.length) {
          toast('No lists at their WIP limit');
          return true;
        }
        const target = $(`.list[data-list-id="${CSS.escape(atLimit[0].id)}"]`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          target.classList.add('wip-flash');
          setTimeout(() => target.classList.remove('wip-flash'), 1400);
        }
        toast(atLimit.length === 1 ? `“${atLimit[0].title}” is at its WIP limit` : `${atLimit.length} lists are at their WIP limit`);
        return true;
      }

      case 'focus-timer':
        openFocusTimer();
        return true;

      case 'focus-card':
        openFocusTimer({ cardId: el.dataset.cardId });
        return true;

      case 'focus-queue':
        if (!(state.dock || []).some((id) => findCardById(state, id))) {
          toast('Pin a card first');
          return true;
        }
        openFocusTimer({ queue: true });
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

      case 'card-embed': {
        const ctx = modalContext();
        if (!ctx) return true;
        openDialog(
          `<h2>Embed a link</h2>
           <p>Figma, Zoom, Google Meet, YouTube, and other HTTPS pages can be embedded.</p>
           <div class="field"><label for="embedUrl">URL</label><input id="embedUrl" data-embed-url placeholder="https://…" /></div>
           <div class="dialog-actions"><button class="btn primary" data-save-embed>Embed</button></div>`,
          {
            onMount(dialog, close) {
              $('[data-save-embed]', dialog).addEventListener('click', () => {
                const url = $('[data-embed-url]', dialog).value.trim();
                if (!/^https?:\/\//i.test(url)) return toast('Enter an http(s) URL.');
                ctx.card.embeds ||= [];
                ctx.card.embeds.push(url);
                logCard(ctx.card, 'You embedded a link', 'link');
                close();
                save('Embed added');
                render();
                renderModal();
              });
            },
          }
        );
        return true;
      }

      case 'remove-embed': {
        const ctx = modalContext();
        if (!ctx) return true;
        ctx.card.embeds = (ctx.card.embeds || []).filter((_, i) => i !== Number(el.dataset.embedIndex));
        save('Embed removed');
        render();
        renderModal();
        return true;
      }

      case 'popout-card': {
        const ctx = modalContext();
        if (!ctx) return true;
        const base = location.pathname || 'index.html';
        window.open(`${base}?board=${encodeURIComponent(ctx.board.id)}&card=${encodeURIComponent(ctx.card.id)}`, '_blank', 'width=760,height=900');
        return true;
      }

      case 'toggle-desc-preview':
        ui.descPreview = !ui.descPreview;
        renderModal();
        return true;

      case 'archive-card':
        archiveCard();
        return true;

      case 'toggle-all-check': {
        const ctx = modalContext();
        if (!ctx || !ctx.card.checklist.length) return true;
        const { card } = ctx;
        const allDone = card.checklist.every((i) => i.done);
        card.checklist.forEach((i) => (i.done = !allDone));
        logCard(card, allDone ? 'You unchecked every checklist item' : 'You completed every checklist item', 'check-square');
        card.updatedAt = Date.now();
        save();
        render();
        renderModal();
        return true;
      }

      case 'attachment-menu':
        openAttachmentMenu(el, el.dataset.attId);
        return true;

      case 'promote-check': {
        const ctx = modalContext();
        if (!ctx) return true;
        const item = ctx.card.checklist.find((i) => i.id === el.dataset.itemId);
        if (!item) return true;
        if (item.cardId) {
          const found = findCardById(state, item.cardId);
          if (found) {
            ui.boardId = found.board.id;
            ui.workspaceId = found.board.workspaceId || ui.workspaceId;
            ui.modal = { boardId: found.board.id, cardId: found.card.id };
            render();
            renderModal();
          } else {
            toast('That card no longer exists.');
          }
          return true;
        }
        const now = Date.now();
        const promoted = {
          id: uid('c'), title: item.text, desc: '', labels: [], due: null, dueDone: false, members: [],
          checklist: [], comments: [], attachments: [], activity: [], fieldValues: {},
          time: { estimate: 0, entries: [] }, links: [], votes: [], reactions: {}, approvals: [],
          parentId: ctx.card.id, sprintId: ctx.card.sprintId || null, snoozedUntil: null,
          crdt: null, cover: null, createdAt: now, updatedAt: now,
        };
        ctx.list.cards.push(promoted);
        item.done = true;
        item.cardId = promoted.id;
        logCard(ctx.card, `You converted “${item.text}” into a card`, 'check-square');
        save('Checklist item converted to a card');
        render();
        renderModal();
        toast('Checklist item converted to a card');
        return true;
      }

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
