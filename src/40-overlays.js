/* Flowboard — 40-overlays.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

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
    const items = board
      ? board.activity
      : state.boards
          .flatMap((b) => b.activity.map((a) => ({ ...a, boardTitle: b.title, boardId: b.id })))
          .sort((a, b) => b.ts - a.ts)
          .slice(0, 60);
    const unread = (a) => !a.read && a.ts > (state.boards.find((b) => b.id === (a.boardId || board?.id))?.lastSeen || 0);
    const panel = document.createElement('div');
    panel.className = 'notif-panel';
    panel.innerHTML = `
      <div class="notif-head"><h3>Notifications</h3><button class="icon-btn small" data-close-notif aria-label="Close">${icon('x')}</button></div>
      <div class="notif-tools">
        <label class="notif-filter"><input type="checkbox" data-only-unread /> Unread only</label>
        <label class="notif-filter"><input type="checkbox" data-only-mentions /> Mentions of me</label>
        <label class="notif-filter"><input type="checkbox" data-only-following /> Following</label>
        <button class="btn ghost sm" data-mark-all>Mark all read</button>
      </div>
      <div class="notif-list"></div>`;
    document.body.appendChild(panel);
    notifEl = panel;
    const list = $('.notif-list', panel);
    const row = (a) => `<div class="notif-item ${unread(a) ? 'unread' : ''}">
      <span class="notif-icon">${icon(a.icon || 'activity')}</span>
      <div>
        ${a.boardTitle ? `<div class="notif-board">${esc(a.boardTitle)}</div>` : ''}
        <div class="notif-text">${esc(a.text)}</div>
        <div class="notif-time">${timeAgo(a.ts)}</div>
      </div>
      <button class="icon-btn small" data-mark-read="${a.id}" title="Mark read" aria-label="Mark read">${icon('check')}</button>
    </div>`;
    const paint = () => {
      const onlyUnread = $('[data-only-unread]', panel).checked;
      const onlyMentions = $('[data-only-mentions]', panel).checked;
      const onlyFollowing = $('[data-only-following]', panel).checked;
      const followed = (board?.follows?.cards || []).map((id) => board.lists.flatMap((l) => l.cards).find((c) => c.id === id)?.title).filter(Boolean);
      let shown = items.filter((a) =>
        (!onlyUnread || unread(a)) &&
        (!onlyMentions || a.target === 'm_you') &&
        (!onlyFollowing || followed.some((t) => a.text.includes(t)))
      );
      if (!shown.length) {
        list.innerHTML = `<div class="notif-empty">${onlyMentions ? 'No mentions of you yet.' : onlyUnread ? 'Nothing unread.' : "You're all caught up."}</div>`;
        return;
      }
      const unreadItems = shown.filter(unread);
      const readItems = shown.filter((a) => !unread(a));
      list.innerHTML =
        (unreadItems.length ? `<div class="notif-section">Unread <span class="muted-count">${unreadItems.length}</span></div>${unreadItems.map(row).join('')}` : '') +
        (readItems.length ? `<div class="notif-section">Earlier</div>${readItems.map(row).join('')}` : '');
    };
    paint();
    $('[data-close-notif]', panel).addEventListener('click', closeNotifications);
    $('[data-only-unread]', panel).addEventListener('change', paint);
    $('[data-only-mentions]', panel).addEventListener('change', paint);
    $('[data-only-following]', panel).addEventListener('change', paint);
    $('[data-mark-all]', panel).addEventListener('click', () => {
      items.forEach((a) => {
        const b = state.boards.find((x) => x.id === (a.boardId || board?.id));
        if (b) b.lastSeen = Date.now();
        a.read = true;
      });
      save();
      render();
      paint();
    });
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mark-read]');
      if (!btn) return;
      const a = items.find((x) => x.id === btn.dataset.markRead);
      if (!a) return;
      a.read = true;
      save();
      paint();
    });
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
    const chosen = {
      bg: board?.bg || BG_KEYS[state.boards.length % BG_KEYS.length],
      bgColor: board?.bgColor || '#6366f1',
      approvalRequired: !!board?.approvalRequired,
      bgImageKey: board?.bgImageKey || null,
      pendingBgImage: null,
    };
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
         <div class="field" style="margin-top:8px"><label for="customBg">Custom colour</label><input id="customBg" type="color" data-bg-color value="${esc(chosen.bgColor)}" /></div>
         <div class="field" style="margin-top:8px"><label for="boardBgImage">Background image (optional)</label><input id="boardBgImage" type="file" accept="image/*" data-bg-image /><button class="btn ghost sm" data-bg-image-remove style="margin-top:6px">Remove image</button></div>
         <label class="check-row" style="margin-top:8px"><input type="checkbox" data-approval-required ${chosen.approvalRequired ? 'checked' : ''} /> Require approval before Done</label>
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
          $('[data-bg-color]', dialog).addEventListener('input', (e) => {
            chosen.bg = 'custom';
            chosen.bgColor = e.target.value;
            sync();
          });
          $('[data-bg-image]', dialog).addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (!file.type.startsWith('image/')) return toast('Choose an image file.');
            if (file.size > 25 * 1024 * 1024) return toast('Background images must be under 25 MB.');
            chosen.pendingBgImage = file;
            toast(`${file.name} will be used as the board background.`);
          });
          $('[data-bg-image-remove]', dialog).addEventListener('click', () => {
            chosen.bgImageKey = null;
            chosen.pendingBgImage = null;
            $('[data-bg-image]', dialog).value = '';
            toast('Background image removed — save to apply.');
          });
          input.focus();
          input.select();
          const submit = async () => {
            const title = input.value.trim();
            if (!title) {
              input.focus();
              return;
            }
            if (chosen.pendingBgImage) {
              const key = uid('bg');
              try {
                await idbPut(key, chosen.pendingBgImage);
                chosen.bgImageKey = key;
                blobUrls.delete(key);
              } catch (err) {
                toast('Could not store the background image.');
              }
            }
            if (editing) {
              board.title = title;
              board.bg = chosen.bg;
              board.bgColor = chosen.bgColor;
              board.bgImageKey = chosen.bgImageKey;
              board.approvalRequired = $('[data-approval-required]', dialog).checked;
              logActivity(board, `You updated the board`, 'edit');
              save();
              close();
              render();
            } else {
              const now = Date.now();
              const newBoard = {
                id: uid('b'),
                workspaceId: ui.workspaceId,
                title,
                bg: chosen.bg,
                bgColor: chosen.bgColor,
                bgImageKey: chosen.bgImageKey,
                approvalRequired: chosen.approvalRequired,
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
      ...getPlugins().map((p) => p.boardMenu?.(board)).filter(Boolean),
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
      { label: 'Save as starter', icon: 'inbox', onSelect: () => saveAsStarter(board) },
      {
        label: 'Archive board',
        icon: 'archive',
        onSelect: async () => {
          const ok = await confirmDialog({
            title: `Archive “${board.title}”?`,
            message: 'The board is hidden from home but stays on this device. Restore it from the workspace menu.',
            confirmText: 'Archive board',
          });
          if (!ok) return;
          board.archived = true;
          if (ui.boardId === board.id) {
            ui.boardId = null;
            ui.view = 'home';
          }
          save('Board archived');
          render();
          toast('Board archived');
        },
      },
      { label: 'Event history', icon: 'activity', onSelect: () => openEventHistory() },
      { label: board.public ? 'Unpublish board' : 'Publish board', icon: 'link', onSelect: () => toggleBoardPublic(board) },
      { label: 'Permissions…', icon: 'users', onSelect: () => openPermissionsDialog(board) },
      { label: 'Integrations…', icon: 'link', onSelect: () => openIntegrationsDialog(board) },
      { label: 'Board chat', icon: 'message', onSelect: () => openBoardChat(board) },
      { label: 'Daily digest', icon: 'activity', onSelect: () => openDigestDialog(board) },
      { label: 'Board analytics', icon: 'activity', onSelect: () => openAnalyticsDialog(board) },
      { label: 'Smart search', icon: 'search', onSelect: () => openSmartSearchDialog(board) },
      { label: 'Encrypted backup…', icon: 'lock', onSelect: () => openEncryptedBackupDialog(board) },
      { label: 'AI standup', icon: 'sparkle', onSelect: () => openStandupDialog(board) },
      { label: 'Audit chain', icon: 'shield', onSelect: () => openAuditChainDialog(board) },
      { label: 'Auto-plan sprint', icon: 'zap', onSelect: () => openAutoSprintDialog(board) },
      { label: 'Self-heal board', icon: 'refresh', onSelect: () => openSelfHealDialog(board) },
      { label: 'Board as code…', icon: 'align', onSelect: () => openBoardAsCodeDialog(board) },
      { label: 'Risk radar', icon: 'alert', onSelect: () => openRiskRadarDialog(board) },
      { label: 'Ask the board', icon: 'search', onSelect: () => openAskBoardDialog(board) },
      { label: 'Forecast & cycle time', icon: 'bar-chart', onSelect: () => openForecastDialog(board) },
      { label: 'Dependency graph', icon: 'git', onSelect: () => openDependencyDialog(board) },
      { label: 'Sprint burndown & flow', icon: 'bar-chart', onSelect: () => openFlowDialog(board) },
      { label: 'Calendar sync…', icon: 'calendar', onSelect: () => openCalendarSyncDialog(board) },
      { label: 'Publish as template…', icon: 'cloud', onSelect: () => openPublishTemplateDialog(board) },
      { label: 'Cloud templates…', icon: 'grid', onSelect: () => openCloudTemplates() },
      { label: 'Cloud audit log…', icon: 'shield', onSelect: () => openCloudAuditDialog() },
      ...(ui.conflicts.length ? [{ label: `Review ${ui.conflicts.length} conflict${ui.conflicts.length === 1 ? '' : 's'}…`, icon: 'alert', onSelect: () => openConflictsDialog() }] : []),
      { label: 'Time report', icon: 'clock', onSelect: () => openTimeReportDialog(board) },
      { label: 'Focus timer', icon: 'clock', onSelect: () => openFocusTimer() },
      { label: 'Goals…', icon: 'star', onSelect: () => openGoalsDialog(board) },
      { label: 'Recurring templates', icon: 'repeat', onSelect: () => openRecurringDialog(board) },
      { label: 'Sprints…', icon: 'activity', onSelect: () => openSprintsDialog(board) },
      { label: 'Epics', icon: 'check-square', onSelect: () => openEpicsDialog(board) },
      { label: 'Huddle', icon: 'users', onSelect: () => openHuddleDialog(board) },
      { label: 'Standup', icon: 'message', onSelect: () => openStandupDialog(board) },
      { label: 'Polls & decisions', icon: 'activity', onSelect: () => openPollsDialog(board) },
      { label: 'Whiteboard', icon: 'grid', onSelect: () => openWhiteboardDialog(board) },
      { label: 'Incident mode', icon: 'alert', onSelect: () => openIncidentDialog(board) },
      { label: 'Approval chain…', icon: 'check', onSelect: () => openApprovalChainDialog(board) },
      { label: 'Approval inbox', icon: 'check', onSelect: () => openApprovalInbox(board) },
      { label: 'Board copilot', icon: 'activity', onSelect: () => openCopilotDialog(board) },
      { label: 'Text to cards', icon: 'inbox', onSelect: () => openTextToCardsDialog(board) },
      { label: 'Run triage agent', icon: 'alert', onSelect: () => runTriageAgent(board) },
      { label: 'Ask your board', icon: 'help', onSelect: () => openBoardQueryDialog(board) },
      { label: 'Weekly report', icon: 'activity', onSelect: () => openWeeklyReportDialog(board) },
      { label: 'Leaderboard', icon: 'star', onSelect: () => openLeaderboardDialog(board) },
      { label: 'Reports & alerts', icon: 'activity', onSelect: () => openReportsDialog(board) },
      { label: 'Dashboard', icon: 'grid', onSelect: () => openDashboardDialog(board) },
      { label: 'Saved queries', icon: 'search', onSelect: () => openSavedQueriesDialog(board) },
      { label: 'BI export (CSV)', icon: 'download', onSelect: () => exportBiCsv(board) },
      { label: 'Cohort analysis', icon: 'activity', onSelect: () => openCohortDialog(board) },
      { label: 'Velocity', icon: 'activity', onSelect: () => openVelocityDialog(board) },
      { label: 'What-if impact', icon: 'link', onSelect: () => openWhatIfDialog(board) },
      { label: 'SLA report', icon: 'clock', onSelect: () => openSlaDialog(board) },
      { label: 'Backlog refinement', icon: 'align', onSelect: () => openRefineDialog(board) },
      { label: 'Risk report', icon: 'alert', onSelect: () => openRiskReportDialog(board) },
      { label: 'Workload', icon: 'users', onSelect: () => openWorkloadDialog(board) },
      { label: 'Command macros…', icon: 'activity', onSelect: () => openMacrosDialog(board) },
      { label: 'Saved views…', icon: 'grid', onSelect: () => openSavedViewsDialog(board) },
      { label: 'Saved filters…', icon: 'filter', onSelect: () => openSavedFilters(board) },
      { label: 'Export calendar (.ics)', icon: 'calendar', onSelect: () => exportCalendar(board) },
      { label: 'Import calendar (.ics)', icon: 'calendar', onSelect: () => pickCalendarFile(board) },
      { label: 'Card templates…', icon: 'inbox', onSelect: () => openTemplatesDialog(board) },
      { label: 'Checklist templates…', icon: 'check-square', onSelect: () => openChecklistTemplatesDialog(board) },
      { label: 'Custom fields…', icon: 'align', onSelect: () => openFieldsDialog(board) },
      { label: 'AI rule builder…', icon: 'activity', onSelect: () => openNlRuleDialog(board) },
      { label: 'Automation rules…', icon: 'activity', onSelect: () => openRulesDialog(board) },
      { label: 'AI board summary', icon: 'activity', onSelect: () => openAISummary(board) },
      { label: 'Share read-only link', icon: 'link', onSelect: () => openShareDialog(board) },
      { label: 'Export board (JSON)', icon: 'download', onSelect: () => exportBoard(board).catch(() => toast('Could not export this board.')) },
      { label: 'Import board (JSON)', icon: 'folder', onSelect: () => pickBoardFile() },
      { label: 'Trash (30 days)', icon: 'trash', onSelect: () => openTrashDialog() },
      { sep: true },
      {
        label: 'Delete board',
        icon: 'trash',
        danger: true,
        onSelect: async () => {
          const ok = await confirmDialog({
            title: `Delete “${board.title}”?`,
            message: 'The board, its lists, and every card will be removed. You can still undo this.',
            confirmText: 'Delete board',
          });
          if (!ok) return;
          trashItem('board', JSON.parse(JSON.stringify(board)));
          state.boards = state.boards.filter((b) => b.id !== board.id);
          if (ui.boardId === board.id) {
            ui.view = 'home';
            ui.boardId = null;
          }
          save('Board deleted');
          render();
        },
      },
    ]);
  }

  /* ------------------------------ JSON backup ------------------------------ */
  function downloadJSON(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadText(filename, text, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const safeFileName = (s) => String(s || 'board').replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60) || 'board';

  async function boardForExport(board) {
    const copy = JSON.parse(JSON.stringify(board));
    for (const list of copy.lists) {
      for (const card of list.cards) {
        for (const att of card.attachments || []) {
          if (att.data) continue;
          const blob = await idbGet(att.blobKey || att.id);
          if (!blob) continue;
          att.data = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(blob);
          });
          delete att.blobKey;
        }
      }
    }
    return copy;
  }

  async function exportBoard(board) {
    downloadJSON(`${safeFileName(board.title)}.json`, await boardForExport(board));
    toast('Board exported as JSON');
  }

  async function exportAllBoards() {
    const boards = await Promise.all(state.boards.map(boardForExport));
    downloadJSON('flowboard-backup.json', { app: 'flowboard', version: 1, boards });
    toast('All boards exported as JSON');
  }

  async function importBoards(data) {
    const boards = Array.isArray(data) ? data : Array.isArray(data?.boards) ? data.boards : data?.lists ? [data] : [];
    if (!boards.length) throw new Error('No boards in file');
    let added = 0;
    for (const raw of boards) {
      if (!raw || !Array.isArray(raw.lists)) continue;
      const board = JSON.parse(JSON.stringify(raw));
      board.id = uid('b');
      board.workspaceId = ui.workspaceId;
      board.title = String(board.title || 'Imported board');
      board.labels = Array.isArray(board.labels) ? board.labels : [];
      board.members = Array.isArray(board.members) ? board.members : [];
      board.activity = Array.isArray(board.activity) ? board.activity : [];
      board.lists = board.lists
        .filter((l) => l && Array.isArray(l.cards))
        .map((l) => ({ ...l, id: uid('l'), cards: l.cards.map((c) => ({ ...c, id: uid('c') })) }));
      for (const list of board.lists) {
        for (const card of list.cards) {
          for (const att of card.attachments || []) {
            if (!att.data) continue;
            try {
              const key = uid('att');
              await idbPut(key, await (await fetch(att.data)).blob());
              att.id = key;
              att.blobKey = key;
              delete att.data;
            } catch (err) {
              /* keep the inline data URL if storage fails */
            }
          }
        }
      }
      state.boards.push(board);
      added++;
    }
    if (!added) throw new Error('No valid boards in file');
    normalizeState(state);
    save(`${added} board${added === 1 ? '' : 's'} imported`);
    render();
    hydrateBlobs();
    toast(`${added} board${added === 1 ? '' : 's'} imported`);
  }

  function pickBoardFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      try {
        importBoards(JSON.parse(await file.text()));
      } catch (err) {
        console.error(err);
        toast('That file is not a valid Flowboard export.');
      }
    });
    input.click();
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
    ui.filters = { labels: [], members: [], due: '', priority: '', type: '', fields: {}, connected: '' };
    ui.savedViewId = null;
  }

  function refreshFilterUI(keepSavedView = false) {
    const board = activeBoard();
    if (!board) return;
    if (!keepSavedView) ui.savedViewId = null;
    const tabs = $('.saved-view-tabs');
    if (tabs) tabs.outerHTML = savedViewTabs(board);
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
                 (l) => `<label class="check-row"><input type="checkbox" data-filter-label="${l.id}" ${f.labels.includes(l.id) ? 'checked' : ''} /><span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span></label>`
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
       <div class="field"><label>Priority</label>
         <select data-filter-priority>
           <option value="">Any priority</option>
           ${Object.entries(CARD_PRIORITY_META).map(([id, meta]) => `<option value="${id}" ${f.priority === id ? 'selected' : ''}>${meta.label}</option>`).join('')}
         </select>
       </div>
       <div class="field"><label>Type</label>
         <select data-filter-type>
           <option value="">Any type</option>
           ${Object.entries(CARD_TYPE_META).map(([id, meta]) => `<option value="${id}" ${f.type === id ? 'selected' : ''}>${meta.label}</option>`).join('')}
         </select>
       </div>
       <div class="field"><label>Connected to</label>
         <select data-filter-connected>
           <option value="">Any card</option>
           ${state.boards
             .map((sourceBoard) => {
               const cards = sourceBoard.lists.flatMap((list) => list.cards).filter((card) => !card.archived);
               if (!cards.length) return '';
               return `<optgroup label="${esc(sourceBoard.title)}">${cards
                 .map((card) => `<option value="${card.id}" ${f.connected === card.id ? 'selected' : ''}>${esc(card.title)}</option>`)
                 .join('')}</optgroup>`;
             })
             .join('')}
         </select>
       </div>
       ${
         (board.fields || []).length
           ? `<div class="popover-title" style="padding-top:8px">Custom fields</div>
              ${board.fields
                .map((field) => {
                  const value = ui.filters.fields[field.id] || '';
                  const input =
                    field.type === 'select'
                      ? `<select data-filter-field="${field.id}"><option value="">Any</option>${(field.options || []).map((o) => `<option value="${esc(o)}" ${value === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
                      : `<input type="${field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'}" data-filter-field="${field.id}" value="${esc(value)}" placeholder="Any" />`;
                  return `<div class="field"><label>${esc(field.name)}</label>${input}</div>`;
                })
                .join('')}`
           : ''
       }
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
          $('[data-filter-priority]', pop).addEventListener('change', (e) => {
            f.priority = e.target.value;
            refreshFilterUI();
          });
          $('[data-filter-type]', pop).addEventListener('change', (e) => {
            f.type = e.target.value;
            refreshFilterUI();
          });
          $('[data-filter-connected]', pop).addEventListener('change', (e) => {
            f.connected = e.target.value;
            refreshFilterUI();
          });
          $$('[data-filter-field]', pop).forEach((input) => {
            const apply = () => {
              const value = input.value;
              if (value) f.fields[input.dataset.filterField] = value;
              else delete f.fields[input.dataset.filterField];
              refreshFilterUI();
            };
            input.addEventListener('input', apply);
            input.addEventListener('change', apply);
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

  function openTodayFilterPopover(anchor) {
    const labels = todayLabelOptions();
    const members = todayMemberOptions();
    const f = ui.todayFilters;
    openPopover(
      anchor,
      `<div class="popover-title">Filter Today</div>
       <div class="popover-title" style="padding-top:0">Labels</div>
       ${
         labels.length
           ? labels
               .map(
                 (l) => `<label class="check-row"><input type="checkbox" data-today-filter-label="${l.id}" ${f.labels.includes(l.id) ? 'checked' : ''} /><span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span></label>`
               )
               .join('')
           : '<div class="empty-note" style="padding:0 6px 6px">No labels yet.</div>'
       }
       <div class="popover-title" style="padding-top:8px">Members</div>
       ${
         members.length
           ? members
               .map(
                 (m) => `<label class="check-row"><input type="checkbox" data-today-filter-member="${m.id}" ${f.members.includes(m.id) ? 'checked' : ''} />${avatar(m, 24)}<span class="grow">${esc(m.name)}</span></label>`
               )
               .join('')
           : '<div class="empty-note" style="padding:0 6px 6px">No members yet.</div>'
       }
       <div class="popover-title" style="padding-top:8px">Priority</div>
       <div class="field">
         <select data-today-filter-priority>
           <option value="">Any priority</option>
           ${Object.entries(CARD_PRIORITY_META).map(([id, meta]) => `<option value="${id}" ${f.priority === id ? 'selected' : ''}>${meta.label}</option>`).join('')}
         </select>
       </div>
       <div class="popover-actions"><button class="btn ghost sm" data-today-filter-clear>Clear filters</button></div>`,
      {
        onMount(pop) {
          $$('[data-today-filter-label]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.todayFilterLabel;
              f.labels = cb.checked ? [...new Set([...f.labels, id])] : f.labels.filter((x) => x !== id);
              render();
            })
          );
          $$('[data-today-filter-member]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.todayFilterMember;
              f.members = cb.checked ? [...new Set([...f.members, id])] : f.members.filter((x) => x !== id);
              render();
            })
          );
          $('[data-today-filter-priority]', pop).addEventListener('change', (e) => {
            f.priority = e.target.value;
            render();
          });
          $('[data-today-filter-clear]', pop).addEventListener('click', () => {
            resetTodayFilters();
            closePopover();
            render();
          });
        },
      }
    );
  }

  function openTableColumnsPopover(anchor) {
    const board = activeBoard();
    if (!board) return;
    const hidden = ui.tableHidden || [];
    const columns = tableAllColumns(board);
    openPopover(
      anchor,
      `<div class="popover-title">Table columns</div>
       ${columns
         .map(
           (column) => `<label class="check-row"><input type="checkbox" data-table-col="${column.key}" ${column.locked || !hidden.includes(column.key) ? 'checked' : ''} ${column.locked ? 'disabled' : ''} /><span class="grow">${esc(column.label)}</span>${column.locked ? '<small>always</small>' : ''}</label>`
         )
         .join('')}
       <div class="popover-actions"><button class="btn ghost sm" data-table-cols-reset>Show all</button></div>`,
      {
        onMount(pop) {
          $$('[data-table-col]', pop).forEach((checkbox) =>
            checkbox.addEventListener('change', () => {
              const key = checkbox.dataset.tableCol;
              const current = new Set(ui.tableHidden || []);
              if (checkbox.checked) current.delete(key);
              else current.add(key);
              ui.tableHidden = [...current];
              render();
            })
          );
          $('[data-table-cols-reset]', pop).addEventListener('click', () => {
            ui.tableHidden = [];
            render();
          });
        },
      }
    );
  }

  /* ------------------------------ archive ------------------------------ */
  function openArchiveDialog() {
    const board = activeBoard();
    if (!board) return;
    openDialog(
      `<h2>Archived items</h2>
       <p>Restore cards or lists to the board, or delete them permanently.</p>
       <div class="archive-list" data-archive-list></div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        className: 'archive-dialog',
        onMount(dialog) {
          const host = $('[data-archive-list]', dialog);
          const row = (kind, id, iconName, title, sub) => `
            <div class="archive-row">
              ${icon(iconName)}
              <span class="grow"><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>
              <button class="btn ghost sm" data-restore="${kind}" data-id="${id}">Restore</button>
              <button class="btn danger sm" data-purge="${kind}" data-id="${id}" aria-label="Delete ${esc(title)} permanently">${icon('trash')}</button>
            </div>`;
          const paint = () => {
            const archivedLists = board.lists.filter((l) => l.archived).map((l) => row('list', l.id, 'board', l.title, `${l.cards.length} cards`));
            const archivedCards = board.lists.flatMap((l) =>
              l.cards.filter((c) => c.archived).map((c) => row('card', `${l.id}|${c.id}`, 'align', c.title, `was in ${l.title}`))
            );
            host.innerHTML =
              archivedLists.join('') + archivedCards.join('') ||
              '<p class="empty-note">Nothing archived yet. Archived cards and lists show up here.</p>';
          };
          paint();
          host.addEventListener('click', async (e) => {
            const restoreBtn = e.target.closest('[data-restore]');
            const purgeBtn = e.target.closest('[data-purge]');
            if (!restoreBtn && !purgeBtn) return;
            const btn = restoreBtn || purgeBtn;
            const kind = btn.dataset.restore || btn.dataset.purge;
            let card = null;
            let list = null;
            if (kind === 'card') {
              const [listId, cardId] = btn.dataset.id.split('|');
              list = board.lists.find((l) => l.id === listId);
              card = list?.cards.find((c) => c.id === cardId);
            } else {
              list = board.lists.find((l) => l.id === btn.dataset.id);
            }
            if (!list || (kind === 'card' && !card)) return;
            if (purgeBtn) {
              const ok = await confirmDialog({
                title: `Delete ${kind} permanently?`,
                message: `“${kind === 'card' ? card.title : list.title}” will be removed for good.`,
                confirmText: 'Delete permanently',
              });
              if (!ok) return;
              if (kind === 'card') {
                trashItem('card', { boardId: board.id, listId: list.id, card: JSON.parse(JSON.stringify(card)) });
                list.cards = list.cards.filter((c) => c.id !== card.id);
              } else {
                trashItem('list', { boardId: board.id, list: JSON.parse(JSON.stringify(list)) });
                board.lists = board.lists.filter((l) => l.id !== list.id);
              }
              save(`${kind === 'card' ? 'Card' : 'List'} deleted permanently`);
            } else {
              delete list.archived;
              if (card) delete card.archived;
              save(`${kind === 'card' ? 'Card' : 'List'} restored`);
            }
            render();
            paint();
          });
        },
      }
    );
  }

  /* ------------------------------ label manager ------------------------------ */
  function openLabelsDialog() {
    const board = activeBoard();
    if (!board) return;
    openDialog(
      `<h2>Board labels</h2>
       <p>Rename, recolor, add, or remove labels. Changes apply to every card that uses them.</p>
       <div class="label-manager" data-label-list></div>
       <div class="dialog-actions">
         <button class="btn ghost" data-add-label>${icon('plus')} Add label</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          const host = $('[data-label-list]', dialog);
          const paint = () => {
            host.innerHTML =
              board.labels
                .map(
                  (l) => `<div class="label-row" data-label-row="${l.id}">
                    <input type="color" value="${esc(l.color)}" data-label-color="${l.id}" aria-label="Color for ${esc(l.name)}" />
                    <input type="text" value="${esc(l.name)}" data-label-name="${l.id}" maxlength="24" aria-label="Label name" />
                    <button class="btn danger sm" data-label-delete="${l.id}" aria-label="Delete ${esc(l.name)}">${icon('trash')}</button>
                  </div>`
                )
                .join('') || '<p class="empty-note">No labels yet — add one below.</p>';
          };
          paint();
          host.addEventListener('change', (e) => {
            const color = e.target.closest('[data-label-color]');
            if (!color) return;
            const label = board.labels.find((l) => l.id === color.dataset.labelColor);
            if (!label) return;
            label.color = color.value;
            const pill = $(`.label-pill[data-label-id="${label.id}"]`);
            if (pill) pill.style.background = label.color;
            save();
            render();
          });
          host.addEventListener('input', (e) => {
            const name = e.target.closest('[data-label-name]');
            if (!name) return;
            const label = board.labels.find((l) => l.id === name.dataset.labelName);
            if (!label) return;
            label.name = name.value;
            save();
          });
          host.addEventListener('click', async (e) => {
            const del = e.target.closest('[data-label-delete]');
            if (!del) return;
            const label = board.labels.find((l) => l.id === del.dataset.labelDelete);
            if (!label) return;
            const ok = await confirmDialog({
              title: `Delete label “${label.name}”?`,
              message: 'The label will be removed from every card that uses it.',
              confirmText: 'Delete label',
            });
            if (!ok) return;
            board.labels = board.labels.filter((l) => l.id !== label.id);
            board.lists.forEach((l) => l.cards.forEach((c) => (c.labels = c.labels.filter((id) => id !== label.id))));
            save('Label deleted');
            render();
            paint();
          });
          $('[data-add-label]', dialog).addEventListener('click', () => {
            board.labels.push({
              id: uid('lab'),
              name: `Label ${board.labels.length + 1}`,
              color: LABEL_COLORS[board.labels.length % LABEL_COLORS.length],
            });
            save('Label added');
            render();
            paint();
          });
        },
      }
    );
  }

  /* ------------------------------ shortcuts ------------------------------ */
  function openShortcutsDialog() {
    const row = (keys, label) => `<div class="shortcut-row"><span>${label}</span><span>${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</span></div>`;
    openDialog(
      `<h2>Keyboard shortcuts</h2>
       <div class="shortcut-list">
         ${row(['⌘/Ctrl', 'K'], 'Command palette')}
         ${row(['/'], 'Focus search')}
         ${row(['M'], 'Open My work')}
         ${row(['T'], 'Open Today')}
         ${row(['J', 'K'], 'Move through Today rows')}
         ${row(['X'], 'Complete the focused Today card')}
         ${row(['S'], 'Reschedule the focused Today card')}
         ${row(['P'], 'Pin the focused Today card')}
         ${row(['F'], 'Start a focus session')}
         ${row(['Enter'], 'Open the focused card')}
         ${row(['Esc'], 'Close popover, panel, dialog, or card')}
         ${row(['⌘/Ctrl', 'Z'], 'Undo')}
         ${row(['⌘/Ctrl', '⇧', 'Z'], 'Redo')}
         ${row(['?'], 'Show this help')}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Got it</button></div>`
    );
  }

  /* ------------------------------ automation rules ------------------------------ */
  function openRulesDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.rules)) board.rules = [];
    openDialog(
      `<h2>Automation rules</h2>
       <p>When a trigger happens to a card, an action is applied automatically. Scheduled rules run while Flowboard is open.</p>
       <div class="template-list" data-rule-list></div>
       <div class="field"><label for="ruleName">Name</label><input id="ruleName" data-rule-name placeholder="e.g. Archive on completion" maxlength="50" /></div>
       <div class="field"><label for="ruleTrigger">When</label>
         <select id="ruleTrigger" data-rule-trigger>
           <option value="created">A card is created in…</option>
           <option value="moved">A card is moved to…</option>
           <option value="label">A label is added…</option>
           <option value="schedule">On a schedule (every…)</option>
         </select>
       </div>
       <div class="field"><label for="ruleTarget">Target</label><select id="ruleTarget" data-rule-target></select></div>
       <div class="field"><label for="ruleAction">Then</label>
         <select id="ruleAction" data-rule-action>
           <option value="label">Add a label</option>
           <option value="move">Move to list</option>
           <option value="due-done">Mark due date complete</option>
           <option value="archive">Archive the card</option>
           <option value="due-offset">Set due date in N days</option>
           <option value="create-card">Create a card</option>
         </select>
       </div>
       <div class="field" data-rule-action-wrap><label for="ruleActionTarget">Action target</label><select id="ruleActionTarget" data-rule-action-target></select></div>
       <div class="field" data-rule-value-wrap hidden><label for="ruleValue">Days</label><input id="ruleValue" data-rule-value type="number" value="3" min="0" max="365" /></div>
       <div class="field" data-rule-title-wrap hidden><label for="ruleTitle">New card title</label><input id="ruleTitle" data-rule-title placeholder="e.g. Weekly review" maxlength="120" /></div>
       <div class="dialog-actions">
         <button class="btn ghost" data-add-rule>${icon('plus')} Add rule</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        className: 'rules-dialog',
        onMount(dialog) {
          const trigger = $('[data-rule-trigger]', dialog);
          const target = $('[data-rule-target]', dialog);
          const action = $('[data-rule-action]', dialog);
          const actionTarget = $('[data-rule-action-target]', dialog);
          const actionWrap = $('[data-rule-action-wrap]', dialog);
          const valueWrap = $('[data-rule-value-wrap]', dialog);
          const titleWrap = $('[data-rule-title-wrap]', dialog);
          const fill = (el, items) => {
            el.innerHTML = items.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
          };
          const weekdays = Array.from({ length: 7 }, (_, i) => {
            const name = new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }).toLowerCase();
            return [name, name.charAt(0).toUpperCase() + name.slice(1)];
          });
          const syncTrigger = () => {
            if (trigger.value === 'schedule') fill(target, weekdays);
            else fill(target, trigger.value === 'label' ? board.labels.map((l) => [l.id, l.name]) : board.lists.map((l) => [l.id, l.title]));
          };
          const syncAction = () => {
            const needsTarget = ['label', 'move', 'create-card'].includes(action.value);
            actionWrap.hidden = !needsTarget;
            valueWrap.hidden = action.value !== 'due-offset';
            titleWrap.hidden = action.value !== 'create-card';
            if (needsTarget) fill(actionTarget, action.value === 'label' ? board.labels.map((l) => [l.id, l.name]) : board.lists.map((l) => [l.id, l.title]));
          };
          trigger.addEventListener('change', syncTrigger);
          action.addEventListener('change', syncAction);
          syncTrigger();
          syncAction();

          const host = $('[data-rule-list]', dialog);
          const paint = () => {
            const describe = (rule) => {
              const trig = { created: 'Card created in', moved: 'Card moved to', label: 'Label added', schedule: 'Every' }[rule.trigger] || rule.trigger;
              const src = rule.trigger === 'schedule'
                ? (rule.targetId ? rule.targetId.charAt(0).toUpperCase() + rule.targetId.slice(1) : '?')
                : ([...board.lists, ...board.labels].find((x) => x.id === rule.targetId)?.title || [...board.lists, ...board.labels].find((x) => x.id === rule.targetId)?.name || '?');
              const act = { label: 'add label', move: 'move to', 'due-done': 'mark due complete', archive: 'archive', 'due-offset': `set due in ${rule.value} days`, 'create-card': 'create card' }[rule.action] || rule.action;
              const dst = [...board.lists, ...board.labels].find((x) => x.id === rule.actionId);
              const detail = rule.action === 'create-card' ? ` “${rule.value}”` : dst ? ` ${dst.title || dst.name}` : '';
              const last = rule.trigger === 'schedule' && rule.lastRun ? ` · last run ${rule.lastRun}` : '';
              return `${trig} ${src} → ${act}${detail}${last}`;
            };
            host.innerHTML =
              board.rules
                .map(
                  (r) => `<div class="template-row">${icon('activity')}<span class="grow"><strong>${esc(r.name)}</strong><small>${esc(describe(r))}</small></span>
                    <button class="btn danger sm" data-delete-rule="${r.id}" aria-label="Delete ${esc(r.name)}">${icon('trash')}</button></div>`
                )
                .join('') || '<p class="empty-note">No rules yet — create one below.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const del = e.target.closest('[data-delete-rule]');
            if (!del) return;
            board.rules = board.rules.filter((r) => r.id !== del.dataset.deleteRule);
            save('Automation rule deleted');
            render();
            paint();
          });
          $('[data-add-rule]', dialog).addEventListener('click', () => {
            const name = $('[data-rule-name]', dialog).value.trim();
            if (!name) return $('[data-rule-name]', dialog).focus();
            if (trigger.value === 'schedule' && action.value !== 'create-card') {
              return toast('Scheduled rules can only create cards.');
            }
            const creating = action.value === 'create-card';
            const rule = {
              id: uid('rule'),
              name,
              trigger: trigger.value,
              targetId: target.value,
              action: action.value,
              actionId: actionWrap.hidden ? '' : actionTarget.value,
              value: creating
                ? $('[data-rule-title]', dialog).value.trim() || 'Scheduled card'
                : Number($('[data-rule-value]', dialog).value || 0),
            };
            board.rules.push(rule);
            save('Automation rule added');
            render();
            $('[data-rule-name]', dialog).value = '';
            if (creating) $('[data-rule-title]', dialog).value = '';
            paint();
          });
        },
      }
    );
  }

  /* ------------------------------ custom fields ------------------------------ */
  function openFieldsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.fields)) board.fields = [];
    openDialog(
      `<h2>Custom fields</h2>
       <p>Add structured details to every card on this board.</p>
       <div class="template-list" data-field-list></div>
       <div class="field"><label for="fieldName">Name</label><input id="fieldName" data-field-name placeholder="e.g. Story points" maxlength="30" /></div>
       <div class="field"><label for="fieldType">Type</label>
         <select id="fieldType" data-field-type>
           <option value="text">Text</option>
           <option value="number">Number</option>
           <option value="date">Date</option>
           <option value="select">Dropdown</option>
           <option value="multi">Multi-select</option>
           <option value="checkbox">Checkbox</option>
           <option value="url">URL</option>
           <option value="formula">Formula</option>
           <option value="rollup">Rollup</option>
         </select>
       </div>
       <div class="field" data-options-wrap hidden><label for="fieldOptions" data-options-label>Options (one per line)</label><textarea id="fieldOptions" data-field-options rows="2" placeholder="Low&#10;Medium&#10;High"></textarea></div>
       <div class="rollup-config" data-rollup-wrap hidden>
         <div class="field"><label>Include</label><select data-rollup-include><option value="links">Linked cards</option><option value="subcards">Subcards</option></select></div>
         <div class="field"><label>Value</label><select data-rollup-source><option value="count">Card count</option><option value="checklist">Checklist %</option><option value="points">Story points</option><option value="logged">Logged time</option><option value="due">Next due date</option></select></div>
         <div class="field"><label>Relation</label><select data-rollup-relation><option value="">Any link</option><option value="relates">Relates</option><option value="blocks">Blocks</option><option value="blocked-by">Blocked by</option><option value="duplicates">Duplicates</option></select></div>
       </div>
       <div class="dialog-actions">
         <button class="btn ghost" data-add-field>${icon('plus')} Add field</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          const host = $('[data-field-list]', dialog);
          const typeEl = $('[data-field-type]', dialog);
          const optionsWrap = $('[data-options-wrap]', dialog);
          const rollupWrap = $('[data-rollup-wrap]', dialog);
          const toggleOptions = () => {
            optionsWrap.hidden = !['select', 'multi', 'formula'].includes(typeEl.value);
            rollupWrap.hidden = typeEl.value !== 'rollup';
            const label = $('[data-options-label]', dialog);
            if (label) label.textContent = typeEl.value === 'formula' ? 'Formula (e.g. {points} * 2 + {days})' : 'Options (one per line)';
          };
          typeEl.addEventListener('change', toggleOptions);
          toggleOptions();
          const paint = () => {
            host.innerHTML =
              board.fields
                .map(
                  (f) => `<div class="template-row">
                    ${icon('align')}<span class="grow"><strong>${esc(f.name)}</strong><small>${esc(f.type)}${['select', 'multi'].includes(f.type) ? ` · ${(f.options || []).join(', ')}` : f.type === 'rollup' ? ` · ${esc(f.rollup?.source || 'count')} from ${esc(f.rollup?.include || 'links')}` : ''}</small></span>
                    <button class="btn sm ${f.showOnCard ? 'primary' : 'ghost'}" data-toggle-field-card="${f.id}" aria-pressed="${f.showOnCard ? 'true' : 'false'}" title="Show this field on card fronts">${icon('board')} ${f.showOnCard ? 'On card' : 'Hidden'}</button>
                    <button class="btn danger sm" data-delete-field="${f.id}" aria-label="Delete ${esc(f.name)}">${icon('trash')}</button>
                  </div>`
                )
                .join('') || '<p class="empty-note">No custom fields yet.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const toggle = e.target.closest('[data-toggle-field-card]');
            const del = e.target.closest('[data-delete-field]');
            if (toggle) {
              const field = (board.fields || []).find((f) => f.id === toggle.dataset.toggleFieldCard);
              if (!field) return;
              field.showOnCard = !field.showOnCard;
              save(field.showOnCard ? 'Field shown on cards' : 'Field hidden from cards');
              render();
              paint();
              return;
            }
            if (!del) return;
            board.fields = board.fields.filter((f) => f.id !== del.dataset.deleteField);
            board.lists.forEach((l) => l.cards.forEach((c) => {
              if (c.fieldValues) delete c.fieldValues[del.dataset.deleteField];
            }));
            if (ui.filters.fields) delete ui.filters.fields[del.dataset.deleteField];
            save('Custom field deleted');
            render();
            paint();
          });
          $('[data-add-field]', dialog).addEventListener('click', () => {
            const name = $('[data-field-name]', dialog).value.trim();
            if (!name) return $('[data-field-name]', dialog).focus();
            const type = typeEl.value;
            board.fields.push({
              id: uid('fld'),
              name,
              type,
              options: ['select', 'multi'].includes(type) ? $('[data-field-options]', dialog).value.split('\n').map((s) => s.trim()).filter(Boolean) : [],
              rollup: type === 'rollup'
                ? {
                    include: $('[data-rollup-include]', dialog).value,
                    source: $('[data-rollup-source]', dialog).value,
                    relation: $('[data-rollup-relation]', dialog).value,
                  }
                : undefined,
            });
            save('Custom field added');
            render();
            $('[data-field-name]', dialog).value = '';
            paint();
          });
        },
      }
    );
  }

  /* ------------------------------ AI-style helpers ------------------------------ */
  // Deterministic, offline suggestions — no API key or network call required.
  function aiSuggestion(title) {
    const t = String(title || '').toLowerCase();
    let steps;
    if (/bug|fix|crash|jitter|error|safari/.test(t)) steps = ['Reproduce the issue', 'Find the root cause', 'Implement a fix', 'Test in affected browsers', 'Ship and verify'];
    else if (/research|interview|compare|survey/.test(t)) steps = ['Collect sources', 'Run sessions', 'Synthesize notes', 'Share findings'];
    else if (/design|ui|page|hero|layout|wireframe/.test(t)) steps = ['Gather references', 'Sketch the layout', 'Review with the team', 'Export final assets'];
    else if (/write|copy|email|announce|changelog|blog/.test(t)) steps = ['Draft the first version', 'Review for clarity', 'Get approval', 'Publish'];
    else if (/launch|release|ship|deploy/.test(t)) steps = ['Confirm dependencies', 'Prepare release notes', 'Announce the launch', 'Monitor for issues'];
    else steps = ['Draft the work', 'Review with a teammate', 'Mark complete'];
    const desc = `Goal: ${title}\n\nContext: add the background and links someone needs to start.\n\nDone when:\n- ${steps[steps.length - 2]}\n- ${steps[steps.length - 1]}`;
    return { steps, desc };
  }

  function openAISuggestPopover(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const suggestion = aiSuggestion(ctx.card.title);
    openPopover(
      anchor,
      `<div class="popover-title">Suggestions for this card</div>
       <p class="empty-note" style="padding:0 12px 8px">Generated locally from the card title.</p>
       <div class="menu">
         <button class="menu-item" data-ai-desc>${icon('align')}<span>Use suggested description</span></button>
         <button class="menu-item" data-ai-check>${icon('check-square')}<span>Add ${suggestion.steps.length} checklist items</span></button>
         <button class="menu-item" data-ai-ask>${icon('settings')}<span>Ask configured AI</span></button>
       </div>
       <div class="popover-title" style="padding:8px 12px 2px">Preview</div>
       <pre class="ai-preview">${esc(suggestion.desc)}\n\n${suggestion.steps.map((s) => `• ${s}`).join('\n')}</pre>`,
      {
        className: 'ai-pop',
        onMount(pop) {
          $('[data-ai-desc]', pop).addEventListener('click', () => {
            const c = modalContext();
            if (!c) return;
            c.card.desc = suggestion.desc;
            logCard(c.card, 'AI suggestion filled the description', 'activity');
            closePopover();
            save();
            render();
            renderModal();
            toast('Description updated');
          });
          $('[data-ai-ask]', pop).addEventListener('click', async () => {
            const c = modalContext();
            if (!c) return;
            toast('Asking AI…');
            const result = await aiComplete(`Card: ${c.card.title}\nCurrent description: ${c.card.desc || '(none)'}\nWrite a concise description followed by a checklist (one item per line, prefixed with -).`);
            if (!result) {
              toast('No AI endpoint configured — using offline suggestions.');
              return;
            }
            c.card.desc = result;
            logCard(c.card, 'AI rewrote the description', 'activity');
            closePopover();
            save('AI description applied');
            render();
            renderModal();
          });
          $('[data-ai-check]', pop).addEventListener('click', () => {
            const c = modalContext();
            if (!c) return;
            suggestion.steps.forEach((text) => c.card.checklist.push({ id: uid('chk'), text, done: false }));
            logCard(c.card, 'AI suggestion added checklist items', 'check-square');
            closePopover();
            save();
            render();
            renderModal();
            toast('Checklist updated');
          });
        },
      }
    );
  }

  function openAISummary(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const overdue = cards.filter((c) => c.due && dueState(c) === 'overdue');
    const soon = cards.filter((c) => c.due && ['today', 'soon'].includes(dueState(c)));
    const byLabel = board.labels
      .map((l) => [l.name, cards.filter((c) => c.labels.includes(l.id)).length])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const summary = `${board.title} has ${visibleLists(board).length} lists and ${cards.length} active cards. ` +
      `${overdue.length} are overdue and ${soon.length} are due in the next two days. ` +
      `Busiest labels: ${byLabel.map(([n, c]) => `${n} (${c})`).join(', ') || 'none'}. ` +
      `Recent activity: ${board.activity.slice(0, 3).map((a) => a.text).join('; ') || 'none yet'}.`;
    openDialog(
      `<h2>Board summary</h2>
       <p class="empty-note">Generated locally from your board data — no external service.</p>
       <textarea data-summary rows="6" readonly>${esc(summary)}</textarea>
       <div class="dialog-actions"><button class="btn ghost" data-copy-summary>Copy</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $('[data-copy-summary]', dialog).addEventListener('click', async () => {
            const text = $('[data-summary]', dialog).value;
            try {
              await navigator.clipboard.writeText(text);
              toast('Summary copied');
            } catch (err) {
              toast('Select the text to copy it.');
            }
          });
        },
      }
    );
  }

  /* ------------------------------ natural language commands ------------------------------ */
  function runNaturalCommand(text) {
    const board = activeBoard();
    if (!board) return toast('Open a board first.');
    const q = String(text || '').toLowerCase();
    let targetList = board.lists.find((l) => q.includes(l.title.toLowerCase()));
    const cards = queryBoard(board, targetList ? text.replace(new RegExp(targetList.title, 'i'), '') : text);
    const label = board.labels.find((l) => q.includes(l.name.toLowerCase()));
    const member = board.members.find((m) => q.includes(m.name.toLowerCase()));
    if (/move/.test(q) && targetList && cards.length) {
      cards.forEach((c) => {
        const from = board.lists.find((l) => l.cards.includes(c));
        if (from === targetList) return;
        from.cards = from.cards.filter((x) => x.id !== c.id);
        targetList.cards.push(c);
        logCard(c, `Natural command moved this card to ${targetList.title}`, 'move');
      });
      save(`Moved ${cards.length} cards to ${targetList.title}`);
      render();
      return toast(`Moved ${cards.length} cards to ${targetList.title}`);
    }
    if (/label/.test(q) && label && cards.length) {
      cards.forEach((c) => {
        if (!c.labels.includes(label.id)) c.labels.push(label.id);
        logCard(c, `Natural command added label “${label.name}”`, 'tag');
      });
      save(`Labeled ${cards.length} cards`);
      render();
      return toast(`Labeled ${cards.length} cards`);
    }
    if (/(assign|assignee)/.test(q) && member && cards.length) {
      cards.forEach((c) => {
        c.assignee = member.id;
        if (!c.members.includes(member.id)) c.members.push(member.id);
        logCard(c, `Natural command assigned ${member.name}`, 'user');
      });
      save(`Assigned ${cards.length} cards to ${member.name}`);
      render();
      return toast(`Assigned ${cards.length} cards to ${member.name}`);
    }
    if (/archive/.test(q) && cards.length) {
      cards.forEach((c) => { c.archived = true; logCard(c, 'Natural command archived this card', 'archive'); });
      save(`Archived ${cards.length} cards`);
      render();
      return toast(`Archived ${cards.length} cards`);
    }
    toast(`I found ${cards.length} matching card(s), but could not parse an action.`);
  }

  /* ------------------------------ AI assistant actions ------------------------------ */
  function openNlRuleDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    openDialog(
      `<h2>AI rule builder</h2>
       <p>Describe a rule in plain English, or ask the configured AI to translate it.</p>
       <div class="field"><textarea data-nl-rule rows="3" placeholder="Every Monday create a card titled Weekly review"></textarea></div>
       <p class="empty-note" data-nl-preview>No rule parsed yet.</p>
       <div class="dialog-actions"><button class="btn ghost" data-nl-ask>Ask AI</button><button class="btn primary" data-nl-save>Save rule</button></div>`,
      {
        onMount(dialog) {
          const input = $('[data-nl-rule]', dialog);
          const preview = $('[data-nl-preview]', dialog);
          let rule = null;
          const parse = (text) => {
            const q = text.toLowerCase();
            const weekday = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].find((d) => q.includes(d));
            const list = board.lists.find((l) => q.includes(l.title.toLowerCase()));
            const label = board.labels.find((l) => q.includes(l.name.toLowerCase()));
            if (weekday && /create|add/.test(q)) {
              const title = text.match(/titled?\s+(.+)/i)?.[1]?.trim() || 'Scheduled card';
              return { id: uid('rule'), name: text.slice(0, 50), trigger: 'schedule', targetId: weekday, action: 'create-card', actionId: board.lists[0]?.id || '', value: title, lastRun: '' };
            }
            if (list && label && /label/.test(q)) {
              return { id: uid('rule'), name: text.slice(0, 50), trigger: /moved/.test(q) ? 'moved' : 'created', targetId: list.id, action: 'add-label', actionId: label.id, value: 0 };
            }
            if (list && /due|complete|done/.test(q)) {
              return { id: uid('rule'), name: text.slice(0, 50), trigger: 'moved', targetId: list.id, action: 'due-done', actionId: '', value: 0 };
            }
            return null;
          };
          const update = () => {
            rule = parse(input.value);
            preview.textContent = rule ? `${rule.trigger} → ${rule.action} (${rule.value || rule.actionId || rule.targetId})` : 'No rule parsed yet. Try: “Every Monday create a card titled Weekly review”.';
          };
          input.addEventListener('input', update);
          $('[data-nl-ask]', dialog).addEventListener('click', async () => {
            toast('Asking AI…');
            const result = await aiComplete(`Turn this natural language rule into JSON with fields trigger (created|moved|label|schedule), targetId, action (add-label|move|due-done|archive|create-card), actionId, value. Available lists: ${board.lists.map((l) => `${l.id}=${l.title}`).join(', ')}. Labels: ${board.labels.map((l) => `${l.id}=${l.name}`).join(', ')}. Rule: ${input.value}`);
            if (!result) return toast('No AI endpoint configured.');
            try {
              const parsed = JSON.parse(result.replace(/```json|```/g, '').trim());
              rule = { id: uid('rule'), name: input.value.slice(0, 50), ...parsed };
              preview.textContent = `AI parsed: ${rule.trigger} → ${rule.action}`;
            } catch (err) { toast('AI did not return valid JSON.'); }
          });
          $('[data-nl-save]', dialog).addEventListener('click', () => {
            update();
            if (!rule) return toast('Could not parse that rule.');
            board.rules ||= [];
            board.rules.push(rule);
            save('AI rule created');
            $('[data-close]', dialog)?.click();
            toast('Rule saved');
          });
        },
      }
    );
  }

  function openTextToCardsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const list = visibleLists(board)[0];
    if (!list) return toast('Add a list first.');
    openDialog(
      `<h2>Text to cards</h2>
       <p>Paste meeting notes or an email thread. Lines become cards; <code>@Name</code> assigns, “due Friday” sets a date.</p>
       <div class="field"><textarea data-text-cards rows="10" placeholder="Follow up with @Ava due Friday&#10;Draft pricing page"></textarea></div>
       <div class="dialog-actions"><button class="btn ghost" data-ai-cards>${icon('activity')} Ask AI</button><button class="btn primary" data-make-cards>Create cards</button></div>`,
      {
        onMount(dialog) {
          const input = $('[data-text-cards]', dialog);
          $('[data-ai-cards]', dialog).addEventListener('click', async () => {
            toast('Asking AI…');
            const result = await aiComplete(`Convert these notes into a list of concise action items, one per line. Include @mentions and due dates where present:\n${input.value}`);
            if (result) input.value = result;
            else toast('No AI endpoint configured.');
          });
          $('[data-make-cards]', dialog).addEventListener('click', () => {
            const lines = input.value.split('\n').map((l) => l.trim()).filter(Boolean);
            let added = 0;
            lines.forEach((line) => {
              const member = board.members.find((m) => line.toLowerCase().includes(`@${m.name.toLowerCase()}`));
              const days = ['today', 'tomorrow', 'friday', 'monday'].find((d) => line.toLowerCase().includes(`due ${d}`));
              const now = Date.now();
              const due = days === 'today' ? now : days ? now + (days === 'tomorrow' ? 1 : days === 'friday' ? 5 : 7) * DAY : null;
              list.cards.push({
                id: uid('c'), title: line.replace(/@\w+/, '').replace(/due \w+/i, '').trim() || line,
                desc: '', labels: [], due, dueDone: false, members: member ? [member.id] : [], checklist: [],
                comments: [], attachments: [], activity: [], fieldValues: {}, time: { estimate: 0, entries: [] },
                links: [], votes: [], reactions: {}, approvals: [], parentId: null, sprintId: null,
                snoozedUntil: null, crdt: null, cover: null, createdAt: now, updatedAt: now,
              });
              added++;
            });
            save(`${added} card${added === 1 ? '' : 's'} created`);
            render();
            $('[data-close]', dialog)?.click();
            toast(`${added} cards created`);
          });
        },
      }
    );
  }

  function runTriageAgent(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const urgent = board.labels.find((l) => /urgent|critical/i.test(l.name)) || board.labels[0];
    let touched = 0;
    board.lists.flatMap((l) => l.cards).filter((c) => !c.archived).forEach((card) => {
      const risk = cardRisk(board, card);
      if (risk.score >= 50) {
        if (urgent && !card.labels.includes(urgent.id)) card.labels.push(urgent.id);
        if (!card.assignee && board.members.length) card.assignee = board.members[0].id;
        card.comments.push({ id: uid('cm'), author: 'Triage agent', text: `Flagged as at risk: ${risk.reasons.join(', ')}.`, ts: Date.now(), mentions: [], parentId: null, resolved: false, reactions: {} });
        logCard(card, 'Triage agent flagged this card', 'alert');
        touched++;
      }
    });
    save(`Triage agent updated ${touched} cards`);
    render();
    toast(`Triage agent updated ${touched} cards`);
  }

  function openCopilotDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    openDialog(
      `<h2>Board copilot</h2>
       <p>Ask about this board — counts, overdue work, blockers, or workload.</p>
       <div class="field"><input data-copilot-input placeholder="e.g. What is at risk?" /></div>
       <pre class="ai-preview" data-copilot-answer>Ask a question to get started.</pre>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const input = $('[data-copilot-input]', dialog);
          const answer = $('[data-copilot-answer]', dialog);
          const reply = async () => {
            const q = input.value.trim();
            if (!q) return;
            const cards = queryBoard(board, q);
            const local = `I found ${cards.length} matching card${cards.length === 1 ? '' : 's'} on ${board.title}. ${cards.slice(0, 5).map((c) => `• ${c.title}`).join('\n')}`;
            const ai = await aiComplete(`Question: ${q}\nBoard data: ${JSON.stringify({ title: board.title, cards: board.lists.flatMap((l) => l.cards).map((c) => ({ title: c.title, due: c.due, labels: c.labels })) }).slice(0, 6000)}\nAnswer concisely.`);
            answer.textContent = ai || local;
          };
          input.addEventListener('keydown', (e) => e.key === 'Enter' && reply());
          input.focus();
        },
      }
    );
  }

  /* ------------------------------ recurring templates ------------------------------ */
  function openRecurringDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const recurring = board.lists.flatMap((l) => l.cards).filter((c) => c.recurring);
    openDialog(
      `<h2>Recurring templates</h2>
       <p>Cards that regenerate themselves when completed.</p>
       <div class="template-list">${recurring.length ? recurring.map((c) => `<div class="template-row">${icon('repeat')}<span class="grow"><strong>${esc(c.title)}</strong><small>Every ${esc(c.dueRecurrence || 'weekly')} ${c.due ? `· next ${esc(fmtDue(c.due))}` : ''}</small></span><button class="btn sm" data-open-recurring="${c.id}">Open</button></div>`).join('') : '<p class="empty-note">No recurring cards. Use “Make recurring” on a card.</p>'}</div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $$('[data-open-recurring]', dialog).forEach((b) => b.addEventListener('click', () => {
            $('[data-close]', dialog)?.click();
            openCard(b.dataset.openRecurring);
          }));
        },
      }
    );
  }

  /* ------------------------------ command macros ------------------------------ */
  function runMacro(macro, card, board) {
    if (!card || !board) return;
    (macro.steps || []).forEach((step) => {
      if (step.type === 'add-label') {
        const label = board.labels.find((l) => l.id === step.value);
        if (label && !card.labels.includes(label.id)) {
          card.labels.push(label.id);
          logCard(card, `Macro added label “${label.name}”`, 'tag');
        }
      } else if (step.type === 'remove-label') {
        card.labels = card.labels.filter((id) => id !== step.value);
        logCard(card, 'Macro removed a label', 'tag');
      } else if (step.type === 'move-list') {
        const target = board.lists.find((l) => l.id === step.value);
        const source = board.lists.find((l) => l.cards.some((c) => c.id === card.id));
        if (target && source && source.id !== target.id) {
          source.cards = source.cards.filter((c) => c.id !== card.id);
          target.cards.push(card);
          logCard(card, `Macro moved this card to ${target.title}`, 'move');
        }
      } else if (step.type === 'set-due') {
        card.due = Date.now() + Number(step.value || 0) * DAY;
        logCard(card, `Macro set the due date ${step.value} days out`, 'calendar');
      } else if (step.type === 'archive') {
        card.archived = true;
        logCard(card, 'Macro archived this card', 'archive');
      }
    });
    card.updatedAt = Date.now();
    save(`Macro “${macro.name}” applied`);
    render();
    renderModal();
  }

  function openMacrosDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.macros)) board.macros = [];
    const steps = [];
    const labelOptions = board.labels.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
    const listOptions = board.lists.map((l) => `<option value="${l.id}">${esc(l.title)}</option>`).join('');
    openDialog(
      `<h2>Command macros</h2>
       <p>Build a reusable sequence of card actions, then run it from the command palette.</p>
       <div class="template-list" data-macro-list></div>
       <div class="field"><label for="macroName">Name</label><input id="macroName" data-macro-name placeholder="e.g. Triage and schedule" maxlength="40" /></div>
       <div class="field"><label for="macroStep">Step</label>
         <select id="macroStep" data-macro-step>
           <option value="add-label">Add label</option>
           <option value="remove-label">Remove label</option>
           <option value="move-list">Move to list</option>
           <option value="set-due">Set due in N days</option>
           <option value="archive">Archive card</option>
         </select>
       </div>
       <div class="field" data-macro-value-wrap><label for="macroValue">Value</label>
         <select data-macro-value-kind="label">${labelOptions}</select>
         <select data-macro-value-kind="list" hidden>${listOptions}</select>
         <input type="number" data-macro-value-kind="days" value="3" min="0" hidden />
       </div>
       <div class="dialog-actions">
         <button class="btn ghost sm" data-add-step>${icon('plus')} Add step</button>
         <button class="btn ghost" data-save-macro>Save macro</button>
         <button class="btn primary" data-close>Done</button>
       </div>
       <p class="empty-note">Steps: <span data-step-list>None yet</span></p>`,
      {
        className: 'macro-dialog',
        onMount(dialog) {
          const type = $('[data-macro-step]', dialog);
          const wrap = $('[data-macro-value-wrap]', dialog);
          const sync = () => {
            const t = type.value;
            $$('[data-macro-value-kind]', dialog).forEach((el) => (el.hidden = el.dataset.macroValueKind !== (t.includes('label') ? 'label' : t === 'move-list' ? 'list' : t === 'set-due' ? 'days' : 'none')));
            wrap.hidden = t === 'archive';
          };
          type.addEventListener('change', sync);
          sync();
          const paintSteps = () => ($('[data-step-list]', dialog).textContent = steps.length ? steps.map((s) => `${s.type}:${s.value || ''}`).join(' → ') : 'None yet');
          const host = $('[data-macro-list]', dialog);
          const paint = () => {
            host.innerHTML =
              board.macros
                .map(
                  (m) => `<div class="template-row">${icon('activity')}<span class="grow"><strong>${esc(m.name)}</strong><small>${m.steps.length} step${m.steps.length === 1 ? '' : 's'}</small></span>
                    <button class="btn danger sm" data-delete-macro="${m.id}" aria-label="Delete ${esc(m.name)}">${icon('trash')}</button></div>`
                )
                .join('') || '<p class="empty-note">No macros yet.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const del = e.target.closest('[data-delete-macro]');
            if (!del) return;
            board.macros = board.macros.filter((m) => m.id !== del.dataset.deleteMacro);
            save('Macro deleted');
            paint();
          });
          $('[data-add-step]', dialog).addEventListener('click', () => {
            const t = type.value;
            const kind = t.includes('label') ? 'label' : t === 'move-list' ? 'list' : t === 'set-due' ? 'days' : 'none';
            const valueEl = $(`[data-macro-value-kind="${kind}"]`, dialog);
            steps.push({ type: t, value: valueEl?.value || '' });
            paintSteps();
          });
          $('[data-save-macro]', dialog).addEventListener('click', () => {
            const name = $('[data-macro-name]', dialog).value.trim();
            if (!name) return $('[data-macro-name]', dialog).focus();
            if (!steps.length) return toast('Add at least one step.');
            board.macros.push({ id: uid('macro'), name, steps: JSON.parse(JSON.stringify(steps)) });
            steps.length = 0;
            $('[data-macro-name]', dialog).value = '';
            save('Macro saved');
            paint();
            paintSteps();
          });
        },
      }
    );
  }

  /* ------------------------------ saved views ------------------------------ */
  function uniqueViewName(board, base) {
    const names = new Set((board.savedViews || []).map((v) => v.name));
    if (!names.has(base)) return base;
    let n = 2;
    while (names.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  }

  function openCopyViewPopover(anchor, view, sourceBoard) {
    const targets = state.boards.filter((b) => b.id !== sourceBoard.id);
    openPopover(
      anchor,
      `<div class="popover-title">Copy “${esc(view.name)}” to</div>
       <div class="menu">${
         targets.length
           ? targets
               .map(
                 (b) => `<button class="menu-item" data-copy-view-board="${b.id}">${icon('board')}<span>${esc(b.title)}</span><small class="muted-count">${(b.savedViews || []).length}</small></button>`
               )
               .join('')
           : '<div class="empty-note" style="padding:8px 12px">No other boards yet.</div>'
       }</div>`,
      {
        className: 'copy-view-pop',
        onMount(pop) {
          $$('[data-copy-view-board]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              const target = state.boards.find((b) => b.id === btn.dataset.copyViewBoard);
              if (!target) return;
              if (!Array.isArray(target.savedViews)) target.savedViews = [];
              const copy = JSON.parse(JSON.stringify(view));
              copy.id = uid('view');
              copy.name = uniqueViewName(target, view.name);
              target.savedViews.push(copy);
              save(`View copied to ${target.title}`);
              closePopover();
            })
          );
        },
      }
    );
  }

  function openSavedViewsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.savedViews)) board.savedViews = [];
    const snapshot = () => ({
      filters: JSON.parse(JSON.stringify(ui.filters)),
      viewMode: ui.viewMode,
      swimlane: ui.swimlane ? { ...ui.swimlane } : null,
      tableSort: { ...(ui.tableSort || { key: 'manual', dir: 'asc' }) },
      tableGroup: ui.tableGroup || '',
      tableHidden: [...(ui.tableHidden || [])],
    });
    const applyView = (v) => {
      ui.filters = { labels: [], members: [], due: '', priority: '', type: '', fields: {}, connected: '', ...JSON.parse(JSON.stringify(v.filters)) };
      ui.savedViewId = v.id;
      ui.viewMode = v.viewMode || 'board';
      ui.swimlane = v.swimlane || null;
      ui.tableSort = v.tableSort ? { key: v.tableSort.key || 'manual', dir: v.tableSort.dir === 'desc' ? 'desc' : 'asc' } : { key: 'manual', dir: 'asc' };
      ui.tableGroup = v.tableGroup || '';
      ui.tableHidden = Array.isArray(v.tableHidden) ? [...v.tableHidden] : [];
      refreshFilterUI(true);
      render();
      toast(`View “${v.name}” applied`);
    };
    openDialog(
      `<h2>Saved views</h2>
       <p>Store filters, view mode, sort/group/columns, and swimlanes — or share it as a link.</p>
       <div class="template-list" data-view-list></div>
       <div class="field"><label for="viewName">Name for current view</label><input id="viewName" data-view-name placeholder="e.g. My urgent board" maxlength="40" /></div>
       <div class="dialog-actions">
         <button class="btn ghost sm" data-copy-view>${icon('link')} Copy link</button>
         <button class="btn ghost" data-save-view>${icon('plus')} Save current view</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          const host = $('[data-view-list]', dialog);
          const paint = () => {
            host.innerHTML =
              board.savedViews
                .map(
                  (v) => `<div class="template-row">${icon('grid')}<span class="grow"><strong>${esc(v.name)}</strong><small>${esc(v.viewMode)}${v.tableSort && v.tableSort.key !== 'manual' ? ` · sorted by ${esc(v.tableSort.key)}` : ''}${v.tableGroup ? ' · grouped' : ''}${v.swimlane ? ` · ${v.swimlane.type}` : ''}</small></span>
                    <button class="btn sm" data-apply-view="${v.id}">Apply</button>
                    <button class="icon-btn small" data-copy-view-to="${v.id}" title="Copy to another board" aria-label="Copy ${esc(v.name)} to another board">${icon('copy')}</button>
                    <button class="btn danger sm" data-delete-view="${v.id}" aria-label="Delete ${esc(v.name)}">${icon('trash')}</button></div>`
                )
                .join('') || '<p class="empty-note">No saved views yet.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const apply = e.target.closest('[data-apply-view]');
            const del = e.target.closest('[data-delete-view]');
            const copy = e.target.closest('[data-copy-view-to]');
            if (apply) {
              const v = board.savedViews.find((x) => x.id === apply.dataset.applyView);
              if (v) applyView(v);
            } else if (copy) {
              const v = board.savedViews.find((x) => x.id === copy.dataset.copyViewTo);
              if (v) openCopyViewPopover(copy, v, board);
            } else if (del) {
              board.savedViews = board.savedViews.filter((x) => x.id !== del.dataset.deleteView);
              if (ui.savedViewId === del.dataset.deleteView) ui.savedViewId = null;
              save('Saved view deleted');
              paint();
              render();
            }
          });
          $('[data-save-view]', dialog).addEventListener('click', () => {
            const name = $('[data-view-name]', dialog).value.trim();
            if (!name) return $('[data-view-name]', dialog).focus();
            board.savedViews.push({ id: uid('view'), name, ...snapshot() });
            ui.savedViewId = board.savedViews[board.savedViews.length - 1].id;
            save('Saved view created');
            $('[data-view-name]', dialog).value = '';
            paint();
            render();
          });
          $('[data-copy-view]', dialog).addEventListener('click', async () => {
            const payload = encodeURIComponent(JSON.stringify({ board: board.id, ...snapshot() }));
            const link = `${location.origin}${location.pathname}#view=${payload}`;
            try {
              await navigator.clipboard.writeText(link);
              toast('View link copied');
            } catch (err) {
              toast('Clipboard unavailable — use the address bar to copy a view link.');
            }
          });
        },
      }
    );
  }

  /* ------------------------------ audit log ------------------------------ */
  async function openAuditDialog() {
    if (!ui.server.connected || ui.server.user?.role !== 'owner') return toast('Owner access to a server is required.');
    try {
      const res = await fetch(`${ui.server.url}/api/audit?token=${encodeURIComponent(ui.server.token)}`);
      if (!res.ok) throw new Error('denied');
      const data = await res.json();
      openDialog(
        `<h2>Server audit log</h2>
         <p>Last ${data.entries.length} administrative and sync events.</p>
         <div class="template-list">${data.entries.length ? data.entries.slice().reverse().map((e) => `<div class="template-row">${icon('activity')}<span class="grow"><strong>${esc(e.action)}</strong><small>${esc(e.user)} · ${esc(e.detail || '')} · ${timeAgo(e.ts)}</small></span></div>`).join('') : '<p class="empty-note">No events yet.</p>'}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
      );
    } catch (err) {
      toast('Could not load the audit log.');
    }
  }

  /* ------------------------------ trash ------------------------------ */
  function openTrashDialog() {
    purgeExpiredTrash();
    const titleOf = (item) => item.type === 'card' ? item.data.card.title : item.type === 'list' ? item.data.list.title : item.data.title;
    openDialog(
      `<h2>Trash</h2>
       <p>Deleted items stay here for 30 days, then are removed automatically.</p>
       <div class="template-list" data-trash-list>
         ${state.trash.length ? state.trash.map((t) => `<div class="template-row">${icon('trash')}<span class="grow"><strong>${esc(titleOf(t))}</strong><small>${esc(t.type)} · deleted ${timeAgo(t.deletedAt)}</small></span>
           <button class="btn sm" data-restore-trash="${t.id}">Restore</button>
           <button class="btn danger sm" data-purge-trash="${t.id}" aria-label="Delete ${esc(titleOf(t))} forever">${icon('x')}</button></div>`).join('') : '<p class="empty-note">Trash is empty.</p>'}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog, close) {
          const host = $('[data-trash-list]', dialog);
          const refresh = () => {
            close();
            openTrashDialog();
          };
          host.addEventListener('click', (e) => {
            const restore = e.target.closest('[data-restore-trash]');
            const purge = e.target.closest('[data-purge-trash]');
            const item = state.trash.find((t) => t.id === (restore || purge)?.dataset[restore ? 'restoreTrash' : 'purgeTrash']);
            if (!item) return;
            if (purge) {
              state.trash = state.trash.filter((t) => t.id !== item.id);
              save('Item purged permanently');
            } else {
              if (item.type === 'board') state.boards.push(item.data);
              if (item.type === 'list') {
                const board = state.boards.find((b) => b.id === item.data.boardId);
                board?.lists.push(item.data.list);
              }
              if (item.type === 'card') {
                const board = state.boards.find((b) => b.id === item.data.boardId);
                board?.lists.find((l) => l.id === item.data.listId)?.cards.push(item.data.card);
              }
              state.trash = state.trash.filter((t) => t.id !== item.id);
              save('Item restored from trash');
              render();
            }
            refresh();
          });
        },
      }
    );
  }

  /* ------------------------------ sync conflicts ------------------------------ */
  function openConflictsDialog() {
    const paint = () => {
      if (!ui.conflicts.length) return toast('No sync conflicts to review.');
      openDialog(
        `<h2>Sync conflicts</h2>
         <p>These cards changed in two places. Choose which version to keep.</p>
         <div class="template-list">
           ${ui.conflicts.map((c) => `<div class="template-row">${icon('alert')}<span class="grow"><strong>${esc(c.title)}</strong><small>Mine: ${timeAgo(c.local.updatedAt)} · Theirs: ${timeAgo(c.remote.updatedAt)}</small></span>
             <button class="btn sm" data-keep-mine="${c.cardId}">Keep mine</button>
             <button class="btn sm" data-use-theirs="${c.cardId}">Use theirs</button></div>`).join('')}
         </div>
         <div class="dialog-actions"><button class="btn ghost" data-ai-merge>AI merge all</button><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog) {
            $('[data-ai-merge]', dialog).addEventListener('click', async () => {
              toast('Asking AI to merge…');
              for (const conflict of [...ui.conflicts]) {
                const merged = await aiComplete(`Merge these two card descriptions into one coherent version:\nMINE:\n${conflict.local.desc || ''}\n\nTHEIRS:\n${conflict.remote.desc || ''}`);
                if (!merged) continue;
                const board = state.boards.find((b) => b.id === conflict.boardId);
                const list = board?.lists.find((l) => l.cards.some((c) => c.id === conflict.cardId));
                const card = list?.cards.find((c) => c.id === conflict.cardId);
                if (card) {
                  card.desc = merged;
                  logCard(card, 'AI merged conflicting descriptions', 'activity');
                }
                ui.conflicts = ui.conflicts.filter((c) => c.cardId !== conflict.cardId);
              }
              save('AI merged conflicts');
              render();
              $('[data-close]', dialog)?.click();
              toast('AI merge complete');
            });
            const resolve = (id, chooseRemote) => {
              const conflict = ui.conflicts.find((c) => c.cardId === id);
              if (!conflict) return;
              const board = state.boards.find((b) => b.id === conflict.boardId);
              const list = board?.lists.find((l) => l.cards.some((c) => c.id === id));
              if (list) {
                const index = list.cards.findIndex((c) => c.id === id);
                const version = JSON.parse(JSON.stringify(chooseRemote ? conflict.remote : conflict.local));
                version.updatedAt = Date.now();
                list.cards[index] = version;
              }
              ui.conflicts = ui.conflicts.filter((c) => c.cardId !== id);
              save('Conflict resolved');
              render();
              dialog.remove();
              if (ui.conflicts.length) openConflictsDialog();
            };
            $$('[data-keep-mine]', dialog).forEach((b) => b.addEventListener('click', () => resolve(b.dataset.keepMine, false)));
            $$('[data-use-theirs]', dialog).forEach((b) => b.addEventListener('click', () => resolve(b.dataset.useTheirs, true)));
          },
        }
      );
    };
    paint();
  }

  /* ------------------------------ public share ------------------------------ */
  function openShareDialog(board) {
    const origin = location.protocol === 'file:' ? 'http://localhost:3000' : location.origin;
    const link = `${origin}/?share=${encodeURIComponent(board.id)}`;
    openDialog(
      `<h2>Share board</h2>
       <p>Anyone with this link can view the board in read-only mode (requires the collaboration server).</p>
       <div class="field"><label for="shareLink">Read-only link</label><input id="shareLink" data-share-link readonly value="${esc(link)}" /></div>
       <div class="dialog-actions"><button class="btn ghost" data-copy-share>Copy link</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $('[data-copy-share]', dialog).addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText($('[data-share-link]', dialog).value);
              toast('Share link copied');
            } catch (err) {
              $('[data-share-link]', dialog).select();
              toast('Select the link to copy it.');
            }
          });
        },
      }
    );
  }

  /* ------------------------------ settings ------------------------------ */
  function openSettingsDialog() {
    const { theme, ai } = loadSettings();
    const supa = typeof supabaseConfig === 'function' ? supabaseConfig() : null;
    openDialog(
      `<h2>Settings</h2>
       <p>Appearance and AI are stored only in this browser.</p>
       ${ui.server.connected ? '<p class="connected-note" data-plan-badge>Plan: loading…</p><p class="empty-note" data-referral-link>Referral link: loading…</p><div class="dialog-actions" style="justify-content:flex-start"><button class="btn ghost sm" data-open-plans>Plans</button></div>' : ''}
       <div class="field"><label for="langSelect">Language</label><select id="langSelect" data-language>
         <option value="en" ${currentLang === 'en' ? 'selected' : ''}>English</option>
         <option value="es" ${currentLang === 'es' ? 'selected' : ''}>Español</option>
         <option value="fr" ${currentLang === 'fr' ? 'selected' : ''}>Français</option>
       </select></div>
       <div class="popover-title" style="padding:8px 0 6px">Appearance</div>
       <label class="check-row"><input type="checkbox" data-setting-sr ${ui.screenReaderMode ? 'checked' : ''} /> Screen-reader friendly mode (larger text, stronger focus)</label>
       <label class="check-row"><input type="checkbox" data-setting-ambient ${document.body.classList.contains('ambient') ? 'checked' : ''} /> Ambient background animation</label>
       <div class="field"><label for="paletteSelect">Ambient palette</label><select id="paletteSelect" data-palette>
         <option value="aurora">Aurora</option><option value="forest">Forest</option><option value="sunset">Sunset</option><option value="ocean">Ocean</option>
       </select></div>
       <div class="field"><label for="accentColor">Accent colour</label><input id="accentColor" type="color" data-setting-accent value="${esc(theme.accent || '#5b5bd6')}" /></div>
       <div class="field"><label for="radiusRange">Corner radius: <span data-radius-label>${esc(theme.radius || 12)}px</span></label><input id="radiusRange" type="range" min="0" max="24" value="${esc(theme.radius || 12)}" data-setting-radius /></div>
       ${ui.server.connected && ui.server.user?.role === 'owner' ? `<div class="popover-title" style="padding:8px 0 6px">Operations</div>
       <div class="dialog-actions" style="justify-content:flex-start">
         <button class="btn ghost sm" data-backup-create>Backup now</button>
         <button class="btn ghost sm" data-dr-drill>DR drill</button>
         <button class="btn ghost sm" data-sessions>Sessions</button>
         <button class="btn ghost sm" data-compliance-export>Compliance pack</button>
       </div>` : ''}
       <div class="popover-title" style="padding:8px 0 6px">Notifications</div>
       <div class="field"><label for="whatsappNumber">WhatsApp number (E.164)</label><input id="whatsappNumber" data-whatsapp placeholder="+15551234567" value="${esc(ui.server.user?.whatsapp || ui.server.user?.phone || '')}" /></div>
       <div class="dialog-actions" style="justify-content:flex-start"><button class="btn ghost sm" data-test-whatsapp>Test WhatsApp</button><button class="btn ghost sm" data-save-contact>Save contact</button></div>
       ${ui.server.connected ? `<div class="popover-title" style="padding:8px 0 6px">Security &amp; calendar</div>
       <div class="field"><label>Two-factor authentication</label>
         <div class="dialog-actions" style="justify-content:flex-start">
           <button class="btn ghost sm" data-2fa-setup>${ui.server.user?.twoFactor?.enabled ? 'Reset authenticator' : 'Set up authenticator'}</button>
           <button class="btn ghost sm" data-2fa-disable ${ui.server.user?.twoFactor?.enabled ? '' : 'disabled'}>Disable 2FA</button>
         </div>
         <div data-2fa-secret hidden></div>
         <input data-2fa-code placeholder="6-digit authenticator code" inputmode="numeric" autocomplete="one-time-code" aria-label="Authenticator code" />
         <div class="dialog-actions" style="justify-content:flex-start"><button class="btn sm" data-2fa-enable>Enable 2FA</button></div>
         <p class="empty-note" data-2fa-status>${ui.server.user?.twoFactor?.enabled ? `2FA is on · ${ui.server.user.twoFactor.recoveryLeft} recovery codes left` : 'Protect your account with an authenticator app.'}</p>
       </div>
       <div class="field"><label for="calendarFeed">Calendar subscription (.ics)</label><input id="calendarFeed" data-calendar-feed readonly value="${esc(`${ui.server.url}/api/calendar.ics?token=${encodeURIComponent(ui.server.token)}`)}" /></div>
       <div class="dialog-actions" style="justify-content:flex-start"><button class="btn ghost sm" data-copy-feed>${icon('calendar')} Copy feed URL</button></div>` : ''}
       <div class="popover-title" style="padding:8px 0 6px">Supabase sync</div>
       <div class="field"><label for="supabaseUrl">Project URL</label><input id="supabaseUrl" data-supabase-url value="${esc(supa?.url || '')}" placeholder="https://your-project.supabase.co" /></div>
       <div class="field"><label for="supabaseKey">Anon key</label><input id="supabaseKey" type="password" data-supabase-key value="${esc(supa?.key || '')}" placeholder="eyJ…" /></div>
       <div class="dialog-actions" style="justify-content:flex-start">
         <button class="btn ghost sm" data-supabase-connect>Connect</button>
         <button class="btn ghost sm" data-supabase-sync>Sync now</button>
         <button class="btn ghost sm" data-supabase-disconnect>Disconnect</button>
       </div>
       <div class="dialog-actions" style="justify-content:flex-start">
         <button class="btn ghost sm" data-supabase-account>${icon('shield')} Account &amp; MFA</button>
         <button class="btn ghost sm" data-supabase-cloud-templates>${icon('grid')} Cloud templates</button>
         <button class="btn ghost sm" data-supabase-audit>${icon('bar-chart')} Audit log</button>
       </div>
       <p class="empty-note" data-supabase-status>${supa ? `Configured (${esc(supa.mode || 'shared')}) · ${esc(ui.supabase || 'connecting')} · realtime ${esc(ui.supabaseRealtime || 'off')}${typeof supabaseHasPending === 'function' && supabaseHasPending() ? ' · queued changes' : ''}` : 'Optional: sync boards to a Supabase project.'}</p>
       <div class="popover-title" style="padding:8px 0 6px">Retention</div>
       <div class="field"><label for="retentionDays">Trash retention (days)</label><input id="retentionDays" type="number" min="1" max="3650" value="30" data-retention-days /></div>
       <label class="check-row"><input type="checkbox" data-legal-hold /> Legal hold (pause automatic purge)</label>
       <div class="popover-title" style="padding:8px 0 6px">AI assistant (OpenAI-compatible endpoint)</div>
       <div class="field"><label for="aiEndpoint">Endpoint</label><input id="aiEndpoint" data-ai-endpoint value="${esc(ai.endpoint || '')}" placeholder="https://api.openai.com/v1" /></div>
       <div class="field"><label for="aiModel">Model</label><input id="aiModel" data-ai-model value="${esc(ai.model || 'gpt-4o-mini')}" /></div>
       <div class="field"><label for="aiKey">API key</label><input id="aiKey" type="password" data-ai-key value="${esc(ai.key || '')}" placeholder="sk-..." /></div>
       <p class="empty-note">Leave the key empty to use the built-in offline suggestions.</p>
       <div class="dialog-actions">
         ${ui.server.connected ? `<button class="btn ghost" data-gdpr-export>${icon('download')} Export my data</button><button class="btn danger" data-gdpr-delete>${icon('trash')} Delete my data</button>` : ''}
         <button class="btn ghost" data-enable-push>${icon('bell')} Enable push</button>
         <button class="btn ghost" data-reset-settings>Reset</button>
         <button class="btn primary" data-save-settings>Save</button>
       </div>`,
      {
        onMount(dialog, close) {
          $('[data-palette]', dialog).value = theme.palette || 'aurora';
          if (ui.server.connected) {
            $('[data-open-plans]', dialog)?.addEventListener('click', () => openPlansDialog());
            fetch(`${ui.server.url}/api/referral?token=${encodeURIComponent(ui.server.token)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                const el = $('[data-referral-link]', dialog);
                if (d && el) el.textContent = `Referral link: ${d.link} · ${d.referrals} referrals`;
              })
              .catch(() => {});
            fetch(`${ui.server.url}/api/plan?token=${encodeURIComponent(ui.server.token)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                const badge = $('[data-plan-badge]', dialog);
                if (data && badge) badge.textContent = `Plan: ${data.plan} · ${data.seats} seats`;
              })
              .catch(() => {});
            fetch(`${ui.server.url}/api/retention?token=${encodeURIComponent(ui.server.token)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                if (!data || !dialog.isConnected) return;
                $('[data-retention-days]', dialog).value = data.retentionDays;
                $('[data-legal-hold]', dialog).checked = data.legalHold;
              })
              .catch(() => {});
          }
          $('[data-language]', dialog).addEventListener('change', (e) => setLanguage(e.target.value));
          $('[data-setting-radius]', dialog).addEventListener('input', (e) => {
            $('[data-radius-label]', dialog).textContent = `${e.target.value}px`;
          });
          $('[data-save-settings]', dialog).addEventListener('click', () => {
            try {
              localStorage.setItem('flowboard.settings', JSON.stringify({
                accent: $('[data-setting-accent]', dialog).value,
                radius: Number($('[data-setting-radius]', dialog).value),
                screenReader: $('[data-setting-sr]', dialog).checked,
                ambient: $('[data-setting-ambient]', dialog).checked,
                palette: $('[data-palette]', dialog).value,
              }));
              localStorage.setItem('flowboard.ai', JSON.stringify({
                endpoint: $('[data-ai-endpoint]', dialog).value.trim(),
                model: $('[data-ai-model]', dialog).value.trim() || 'gpt-4o-mini',
                key: $('[data-ai-key]', dialog).value.trim(),
              }));
            } catch (err) {
              /* storage optional */
            }
            applyThemeSettings();
            if (ui.server.connected) {
              fetch(`${ui.server.url}/api/retention?token=${encodeURIComponent(ui.server.token)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  retentionDays: Number($('[data-retention-days]', dialog).value),
                  legalHold: $('[data-legal-hold]', dialog).checked,
                }),
              }).catch(() => {});
            }
            close();
            toast('Settings saved');
          });
          const contactPayload = () => ({ whatsapp: $('[data-whatsapp]', dialog).value.trim() });
          const saveContact = async () => {
            if (!ui.server.connected) return false;
            const res = await fetch(`${ui.server.url}/api/me/contact?token=${encodeURIComponent(ui.server.token)}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(contactPayload()),
            });
            if (!res.ok) return false;
            ui.server.user = (await res.json()).user;
            return true;
          };
          const opFetch = (path, method = 'GET', body) => fetch(`${ui.server.url}${path}?token=${encodeURIComponent(ui.server.token)}`, {
            method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
          });
          $('[data-2fa-setup]', dialog)?.addEventListener('click', async () => {
            const res = await opFetch('/api/2fa/setup', 'POST');
            const data = await res.json();
            if (!res.ok) return toast(data.error || 'Could not start 2FA setup.');
            const box = $('[data-2fa-secret]', dialog);
            box.hidden = false;
            box.innerHTML = `<strong>${esc(data.secret)}</strong><br /><a href="${esc(data.uri)}" target="_blank" rel="noopener noreferrer">Open in authenticator app</a>`;
            $('[data-2fa-status]', dialog).textContent = 'Enter the 6-digit code from your app, then click Enable 2FA.';
          });
          $('[data-2fa-enable]', dialog)?.addEventListener('click', async () => {
            const res = await opFetch('/api/2fa/enable', 'POST', { code: $('[data-2fa-code]', dialog).value.trim() });
            const data = await res.json();
            if (!res.ok) return toast(data.error || 'Could not enable 2FA.');
            ui.server.user = data.user;
            $('[data-2fa-secret]', dialog).hidden = true;
            $('[data-2fa-disable]', dialog).disabled = false;
            $('[data-2fa-status]', dialog).textContent = `2FA enabled. Recovery codes: ${data.recoveryCodes.join(', ')}`;
            toast('Two-factor authentication enabled');
          });
          $('[data-2fa-disable]', dialog)?.addEventListener('click', async () => {
            const res = await opFetch('/api/2fa/disable', 'POST', { code: $('[data-2fa-code]', dialog).value.trim() });
            const data = await res.json();
            if (!res.ok) return toast(data.error || 'Could not disable 2FA.');
            ui.server.user = data.user;
            $('[data-2fa-disable]', dialog).disabled = true;
            $('[data-2fa-status]', dialog).textContent = '2FA is off.';
            toast('Two-factor authentication disabled');
          });
          $('[data-copy-feed]', dialog)?.addEventListener('click', async () => {
            const value = $('[data-calendar-feed]', dialog).value;
            try {
              await navigator.clipboard.writeText(value);
              toast('Calendar feed URL copied');
            } catch (err) {
              $('[data-calendar-feed]', dialog).select();
              toast('Select and copy the feed URL');
            }
          });
          $('[data-supabase-connect]', dialog)?.addEventListener('click', async () => {
            const url = $('[data-supabase-url]', dialog).value.trim();
            const key = $('[data-supabase-key]', dialog).value.trim();
            const status = $('[data-supabase-status]', dialog);
            status.textContent = 'Connecting…';
            try {
              await supabaseConnect(url, key);
              status.textContent = 'Connected · boards sync in realtime with a 30-second fallback.';
              toast('Supabase connected');
              render();
            } catch (err) {
              status.textContent = err.message || 'Could not connect.';
              toast(status.textContent);
            }
          });
          $('[data-supabase-sync]', dialog)?.addEventListener('click', async () => {
            if (!supabaseConfig()) return toast('Connect Supabase first.');
            const ok = await supabasePull();
            toast(ok ? 'Supabase sync complete' : 'Supabase sync failed');
          });
          $('[data-supabase-disconnect]', dialog)?.addEventListener('click', () => {
            supabaseDisconnect();
            $('[data-supabase-status]', dialog).textContent = 'Disconnected.';
          });
          $('[data-supabase-account]', dialog)?.addEventListener('click', () => openSupabaseAuthDialog());
          $('[data-supabase-cloud-templates]', dialog)?.addEventListener('click', () => openCloudTemplates());
          $('[data-supabase-audit]', dialog)?.addEventListener('click', () => openCloudAuditDialog());
          $('[data-backup-create]', dialog)?.addEventListener('click', async () => {
            const data = await (await opFetch('/api/backups/create', 'POST')).json();
            toast(data.name ? `Backup ${data.name} created` : 'Backup failed');
          });
          $('[data-dr-drill]', dialog)?.addEventListener('click', async () => {
            const data = await (await opFetch('/api/dr/drill', 'POST')).json();
            toast(data.ok ? `DR drill passed: ${data.backup}` : 'DR drill failed');
          });
          $('[data-sessions]', dialog)?.addEventListener('click', async () => {
            const { sessions } = await (await opFetch('/api/sessions')).json();
            openDialog(
              `<h2>Active sessions</h2>
               <div class="template-list">${sessions.map((s) => `<div class="template-row">${icon('user')}<span class="grow"><strong>${esc(s.name)}</strong><small>${esc(s.email || '')} · ${esc(s.role)} · ${s.expires ? `expires ${timeAgo(s.expires)}` : 'no expiry'}</small></span><button class="btn danger sm" data-revoke-session="${s.token}">Revoke</button></div>`).join('') || '<p class="empty-note">No sessions.</p>'}</div>
               <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
              {
                onMount(d) {
                  $$('[data-revoke-session]', d).forEach((b) => b.addEventListener('click', async () => {
                    await opFetch('/api/sessions/revoke', 'POST', { token: b.dataset.revokeSession });
                    b.closest('.template-row')?.remove();
                    toast('Session revoked');
                  }));
                },
              }
            );
          });
          $('[data-compliance-export]', dialog)?.addEventListener('click', async () => {
            const data = await (await opFetch('/api/compliance/export')).json();
            downloadJSON('flowboard-compliance-pack.json', data);
            toast('Compliance pack exported');
          });
          $('[data-save-contact]', dialog)?.addEventListener('click', async () => {
            toast((await saveContact()) ? 'Contact saved' : 'Connect to the server first.');
          });
          $('[data-test-whatsapp]', dialog)?.addEventListener('click', async () => {
            if (!(await saveContact())) return toast('Connect to the server first.');
            const res = await fetch(`${ui.server.url}/api/notify/whatsapp?token=${encodeURIComponent(ui.server.token)}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ body: 'Flowboard test notification — WhatsApp is connected.' }),
            });
            const data = await res.json();
            toast(data.sent ? 'WhatsApp test sent' : 'WhatsApp not configured on the server.');
          });
          $('[data-gdpr-export]', dialog)?.addEventListener('click', async () => {
            const res = await fetch(`${ui.server.url}/api/gdpr/export?token=${encodeURIComponent(ui.server.token)}`);
            if (res.ok) {
              downloadJSON('flowboard-my-data.json', await res.json());
              toast('Your data was exported');
            } else toast('Could not export your data.');
          });
          $('[data-gdpr-delete]', dialog)?.addEventListener('click', async () => {
            const ok = await confirmDialog({ title: 'Delete your account data?', message: 'This removes your user and scrub your name from cards.', confirmText: 'Delete my data' });
            if (!ok) return;
            const res = await fetch(`${ui.server.url}/api/gdpr/delete?token=${encodeURIComponent(ui.server.token)}`, { method: 'POST' });
            if (res.ok) {
              disconnectServer();
              $('[data-close]', dialog)?.click();
              toast('Your data was deleted');
            } else toast('Could not delete your data.');
          });
          $('[data-enable-push]', dialog).addEventListener('click', async () => {
            if (!ui.server.connected) return toast('Connect to the shared workspace first.');
            try {
              if (typeof Notification === 'undefined' || Notification.permission === 'denied') return toast('Notifications are blocked.');
              if (Notification.permission === 'default') await Notification.requestPermission();
              const reg = await navigator.serviceWorker.ready;
              const keyRes = await fetch(`${ui.server.url}/api/push/key`);
              const { publicKey } = await keyRes.json();
              const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
              const subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
              await fetch(`${ui.server.url}/api/push/subscribe?token=${encodeURIComponent(ui.server.token)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subscription }),
              });
              toast('Push notifications enabled');
            } catch (err) {
              toast('Could not enable push notifications.');
            }
          });
          $('[data-reset-settings]', dialog).addEventListener('click', () => {
            try {
              localStorage.removeItem('flowboard.settings');
              localStorage.removeItem('flowboard.ai');
            } catch (err) { /* ignore */ }
            applyThemeSettings();
            close();
            toast('Settings reset');
          });
        },
      }
    );
  }

  /* ------------------------------ developer ecosystem ------------------------------ */
  async function openEventHistory() {
    if (!ui.server.connected || ui.server.user?.role !== 'owner') return toast('Owner access to a server is required.');
    try {
      const res = await fetch(`${ui.server.url}/api/events/log?token=${encodeURIComponent(ui.server.token)}`);
      const { events } = await res.json();
      openDialog(
        `<h2>Event history</h2>
         <p>Append-only record of recent board events.</p>
         <div class="template-list">${events.length ? events.slice().reverse().slice(0, 60).map((e) => `<div class="template-row">${icon('activity')}<span class="grow"><strong>${esc(e.type)}</strong><small>${esc(JSON.stringify(e.payload || {}).slice(0, 100))}</small></span><span class="muted-count">${timeAgo(e.ts)}</span></div>`).join('') : '<p class="empty-note">No events recorded.</p>'}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
      );
    } catch (err) { toast('Could not load event history.'); }
  }

  /* ------------------------------ product & growth ------------------------------ */
  async function openMarketplaceDialog() {
    try {
      const origin = ui.server.url || (location.protocol === 'file:' ? 'http://localhost:3000' : location.origin);
      const res = await fetch(`${origin}/api/marketplace`);
      if (!res.ok) throw new Error('offline');
      const { templates } = await res.json();
      openDialog(
        `<h2>Template marketplace</h2>
         <p>Install a starter board from the community.</p>
         <div class="template-list">${templates.map((t) => `<div class="template-row"><span class="starter-swatch bg-${esc(t.bg || 'slate')}"></span><span class="grow"><strong>${esc(t.title)}</strong><small>★ ${t.rating} · ${t.installs} installs · ${esc(t.description || '')}</small></span><button class="btn primary sm" data-install-template="${esc(t.id)}">Install</button></div>`).join('')}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog) {
            $$('[data-install-template]', dialog).forEach((btn) => btn.addEventListener('click', async () => {
              const t = templates.find((x) => x.id === btn.dataset.installTemplate);
              if (!t) return;
              const lists = t.lists || [
                { title: 'To do', cards: ['Define scope', 'Gather resources'] },
                { title: 'In progress', cards: ['First draft'] },
                { title: 'Done', cards: [] },
              ];
              const board = makeBoardFromStarter({ title: t.title, bg: t.bg, lists });
              state.boards.unshift(board);
              ui.view = 'board'; ui.boardId = board.id; ui.q = ''; ui.selection.clear();
              resetFilters();
              save(`Board “${board.title}” installed`);
              render();
              $('[data-close]', dialog)?.click();
              toast(`Installed “${board.title}”`);
              void origin;
            }));
          },
        }
      );
    } catch (err) {
      toast('The marketplace needs a server connection.');
    }
  }

  async function openCommunityBoards() {
    try {
      const origin = ui.server.url || (location.protocol === 'file:' ? 'http://localhost:3000' : location.origin);
      const res = await fetch(`${origin}/api/public/boards`);
      if (!res.ok) throw new Error('offline');
      const { boards } = await res.json();
      openDialog(
        `<h2>Community boards</h2>
         <p>Public, read-only boards shared by other users.</p>
         <div class="template-list">${boards.length ? boards.map((b) => `<div class="template-row">${icon('board')}<span class="grow"><strong>${esc(b.title)}</strong><small>${b.cards} cards</small></span><button class="btn sm" data-view-public="${b.id}">View</button></div>`).join('') : '<p class="empty-note">No public boards yet.</p>'}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog) {
            $$('[data-view-public]', dialog).forEach((btn) => btn.addEventListener('click', async () => {
              const detail = await fetch(`${origin}/api/public/boards/${encodeURIComponent(btn.dataset.viewPublic)}`);
              if (!detail.ok) return toast('Board unavailable');
              const data = await detail.json();
              state = normalizeState({ version: 2, workspaces: [{ id: 'ws_public', title: 'Community' }], boards: [data.board] });
              ui.publicShare = true;
              ui.view = 'board';
              ui.boardId = data.board.id;
              render();
              $('[data-close]', dialog)?.click();
              toast('Viewing a public board (read-only)');
            }));
          },
        }
      );
    } catch (err) {
      toast('Community boards need a server connection.');
    }
  }

  async function toggleBoardPublic(board) {
    if (!ui.server.connected) return toast('Connect to the shared workspace first.');
    try {
      const res = await fetch(`${ui.server.url}/api/board/public?token=${encodeURIComponent(ui.server.token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ boardId: board.id, public: !board.public }),
      });
      const data = await res.json();
      board.public = data.public;
      save(data.public ? 'Board published' : 'Board unpublished');
      render();
      toast(data.public ? 'Board is now public' : 'Board is private again');
    } catch (err) { toast('Could not update visibility.'); }
  }

  async function openPlansDialog() {
    if (!ui.server.connected) return toast('Connect to the shared workspace first.');
    try {
      const res = await fetch(`${ui.server.url}/api/plans`);
      const { plans } = await res.json();
      openDialog(
        `<h2>Plans</h2>
         <div class="template-list">${plans.map((p) => `<div class="template-row">${icon('star')}<span class="grow"><strong>${esc(p.name)} · $${p.price}/mo</strong><small>${p.seats} seats · ${esc(p.features.join(', '))}</small></span><button class="btn primary sm" data-upgrade="${p.id}">Choose</button></div>`).join('')}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog) {
            $$('[data-upgrade]', dialog).forEach((btn) => btn.addEventListener('click', async () => {
              const res2 = await fetch(`${ui.server.url}/api/billing/checkout?token=${encodeURIComponent(ui.server.token)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: btn.dataset.upgrade }),
              });
              const data = await res2.json();
              if (data.dev) toast(`Dev checkout for ${btn.dataset.upgrade}`);
              else if (data.url) window.open(data.url, '_blank');
            }));
          },
        }
      );
    } catch (err) { toast('Could not load plans.'); }
  }

  /* ------------------------------ developer tools ------------------------------ */
  function openApiPlayground() {
    if (!ui.server.connected) return toast('Connect to the server first.');
    openDialog(
      `<h2>API playground</h2>
       <p>Call an endpoint with your current token.</p>
       <div class="field"><label>Method</label><select data-api-method><option>GET</option><option>POST</option><option>PUT</option></select></div>
       <div class="field"><label>Path</label><input data-api-path value="/api/state" /></div>
       <div class="field"><label>Body (JSON)</label><textarea data-api-body rows="4" placeholder='{}'></textarea></div>
       <pre class="ai-preview" data-api-result>Response will appear here.</pre>
       <div class="dialog-actions"><button class="btn ghost" data-openapi>OpenAPI spec</button><button class="btn primary" data-api-send>Send</button></div>`,
      {
        onMount(dialog) {
          $('[data-openapi]', dialog).addEventListener('click', () => window.open(`${ui.server.url}/api/openapi.json`, '_blank'));
          $('[data-api-send]', dialog).addEventListener('click', async () => {
            const path = $('[data-api-path]', dialog).value.trim();
            const method = $('[data-api-method]', dialog).value;
            const body = $('[data-api-body]', dialog).value.trim();
            try {
              const res = await fetch(`${ui.server.url}${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(ui.server.token)}`, {
                method, headers: { 'Content-Type': 'application/json' },
                body: method === 'GET' ? undefined : body || '{}',
              });
              const text = await res.text();
              let pretty = text;
              try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch (err) { /* plain text */ }
              $('[data-api-result]', dialog).textContent = `${res.status} ${res.statusText}\n${pretty.slice(0, 4000)}`;
            } catch (err) {
              $('[data-api-result]', dialog).textContent = String(err);
            }
          });
        },
      }
    );
  }

  async function openWebhookInspector() {
    if (!ui.server.connected) return toast('Connect to the server first.');
    try {
      const res = await fetch(`${ui.server.url}/api/webhooks/deliveries?token=${encodeURIComponent(ui.server.token)}`);
      const { deliveries } = await res.json();
      openDialog(
        `<h2>Webhook deliveries</h2>
         <div class="template-list">${deliveries.length ? deliveries.map((d) => `<div class="template-row">${icon(d.ok ? 'check' : 'alert')}<span class="grow"><strong>${esc(d.event)}</strong><small>${esc(d.url)}</small></span><span class="muted-count">${timeAgo(d.ts)}</span></div>`).join('') : '<p class="empty-note">No deliveries yet.</p>'}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
      );
    } catch (err) { toast('Could not load deliveries.'); }
  }

  async function openPluginMarketplace() {
    try {
      const origin = ui.server.url || (location.protocol === 'file:' ? 'http://localhost:3000' : location.origin);
      const res = await fetch(`${origin}/api/plugin-registry`);
      const { plugins: available } = await res.json();
      openDialog(
        `<h2>Plugin marketplace</h2>
         <div class="template-list">${available.map((p) => `<div class="template-row">${icon('grid')}<span class="grow"><strong>${esc(p.name)}</strong><small>${esc(p.description)}</small></span><button class="btn sm" data-install-plugin="${esc(p.url)}">Install</button></div>`).join('')}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog) {
            $$('[data-install-plugin]', dialog).forEach((btn) => btn.addEventListener('click', () => {
              const url = btn.dataset.installPlugin;
              let list = [];
              try { list = JSON.parse(localStorage.getItem('flowboard.plugins') || '[]'); } catch (err) { /* ignore */ }
              if (list.includes(url)) return toast('Plugin already installed.');
              list.push(url);
              localStorage.setItem('flowboard.plugins', JSON.stringify(list));
              const script = document.createElement('script');
              script.src = url;
              document.body.appendChild(script);
              toast('Plugin installed — reload to activate.');
            }));
          },
        }
      );
    } catch (err) { toast('Plugin registry unavailable.'); }
  }

  /* ------------------------------ governance ------------------------------ */
  async function openPermissionsDialog(board) {
    if (!ui.server.connected || ui.server.user?.role !== 'owner') return toast('Connect as the server owner to manage permissions.');
    try {
      const res = await fetch(`${ui.server.url}/api/backup?token=${encodeURIComponent(ui.server.token)}`);
      if (!res.ok) throw new Error('denied');
      const { users: usersObj } = await res.json();
      const roles = state.boardRoles?.[board.id] || {};
      const rows = Object.entries(usersObj || {}).map(([token, u]) => {
        const role = roles[u.id] || u.role;
        return `<div class="template-row">${icon('user')}<span class="grow"><strong>${esc(u.name)}</strong><small>${esc(u.email || u.id)}</small></span>
          <select data-board-role="${u.id}">
            <option value="member" ${role === 'member' ? 'selected' : ''}>Member</option>
            <option value="viewer" ${role === 'viewer' ? 'selected' : ''}>Viewer</option>
            <option value="owner" ${role === 'owner' ? 'selected' : ''} disabled>Owner</option>
          </select></div>`;
      }).join('');
      openDialog(
        `<h2>Board permissions</h2>
         <p>Per-board roles override a user's global role.</p>
         <div class="template-list">${rows || '<p class="empty-note">No users yet.</p>'}</div>
         <div class="dialog-actions"><button class="btn ghost" data-save-permissions>Save</button><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog) {
            $('[data-save-permissions]', dialog).addEventListener('click', async () => {
              let saved = 0;
              for (const select of $$('[data-board-role]', dialog)) {
                if (select.value === 'owner') continue;
                const r = await fetch(`${ui.server.url}/api/permissions?token=${encodeURIComponent(ui.server.token)}`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ boardId: board.id, userId: select.dataset.boardRole, role: select.value }),
                });
                if (r.ok) saved++;
              }
              toast(`${saved} role${saved === 1 ? '' : 's'} updated`);
            });
          },
        }
      );
    } catch (err) {
      toast('Could not load permissions.');
    }
  }

  /* ------------------------------ integrations ------------------------------ */
  async function openIntegrationsDialog() {
    if (!ui.server.connected || ui.server.user?.role !== 'owner') return toast('Connect as the server owner to manage integrations.');
    try {
      const res = await fetch(`${ui.server.url}/api/webhooks?token=${encodeURIComponent(ui.server.token)}`);
      const { webhooks } = await res.json();
      const connectors = [
        { id: 'slack', name: 'Slack', icon: 'message', desc: 'Board activity → channel', events: ['card.created', 'card.moved', 'comment.added'], url: 'https://hooks.slack.com/services/…' },
        { id: 'teams', name: 'Microsoft Teams', icon: 'users', desc: 'Board activity → channel', events: ['card.moved', 'comment.added'], url: 'https://outlook.office.com/webhook/…' },
        { id: 'discord', name: 'Discord', icon: 'message', desc: 'Card events → webhook', events: ['card.created', 'card.moved'], url: 'https://discord.com/api/webhooks/…' },
        { id: 'github', name: 'GitHub', icon: 'git', desc: 'Issues & PRs → cards, cards → webhook', inbound: '/api/integrations/github', events: ['card.moved'] },
        { id: 'email', name: 'Inbound email', icon: 'at', desc: 'Emails → new cards', inbound: '/api/integrations/email', events: ['card.created'] },
        { id: 'gdrive', name: 'Google Drive', icon: 'paperclip', desc: 'Attach Drive links to cards', tip: 'Paste a Drive link into a card description or attachments.', events: [] },
        { id: 'zoom', name: 'Zoom', icon: 'link', desc: 'Add meeting links to cards', tip: 'Paste a Zoom link into a card description or embed.', events: [] },
      ];
      openDialog(
        `<h2>Integrations</h2>
         <p>Connectors work two ways: outbound webhooks push card events, inbound endpoints create or update cards.</p>
         <div class="popover-title" style="padding:8px 0 6px">Connectors</div>
         <div class="template-list">${connectors.map((c) => `<div class="template-row">${icon(c.icon)}<span class="grow"><strong>${esc(c.name)}</strong><small>${esc(c.desc)}</small></span><button class="btn sm" data-connect="${c.id}">Connect</button></div>`).join('')}</div>
         <div class="popover-title" style="padding:8px 0 6px">Outbound webhooks</div>
         <div class="template-list">${webhooks.length ? webhooks.map((h) => `<div class="template-row">${icon('link')}<span class="grow"><strong>${esc(h.url)}</strong><small>${(h.events || []).join(', ')}</small></span><button class="btn danger sm" data-remove-hook="${h.id}">${icon('trash')}</button></div>`).join('') : '<p class="empty-note">No webhooks configured.</p>'}</div>
         <div class="field"><label for="hookUrl">Webhook URL</label><input id="hookUrl" data-hook-url placeholder="https://hooks.slack.com/services/…" /></div>
         <div class="field"><label>Recipes</label><div class="goal-cards" data-hook-recipes>Loading…</div></div>
         <div class="field"><label>Events</label><div class="goal-cards">
           ${['card.created', 'card.moved', 'comment.added', 'card.updated'].map((e) => `<label class="check-row"><input type="checkbox" data-hook-event="${e}" checked /><span>${e}</span></label>`).join('')}
         </div></div>
         <div class="field"><label>Inbound endpoints</label><p class="empty-note">POST GitHub events to <code>/api/integrations/github</code> and email payloads to <code>/api/integrations/email</code>.</p></div>
         <div class="dialog-actions"><button class="btn ghost" data-add-hook>Add webhook</button><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog) {
            fetch(`${ui.server.url}/api/recipes`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              const host = $('[data-hook-recipes]', dialog);
              if (!data || !host || !dialog.isConnected) return;
              host.innerHTML = data.recipes.map((r) => `<button class="menu-item" data-recipe-url="${esc(r.url)}" data-recipe-events="${esc((r.events || []).join(','))}">${icon('link')}<span>${esc(r.name)}</span></button>`).join('');
              $$('[data-recipe-url]', dialog).forEach((btn) => btn.addEventListener('click', () => {
                $('[data-hook-url]', dialog).value = btn.dataset.recipeUrl;
                const events = btn.dataset.recipeEvents.split(',').filter(Boolean);
                $$('[data-hook-event]', dialog).forEach((cb) => (cb.checked = events.includes(cb.dataset.hookEvent)));
              }));
            })
            .catch(() => {});
          $$('[data-connect]', dialog).forEach((btn) => btn.addEventListener('click', () => {
            const connector = connectors.find((c) => c.id === btn.dataset.connect);
            if (!connector) return;
            if (connector.inbound) {
              navigator.clipboard?.writeText(`${ui.server.url}${connector.inbound}`);
              toast(`${connector.name}: POST to ${connector.inbound} (URL copied)`);
              return;
            }
            if (connector.tip) return toast(connector.tip);
            $('[data-hook-url]', dialog).value = connector.url;
            $$('[data-hook-event]', dialog).forEach((cb) => (cb.checked = connector.events.includes(cb.dataset.hookEvent)));
            $('[data-hook-url]', dialog).focus();
            toast(`Paste your ${connector.name} webhook URL, then Add webhook`);
          }));
          const send = async (payload) => {
              const r = await fetch(`${ui.server.url}/api/webhooks?token=${encodeURIComponent(ui.server.token)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
              });
              if (!r.ok) throw new Error('failed');
              $('[data-close]', dialog)?.click();
              openIntegrationsDialog();
            };
            $('[data-add-hook]', dialog).addEventListener('click', () => {
              const url = $('[data-hook-url]', dialog).value.trim();
              if (!url) return $('[data-hook-url]', dialog).focus();
              const events = $$('[data-hook-event]:checked', dialog).map((i) => i.dataset.hookEvent);
              send({ url, events }).catch(() => toast('Could not add the webhook.'));
            });
            $$('[data-remove-hook]', dialog).forEach((btn) => btn.addEventListener('click', () => {
              send({ remove: btn.dataset.removeHook }).catch(() => toast('Could not remove the webhook.'));
            }));
          },
        }
      );
    } catch (err) {
      toast('Could not load integrations.');
    }
  }

  /* ------------------------------ board chat ------------------------------ */
  function openBoardChat(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.chat)) board.chat = [];
    openDialog(
      `<h2>${esc(board.title)} chat</h2>
       <p>A quick place for board-level conversation.</p>
       <div class="chat-list" data-chat-list>
         ${board.chat.length ? board.chat.map((m) => `<div class="chat-message"><strong>${esc(m.author)}</strong><span class="comment-time">${timeAgo(m.ts)}</span><div>${markdownToHtml(m.text, board)}</div></div>`).join('') : '<p class="empty-note">No messages yet.</p>'}
       </div>
       <form class="inline-form" data-chat-form>
         <input type="text" data-chat-input placeholder="Write a message…" maxlength="500" aria-label="Chat message" />
         <button class="btn primary sm" type="submit">Send</button>
       </form>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const form = $('[data-chat-form]', dialog);
          const input = $('[data-chat-input]', dialog);
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const text = input.value.trim();
            if (!text) return;
            board.chat.push({ id: uid('chat'), author: ui.server.user?.name || 'You', text, ts: Date.now() });
            input.value = '';
            save('Chat message sent');
            $('[data-chat-list]', dialog).innerHTML = board.chat.map((m) => `<div class="chat-message"><strong>${esc(m.author)}</strong><span class="comment-time">${timeAgo(m.ts)}</span><div>${markdownToHtml(m.text, board)}</div></div>`).join('');
            $('[data-chat-list]', dialog).scrollTop = 99999;
          });
          input.focus();
        },
      }
    );
  }

  /* ------------------------------ workspaces ------------------------------ */
  function activeWorkspace() {
    return state.workspaces.find((w) => w.id === ui.workspaceId) || state.workspaces[0];
  }

  function createWorkspace(title) {
    const clean = String(title || '').trim();
    if (!clean) return null;
    const ws = { id: uid('ws'), title: clean, createdAt: Date.now() };
    state.workspaces.push(ws);
    ui.workspaceId = ws.id;
    save('Workspace created');
    render();
    toast(`Workspace “${clean}” created`);
    return ws;
  }

  function openWorkspaceDialog(workspace = null) {
    openDialog(
      `<h2>${workspace ? 'Rename workspace' : 'New workspace'}</h2>
       <p>Workspaces keep separate boards together. Boards belong to one workspace.</p>
       <div class="field"><label for="workspaceTitle">Name</label><input id="workspaceTitle" data-workspace-title value="${esc(workspace?.title || '')}" placeholder="e.g. Product team" maxlength="50" /></div>
       <div class="dialog-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" data-save-workspace>${workspace ? 'Save' : 'Create workspace'}</button></div>`,
      {
        onMount(dialog, close) {
          const input = $('[data-workspace-title]', dialog);
          input.focus();
          input.select();
          const submit = () => {
            const title = input.value.trim();
            if (!title) return input.focus();
            if (workspace) {
              workspace.title = title;
              save('Workspace renamed');
              close();
              render();
            } else {
              createWorkspace(title);
              close();
            }
          };
          $('[data-save-workspace]', dialog).addEventListener('click', submit);
          input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
        },
      }
    );
  }

  function openWorkspaceMenu(anchor) {
    const current = activeWorkspace();
    openMenu(anchor, [
      ...state.workspaces.map((w) => ({
        label: `${w.id === current?.id ? '✓ ' : ''}${w.title}`,
        icon: 'folder',
        onSelect: () => {
          ui.workspaceId = w.id;
          ui.view = 'home';
          ui.selection.clear();
          render();
        },
      })),
      { sep: true },
      { label: 'New workspace', icon: 'plus', onSelect: () => openWorkspaceDialog() },
      { label: 'Archived boards…', icon: 'archive', onSelect: () => openArchivedBoardsDialog() },
      { label: 'Rename this workspace', icon: 'edit', onSelect: () => current && openWorkspaceDialog(current) },
      {
        label: 'Delete this workspace',
        icon: 'trash',
        danger: true,
        onSelect: async () => {
          if (state.workspaces.length <= 1) return toast('Keep at least one workspace.');
          const ok = await confirmDialog({
            title: `Delete “${current.title}”?`,
            message: 'Its boards will move to the first other workspace.',
            confirmText: 'Delete workspace',
          });
          if (!ok) return;
          const target = state.workspaces.find((w) => w.id !== current.id);
          state.boards.forEach((b) => {
            if (b.workspaceId === current.id) b.workspaceId = target.id;
          });
          state.workspaces = state.workspaces.filter((w) => w.id !== current.id);
          ui.workspaceId = target.id;
          save('Workspace deleted');
          render();
        },
      },
    ]);
  }

  function openWorkspaceSetup() {
    const ws = activeWorkspace();
    openDialog(
      `<h2>Create your workspace</h2>
       <p>Give your boards a home. You can add more workspaces later.</p>
       <div class="field"><label for="setupWorkspace">Workspace name</label><input id="setupWorkspace" data-setup-workspace value="My Workspace" maxlength="50" /></div>
       <div class="dialog-actions"><button class="btn primary" data-setup-save>Create workspace</button></div>`,
      {
        onMount(dialog, close) {
          const input = $('[data-setup-workspace]', dialog);
          input.focus();
          input.select();
          $('[data-setup-save]', dialog).addEventListener('click', () => {
            const title = input.value.trim() || 'My Workspace';
            if (ws) ws.title = title;
            else createWorkspace(title);
            try {
              localStorage.setItem('flowboard.workspaceSetup', '1');
            } catch (err) { /* ignore */ }
            save('Workspace ready');
            close();
            render();
            toast(`Welcome to ${title}`);
            try {
              if (!localStorage.getItem('flowboard.toured')) openWelcomeDialog();
            } catch (err) {
              /* ignore */
            }
          });
        },
      }
    );
  }

  /* ------------------------------ welcome ------------------------------ */
  function openWelcomeDialog() {
    openDialog(
      `<h2>Welcome to Flowboard</h2>
       <p>A quick tour of the essentials — everything stays on your device.</p>
       <div class="welcome-steps">
         <div>${icon('board')}<span><strong>Boards & lists</strong> — create, rename, drag, and archive your work.</span></div>
         <div>${icon('plus')}<span><strong>Cards</strong> — add descriptions, due dates, labels, checklists, and comments.</span></div>
         <div>${icon('help')}<span><strong>Shortcuts</strong> — press <kbd>⌘/Ctrl</kbd>+<kbd>K</kbd> for commands or <kbd>?</kbd> for help.</span></div>
       </div>
       <div class="dialog-actions">
         <button class="btn ghost" data-start-starters>Browse starters</button>
         <button class="btn primary" data-close>Let's go</button>
       </div>`,
      {
        onMount(dialog) {
          $('[data-start-starters]', dialog).addEventListener('click', () => {
            $('[data-close]', dialog)?.click();
            openStartersDialog();
          });
        },
      }
    );
    try {
      localStorage.setItem('flowboard.toured', '1');
    } catch (err) {
      /* ignore */
    }
  }

  /* ------------------------------ Trello import ------------------------------ */
  const TRELLO_COLORS = { green: '#10b981', yellow: '#f59e0b', orange: '#f97316', red: '#ef4444', purple: '#a855f7', blue: '#3b82f6', sky: '#0ea5e9', lime: '#84cc16', pink: '#ec4899', black: '#64748b', gray: '#64748b' };

  function trelloToBoard(data) {
    const srcLabels = Array.isArray(data.labels) ? data.labels : [];
    const labels = srcLabels.map((l) => ({ id: uid('lbl'), name: l.name || 'Label', color: TRELLO_COLORS[l.color] || '#64748b' }));
    const labelMap = new Map(srcLabels.map((l, i) => [l.id, labels[i].id]));
    const srcMembers = Array.isArray(data.members) ? data.members : [];
    const members = srcMembers.map((m) => ({ id: uid('m'), name: m.fullName || m.name || 'Member', color: '#6366f1' }));
    const memberMap = new Map(srcMembers.map((m, i) => [m.id, members[i].id]));
    const now = Date.now();
    const lists = (data.lists || [])
      .filter((l) => !l.closed)
      .map((l) => ({
        id: uid('l'),
        title: l.name || 'List',
        cards: (l.cards || [])
          .filter((c) => !c.closed)
          .map((c) => {
            const checklist = (c.checklists || []).flatMap((cl) =>
              (cl.checkItems || []).map((item) => ({ id: uid('chk'), text: `${cl.name ? `${cl.name}: ` : ''}${item.name}`, done: item.state === 'complete' }))
            );
            return {
              id: uid('c'),
              title: c.name || 'Untitled card',
              desc: c.desc || '',
              labels: (c.idLabels || []).map((id) => labelMap.get(id)).filter(Boolean),
              due: c.due ? new Date(c.due).getTime() : null,
              dueDone: !!c.dueComplete,
              members: (c.idMembers || []).map((id) => memberMap.get(id)).filter(Boolean),
              checklist,
              comments: [],
              attachments: [],
              activity: [],
              fieldValues: {},
              time: { estimate: 0, entries: [] },
              links: [],
              votes: [],
              reactions: {},
              cover: null,
              snoozedUntil: null,
              createdAt: now,
              updatedAt: now,
            };
          }),
      }));
    return {
      id: uid('b'), workspaceId: ui.workspaceId, title: data.name || 'Imported board', bg: 'slate', starred: false, createdAt: now,
      labels, members, lists, activity: [{ id: uid('a'), ts: now, icon: 'folder', text: 'Board imported from Trello' }],
      lastSeen: now, templates: [], fields: [], rules: [], savedFilters: [], savedViews: [], macros: [], history: [],
    };
  }

  function normalizeImport(source, data) {
    if (source === 'trello') return data;
    if (source === 'jira') {
      const statuses = [...new Set((data.issues || []).map((i) => i.fields?.status?.name || 'To do'))];
      return {
        name: data.name || 'Jira board',
        lists: statuses.map((status) => ({
          name: status,
          cards: (data.issues || []).filter((i) => (i.fields?.status?.name || 'To do') === status).map((i) => ({
            name: i.fields?.summary || i.key || 'Issue', desc: i.fields?.description || '', due: i.fields?.duedate || null,
          })),
        })),
      };
    }
    if (source === 'asana') {
      return {
        name: data.name || 'Asana board',
        lists: (data.sections || []).map((s) => ({
          name: s.name || 'Section',
          cards: (s.tasks || []).map((t) => ({ name: t.name || 'Task', desc: t.notes || '', due: t.due_on || null })),
        })),
      };
    }
    if (source === 'todoist') {
      return {
        name: data.name || 'Todoist board',
        lists: [{ name: 'Tasks', cards: (data.items || []).map((i) => ({ name: i.content || 'Task', desc: '', due: i.due?.date || null })) }],
      };
    }
    return data;
  }

  function openTrelloImportDialog() {
    openDialog(
      `<h2>Import a board</h2>
       <p>Paste a JSON export, or choose the exported file.</p>
       <div class="field"><label for="importSource">Source</label><select id="importSource" data-import-source>
         <option value="trello">Trello</option><option value="jira">Jira</option><option value="asana">Asana</option><option value="todoist">Todoist</option>
       </select></div>
       <div class="field"><label for="trelloJson">JSON</label><textarea id="trelloJson" data-trello-json rows="6" placeholder='{"name":"Board","lists":[...]}'></textarea></div>
       <div class="dialog-actions">
         <button class="btn ghost" data-trello-file>${icon('folder')} Choose file</button>
         <button class="btn primary" data-trello-import>Import board</button>
       </div>`,
      {
        onMount(dialog) {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = '.json,application/json';
          input.style.display = 'none';
          document.body.appendChild(input);
          input.addEventListener('change', async () => {
            const file = input.files?.[0];
            input.remove();
            if (file) $('[data-trello-json]', dialog).value = await file.text();
          });
          $('[data-trello-file]', dialog).addEventListener('click', () => input.click());
          $('[data-trello-import]', dialog).addEventListener('click', () => {
            try {
              const source = $('[data-import-source]', dialog).value;
              const original = JSON.parse($('[data-trello-json]', dialog).value);
              const data = normalizeImport(source, original);
              if (!Array.isArray(data.lists)) throw new Error('No lists');
              const board = trelloToBoard(data);
              state.boards.unshift(board);
              ui.view = 'board';
              ui.boardId = board.id;
              save('Board imported from Trello');
              render();
              $('[data-close]', dialog)?.click();
              toast(`Imported “${board.title}”`);
            } catch (err) {
              toast('That does not look like a Trello board export.');
            }
          });
        },
      }
    );
  }

  /* ------------------------------ starter packs ------------------------------ */
  function saveAsStarter(board) {
    openDialog(
      `<h2>Save as starter</h2>
       <p>Save this board's list and card titles as a reusable template.</p>
       <div class="field"><label for="starterName">Name</label><input id="starterName" data-starter-name value="${esc(board.title)}" maxlength="60" /></div>
       <div class="field"><label for="starterDesc">Description</label><input id="starterDesc" data-starter-desc placeholder="What is this starter for?" maxlength="120" /></div>
       <div class="dialog-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" data-save-starter>Save starter</button></div>`,
      {
        onMount(dialog, close) {
          $('[data-save-starter]', dialog).addEventListener('click', () => {
            const title = $('[data-starter-name]', dialog).value.trim();
            if (!title) return $('[data-starter-name]', dialog).focus();
            state.starters.push({
              id: uid('starter'),
              title,
              description: $('[data-starter-desc]', dialog).value.trim() || 'Saved from a board',
              bg: board.bg,
              lists: visibleLists(board).map((l) => ({ title: l.title, cards: visibleCards(l).map((c) => c.title) })),
            });
            save('Starter saved');
            close();
            toast(`Starter “${title}” saved`);
          });
        },
      }
    );
  }

  function exportStarters() {
    downloadJSON('flowboard-starters.json', { app: 'flowboard-starters', starters: state.starters });
    toast('Starters exported');
  }

  function pickStarterFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const list = Array.isArray(data) ? data : data.starters;
        if (!Array.isArray(list)) throw new Error('No starters');
        let added = 0;
        list.forEach((s) => {
          if (!s || !Array.isArray(s.lists)) return;
          state.starters.push({ ...s, id: uid('starter') });
          added++;
        });
        if (!added) throw new Error('No valid starters');
        save(`${added} starter${added === 1 ? '' : 's'} imported`);
        toast(`${added} starter${added === 1 ? '' : 's'} imported`);
      } catch (err) {
        toast('That file has no valid starters.');
      }
    });
    input.click();
  }

  /* ------------------------------ board starters ------------------------------ */
  function openStartersDialog() {
    const starters = [...BOARD_STARTERS, ...(state.starters || [])];
    openDialog(
      `<h2>Start from a template</h2>
       <p>Pick a workflow and get a board with example lists and cards.</p>
       <div class="starter-list" data-starter-list>
         ${starters.map(
           (s) => `<div class="starter-row">
             <span class="starter-swatch bg-${esc(s.bg)}"></span>
             <span class="grow"><strong>${esc(s.title)}</strong><small>${esc(s.description)} · ${s.lists.length} lists</small></span>
             <button class="btn primary sm" data-use-starter="${s.id}">Use</button>
           </div>`
         ).join('')}
       </div>
       <div class="dialog-actions">
         <button class="btn ghost sm" data-export-starters>${icon('download')} Export</button>
         <button class="btn ghost sm" data-import-starters>${icon('folder')} Import</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        className: 'starter-dialog',
        onMount(dialog, close) {
          if (ui.server.connected) {
            fetch(`${ui.server.url}/api/public/starters`)
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                const shared = data?.starters || [];
                if (!shared.length || !dialog.isConnected) return;
                const host = $('[data-starter-list]', dialog) || $('[data-use-starter]', dialog)?.closest('.starter-list');
                if (!host) return;
                host.insertAdjacentHTML('beforeend', `<div class="popover-title" style="padding:8px 0 4px">Shared by your workspace</div>` + shared.map((s) => `<div class="starter-row"><span class="starter-swatch bg-${esc(s.bg || 'slate')}"></span><span class="grow"><strong>${esc(s.title)}</strong><small>${esc(s.description || '')}</small></span><button class="btn primary sm" data-use-starter="${esc(s.id)}">Use</button></div>`).join(''));
                $$('[data-use-starter]', dialog).forEach((btn) => {
                  if (btn.dataset.bound) return;
                  btn.dataset.bound = '1';
                  btn.addEventListener('click', (e) => {
                    const starter = [...BOARD_STARTERS, ...(state.starters || []), ...shared].find((s) => s.id === e.target.closest('[data-use-starter]').dataset.useStarter);
                    if (!starter) return;
                    const board = makeBoardFromStarter(starter);
                    state.boards.unshift(board);
                    ui.view = 'board'; ui.boardId = board.id; ui.q = ''; ui.selection.clear();
                    resetFilters();
                    save('Board created from shared starter');
                    close();
                    render();
                    toast(`Board “${board.title}” created`);
                  });
                });
              })
              .catch(() => {});
          }
          $('[data-export-starters]', dialog)?.addEventListener('click', exportStarters);
          $('[data-import-starters]', dialog)?.addEventListener('click', pickStarterFile);
          $$('[data-use-starter]', dialog).forEach((btn) => btn.addEventListener('click', (e) => {
            const starter = starters.find((s) => s.id === e.target.closest('[data-use-starter]').dataset.useStarter);
            if (!starter) return;
            const board = makeBoardFromStarter(starter);
            state.boards.unshift(board);
            ui.view = 'board';
            ui.boardId = board.id;
            ui.q = '';
            ui.selection.clear();
            resetFilters();
            save(`Board “${board.title}” created`);
            try {
              localStorage.setItem(LAST_BOARD_KEY, board.id);
            } catch (err) {
              /* ignore */
            }
            close();
            render();
            toast(`Board “${board.title}” created from a starter`);
          }));
        },
      }
    );
  }

  /* ------------------------------ focus modes ------------------------------ */
  function openSnoozedDialog() {
    const board = activeBoard();
    if (!board) return;
    const cards = board.lists
      .flatMap((l) => l.cards)
      .filter((c) => isSnoozed(c))
      .sort((a, b) => a.snoozedUntil - b.snoozedUntil);
    openDialog(
      `<h2>Snoozed cards</h2>
       <p>These cards return to the board on their wake-up date.</p>
       <div class="template-list" data-snoozed-list>
         ${
           cards.length
             ? cards
                 .map(
                   (c) => `<div class="template-row">${icon('clock')}<span class="grow"><strong>${esc(c.title)}</strong><small>Wakes ${esc(fmtDue(c.snoozedUntil))}</small></span>
                     <button class="btn sm" data-wake="${c.id}">Wake now</button></div>`
                 )
                 .join('')
             : '<p class="empty-note">Nothing snoozed.</p>'
         }
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $('[data-snoozed-list]', dialog).addEventListener('click', (e) => {
            const btn = e.target.closest('[data-wake]');
            if (!btn) return;
            const card = board.lists.flatMap((l) => l.cards).find((c) => c.id === btn.dataset.wake);
            if (!card) return;
            delete card.snoozedUntil;
            logCard(card, 'You woke this card early', 'clock');
            save('Card woke up');
            render();
            btn.closest('.template-row')?.remove();
          });
        },
      }
    );
  }

  function openDigestDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived && !isSnoozed(c));
    const today = todayStart();
    const dueToday = cards.filter((c) => c.due && startOfDay(c.due) === today && !c.dueDone);
    const overdue = cards.filter((c) => c.due && dueState(c) === 'overdue');
    const doneToday = board.activity.filter((a) => a.ts >= today && /complet|done|finish/i.test(a.text));
    const section = (title, items, empty) => `<div class="popover-title" style="padding:10px 0 4px">${title} <span class="muted-count">${items.length}</span></div>
      ${items.length ? items.map((c) => `<button class="search-card" data-action="search-result" data-board-id="${board.id}" data-card-id="${c.id}">${esc(c.title)}</button>`).join('') : `<p class="empty-note">${empty}</p>`}`;
    openDialog(
      `<h2>Daily digest</h2>
       <p>A quick focus view for ${esc(board.title)} — ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}.</p>
       ${section('Due today', dueToday, 'Nothing due today.')}
       ${section('Overdue', overdue, 'Nothing overdue.')}
       <div class="popover-title" style="padding:10px 0 4px">Completed today <span class="muted-count">${doneToday.length}</span></div>
       ${doneToday.length ? doneToday.map((a) => `<div class="activity-entry">${icon(a.icon)}<span>${esc(a.text)}</span></div>`).join('') : '<p class="empty-note">No completions logged yet.</p>'}
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      { className: 'digest-dialog' }
    );
  }

  /* ------------------------------ saved filters / calendar ------------------------------ */
  function openSavedFilters(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.savedFilters)) board.savedFilters = [];
    const describe = (f) =>
      [
        f.labels?.length ? `${f.labels.length} labels` : '',
        f.members?.length ? `${f.members.length} members` : '',
        f.due ? f.due : '',
        ...Object.entries(f.fields || {}).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`),
      ]
        .filter(Boolean)
        .join(', ') || 'No filters';
    openDialog(
      `<h2>Saved filters</h2>
       <p>Reapply a filter set on ${esc(board.title)} without rebuilding it.</p>
       <div class="template-list" data-saved-list></div>
       <div class="field"><label for="filterPresetName">Name for current filters</label><input id="filterPresetName" data-saved-name placeholder="e.g. My urgent cards" maxlength="40" /></div>
       <div class="dialog-actions">
         <button class="btn ghost" data-save-filters>${icon('plus')} Save current filters</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          const host = $('[data-saved-list]', dialog);
          const paint = () => {
            host.innerHTML =
              board.savedFilters
                .map(
                  (p) => `<div class="template-row">${icon('filter')}<span class="grow"><strong>${esc(p.name)}</strong><small>${esc(describe(p.filters))}</small></span>
                    <button class="btn sm" data-apply-filter="${p.id}">Apply</button>
                    <button class="btn danger sm" data-delete-filter="${p.id}" aria-label="Delete ${esc(p.name)}">${icon('trash')}</button></div>`
                )
                .join('') || '<p class="empty-note">No saved filters yet.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const apply = e.target.closest('[data-apply-filter]');
            const del = e.target.closest('[data-delete-filter]');
            if (apply) {
              const preset = board.savedFilters.find((p) => p.id === apply.dataset.applyFilter);
              if (!preset) return;
              ui.filters = JSON.parse(JSON.stringify(preset.filters));
              refreshFilterUI();
              applyBoardFilter();
              toast(`Applied “${preset.name}”`);
            } else if (del) {
              board.savedFilters = board.savedFilters.filter((p) => p.id !== del.dataset.deleteFilter);
              save('Saved filter deleted');
              paint();
            }
          });
          $('[data-save-filters]', dialog).addEventListener('click', () => {
            const name = $('[data-saved-name]', dialog).value.trim();
            if (!name) return $('[data-saved-name]', dialog).focus();
            board.savedFilters.push({ id: uid('sf'), name, filters: JSON.parse(JSON.stringify(ui.filters)) });
            save('Filter preset saved');
            $('[data-saved-name]', dialog).value = '';
            paint();
          });
        },
      }
    );
  }

  function pickCalendarFile(board) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.ics,text/calendar';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      try {
        const text = await file.text();
        const list = visibleLists(board)[0];
        if (!list) return toast('Add a list to the board first.');
        let added = 0;
        for (const block of text.split('BEGIN:VEVENT').slice(1)) {
          const body = block.split('END:VEVENT')[0];
          const field = (name) => body.match(new RegExp(`^${name}[^:]*:([^\\r\\n]+)`, 'm'))?.[1]?.trim() || '';
          const title = field('SUMMARY').replace(/\\([n,;\\])/g, (m, c) => (c === 'n' ? '\n' : c)).trim();
          const date = field('DTSTART;VALUE=DATE') || field('DTSTART').slice(0, 8);
          if (!title || !/^\d{8}$/.test(date)) continue;
          const due = new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T12:00:00`).getTime();
          const now = Date.now();
          list.cards.push({
            id: uid('c'), title, desc: field('DESCRIPTION').replace(/\\n/g, '\n'), labels: [], due, dueDone: false, members: [],
            checklist: [], comments: [], attachments: [], activity: [], fieldValues: {}, time: { estimate: 0, entries: [] },
            links: [], votes: [], reactions: {}, cover: null, snoozedUntil: null, createdAt: now, updatedAt: now,
          });
          added++;
        }
        if (!added) throw new Error('No events');
        save(`${added} event${added === 1 ? '' : 's'} imported`);
        render();
        toast(`${added} calendar event${added === 1 ? '' : 's'} imported`);
      } catch (err) {
        toast('No events could be read from that calendar.');
      }
    });
    input.click();
  }

  function exportCalendar(board) {
    const stamp = (ts) => {
      const d = new Date(ts);
      return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
    };
    const escapeICS = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
    const events = board.lists
      .flatMap((l) => l.cards)
      .filter((c) => !c.archived && c.due)
      .map(
        (c) => [
          'BEGIN:VEVENT',
          `UID:${c.id}@flowboard`,
          `DTSTAMP:${stamp(Date.now())}`,
          `DTSTART;VALUE=DATE:${stamp(c.due)}`,
          `SUMMARY:${escapeICS(c.title)}`,
          `DESCRIPTION:${escapeICS(c.desc || `Board: ${board.title}`)}`,
          'END:VEVENT',
        ].join('\r\n')
      );
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Flowboard//Kanban//EN', ...events, 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFileName(board.title)}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Calendar exported');
  }

  /* ------------------------------ command palette ------------------------------ */
  function openCommandPalette() {
    const board = activeBoard();
    const goBoard = (b) => {
      ui.boardId = b.id;
      ui.view = 'board';
      ui.q = '';
      ui.selection.clear();
      resetFilters();
      render();
    };
    const setMode = (mode) => {
      if (!board) return toast('Open a board first.');
      ui.viewMode = mode;
      render();
    };
    const commands = [
      { label: 'Go to Today', icon: 'calendar', run: () => handleAction('open-today', document.body) },
      { label: 'Go to My work', icon: 'target', run: () => handleAction('open-work', document.body) },
      { label: 'Go to Portfolio', icon: 'grid', run: () => handleAction('open-portfolio', document.body) },
      { label: 'Create board', icon: 'plus', run: () => openBoardDialog() },
      { label: 'Create board from starter', icon: 'inbox', run: () => openStartersDialog() },
      { label: 'Import from Trello', icon: 'folder', run: () => openTrelloImportDialog() },
      ...state.boards.map((b) => ({ label: `Open board: ${b.title}`, icon: 'board', run: () => goBoard(b) })),
      { label: 'Add list', icon: 'plus', run: () => board && startAddList() },
      { label: 'Add card', icon: 'plus', run: () => board && startAddCard(visibleLists(board)[0]?.id) },
      { label: 'Toggle theme', icon: ui.theme === 'light' ? 'moon' : 'sun', run: () => handleAction('toggle-theme', document.body) },
      { label: 'Start focus timer', icon: 'clock', run: () => openFocusTimer() },
      { label: 'Undo', icon: 'undo', run: undo },
      { label: 'Redo', icon: 'redo', run: redo },
      { label: 'Show archives', icon: 'archive', run: () => board && openArchiveDialog() },
      { label: 'Manage labels', icon: 'tag', run: () => board && openLabelsDialog(board) },
      { label: 'Custom fields', icon: 'align', run: () => board && openFieldsDialog(board) },
      { label: 'Automation rules', icon: 'activity', run: () => board && openRulesDialog(board) },
      { label: 'Saved views', icon: 'grid', run: () => board && openSavedViewsDialog(board) },
      { label: 'Saved filters', icon: 'filter', run: () => board && openSavedFilters(board) },
      { label: 'Board analytics', icon: 'activity', run: () => board && openAnalyticsDialog() },
      { label: 'Board copilot', icon: 'activity', run: () => board && openCopilotDialog() },
      { label: 'Text to cards', icon: 'inbox', run: () => board && openTextToCardsDialog(board) },
      { label: 'Run triage agent', icon: 'alert', run: runTriageAgent },
      { label: 'Ask your board', icon: 'help', run: () => board && openBoardQueryDialog(board) },
      { label: 'Weekly report', icon: 'activity', run: () => board && openWeeklyReportDialog(board) },
      { label: 'Risk report', icon: 'alert', run: () => board && openRiskReportDialog(board) },
      { label: 'Workload', icon: 'users', run: () => board && openWorkloadDialog(board) },
      { label: 'Board chat', icon: 'message', run: () => board && openBoardChat(board) },
      { label: 'Daily digest', icon: 'activity', run: () => board && openDigestDialog() },
      { label: 'Snoozed cards', icon: 'clock', run: () => board && openSnoozedDialog() },
      { label: 'Toggle presentation mode', icon: 'image', run: () => board && handleAction('presentation', document.body) },
      { label: 'Export calendar (.ics)', icon: 'calendar', run: () => board && exportCalendar(board) },
      { label: 'Share read-only link', icon: 'link', run: () => board && openShareDialog(board) },
      { label: 'Export all boards', icon: 'download', run: () => exportAllBoards().catch(() => toast('Export failed.')) },
      { label: 'Shared workspace', icon: 'users', run: () => openConnectDialog() },
      { label: 'Sign in / create account', icon: 'user', run: () => openAuthDialog() },
      { label: 'Server audit log', icon: 'activity', run: () => openAuditDialog() },
      { label: 'Review sync conflicts', icon: 'alert', run: () => openConflictsDialog() },
      { label: 'API playground', icon: 'activity', run: () => openApiPlayground() },
      { label: 'Webhook deliveries', icon: 'link', run: () => openWebhookInspector() },
      { label: 'Plugin marketplace', icon: 'grid', run: () => openPluginMarketplace() },
      { label: 'Download OpenAPI spec', icon: 'download', run: () => ui.server.connected && window.open(`${ui.server.url}/api/openapi.json`, '_blank') },
      { label: 'Settings', icon: 'settings', run: () => openSettingsDialog() },
      { label: 'Keyboard shortcuts', icon: 'help', run: () => openShortcutsDialog() },
      ...getPlugins().flatMap((p) => p.commands?.() || []),
      ...(ui.modal && board?.macros ? board.macros.map((m) => ({
        label: `Run macro: ${m.name}`,
        icon: 'activity',
        run: () => {
          const ctx = modalContext();
          if (ctx) runMacro(m, ctx.card, board);
        },
      })) : []),
      ...['board', 'calendar', 'table', 'timeline', 'map', 'photos'].map((m) => ({ label: `Switch to ${m} view`, icon: m === 'board' ? 'board' : m === 'calendar' ? 'calendar' : m === 'table' ? 'align' : m === 'map' ? 'map' : m === 'photos' ? 'camera' : 'activity', run: () => setMode(m) })),
    ];

    openDialog(
      `<h2>Command palette</h2>
       <div class="field"><input data-cmd-input placeholder="Type a command…" autocomplete="off" aria-label="Search commands" /></div>
       <div class="cmd-list" data-cmd-list></div>
       <p class="empty-note">↑/↓ to navigate · Enter to run · Esc to close</p>`,
      {
        className: 'command-dialog',
        onMount(dialog, close) {
          const input = $('[data-cmd-input]', dialog);
          const list = $('[data-cmd-list]', dialog);
          let shown = commands;
          let active = 0;
          const paint = () => {
            list.innerHTML = shown.length
              ? shown
                  .map(
                    (c, i) => `<button class="cmd-item ${i === active ? 'active' : ''}" data-cmd="${commands.indexOf(c)}">${icon(c.icon)}<span>${esc(c.label)}</span></button>`
                  )
                  .join('')
              : input.value.trim()
                ? `<button class="cmd-item active" data-cmd="natural"><span class="icon">${icon('activity')}</span><span>Run: ${esc(input.value.trim())}</span></button>`
                : '<p class="empty-note">Type a command or a sentence like “move overdue cards to Review”.</p>';
            list.querySelector('.cmd-item.active')?.scrollIntoView({ block: 'nearest' });
          };
          const run = (index) => {
            const text = input.value.trim();
            close();
            if (index === 'natural') runNaturalCommand(text);
            else commands[index]?.run();
          };
          const filter = () => {
            const q = input.value.trim().toLowerCase();
            shown = commands.filter((c) => c.label.toLowerCase().includes(q));
            active = 0;
            paint();
          };
          input.addEventListener('input', filter);
          input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              active = Math.min(shown.length - 1, active + 1);
              paint();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              active = Math.max(0, active - 1);
              paint();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(shown.length ? commands.indexOf(shown[active]) : 'natural');
            }
          });
          list.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-cmd]');
            if (btn) run(btn.dataset.cmd === 'natural' ? 'natural' : Number(btn.dataset.cmd));
          });
          paint();
          input.focus();
        },
      }
    );
  }

  /* ------------------------------ shared workspace ------------------------------ */
  function connectEvents() {
    const { url, token } = ui.server;
    if (!url || !token || typeof EventSource === 'undefined') return;
    ui.server.source?.close();
    const source = new EventSource(`${url}/api/events?token=${encodeURIComponent(token)}`);
    ui.server.source = source;
    source.onerror = () => markDirty();
    source.onopen = () => flushSync();
    source.addEventListener('state', (e) => {
      try {
        applyExternalState(JSON.parse(e.data));
      } catch (err) {
        /* ignore malformed payloads */
      }
    });
    source.addEventListener('presence', (e) => {
      try {
        ui.server.presence = JSON.parse(e.data);
        render();
      } catch (err) {
        /* ignore */
      }
    });
    source.addEventListener('rtc', (e) => {
      try { handleRtcSignal(JSON.parse(e.data)); } catch (err) { /* ignore */ }
    });
    source.addEventListener('crdt', (e) => {
      try {
        const data = JSON.parse(e.data);
        const found = findCardById(state, data.cardId);
        const key = data.docKey || 'desc';
        if (found && applyCrdtUpdate(found.card, data.update, key) && ui.modal?.cardId === found.card.id) {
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
      } catch (err) { /* ignore */ }
    });
    source.addEventListener('focus', (e) => {
      try {
        const data = JSON.parse(e.data);
        ui.remoteFocus = data.focus || {};
        ui.remoteTyping = data.typing || {};
        renderCollabIndicators();
      } catch (err) {
        /* ignore */
      }
    });
    source.addEventListener('cursor', (e) => {
      try {
        ui.remoteCursors = new Map(JSON.parse(e.data).map((c) => [c.token, c]));
        renderCursors();
      } catch (err) {
        /* ignore */
      }
    });
  }

  async function reconnectServer() {
    try {
      const saved = JSON.parse(localStorage.getItem('flowboard.server') || 'null');
      if (!saved?.url || !saved?.token) return false;
      const res = await fetch(`${saved.url}/api/state?token=${encodeURIComponent(saved.token)}`);
      if (!res.ok) return false;
      const data = await res.json();
      Object.assign(ui.server, { url: saved.url, token: saved.token, user: saved.user, connected: true });
      if (data.state) applyExternalState(data.state);
      connectEvents();
      render();
      return true;
    } catch (err) {
      return false;
    }
  }

  function applyAuthResult(data, url) {
    ui.server.url = url;
    ui.server.token = data.token;
    ui.server.user = data.user;
    ui.server.connected = true;
    try {
      localStorage.setItem('flowboard.server', JSON.stringify({ url, token: data.token, user: data.user }));
    } catch (err) { /* ignore */ }
    if (data.state && Array.isArray(data.state.boards)) applyExternalState(data.state);
    connectEvents();
    render();
    toast(`Signed in as ${data.user.name} (${data.user.role})`);
    flushSync();
  }

  async function openAuthDialog() {
    const url = ui.server.url || (location.protocol === 'file:' ? 'http://localhost:3000' : location.origin);
    openDialog(
      `<h2>Sign in to Flowboard</h2>
       <p>Accounts are stored on the collaboration server. Start <code>node server.js</code> first.</p>
       <div class="field"><label>Server URL</label><input data-auth-url value="${esc(url)}" /></div>
       <div class="auth-tabs">
         <button class="btn sm active" data-auth-tab="password">Email + password</button>
         <button class="btn sm" data-auth-tab="magic">Magic link</button>
         <button class="btn sm" data-auth-tab="phone">Phone OTP</button>
       </div>
       <div data-auth-panel="password">
         <div class="field"><label>Name</label><input data-auth-name placeholder="Your name" /></div>
         <div class="field"><label>Email</label><input type="email" data-auth-email placeholder="you@example.com" /></div>
         <div class="field"><label>Password</label><input type="password" data-auth-password placeholder="8+ characters" /></div>
         <div class="field"><label>WhatsApp number (optional)</label><input data-auth-whatsapp placeholder="+15551234567" /></div>
         <div class="field" data-verify-wrap hidden><label>Verification code</label><input data-verify-code placeholder="Check your email" /></div>
         <div class="field"><label>Authenticator code (if enabled)</label><input data-totp placeholder="6 digits" inputmode="numeric" autocomplete="one-time-code" /></div>
         <p class="empty-note" data-auth-hint></p>
         <div class="dialog-actions"><button class="btn primary" data-auth-register>Create account</button><button class="btn ghost" data-auth-login>Sign in</button><button class="btn sm" data-auth-verify hidden>Verify code</button></div>
       </div>
       <div data-auth-panel="magic" hidden>
         <div class="field"><label>Email</label><input type="email" data-magic-email placeholder="you@example.com" /></div>
         <div class="field"><label>Authenticator code (if enabled)</label><input data-magic-totp placeholder="6 digits" inputmode="numeric" /></div>
         <p class="empty-note" data-auth-hint>We email you a one-time sign-in link.</p>
         <div class="dialog-actions"><button class="btn primary" data-magic-send>Send magic link</button></div>
       </div>
       <div data-auth-panel="phone" hidden>
         <div class="field"><label>Phone (E.164)</label><input data-phone-number placeholder="+15551234567" /></div>
         <div class="field"><label>Verification code</label><input data-phone-code placeholder="6 digits" inputmode="numeric" /></div>
         <div class="field"><label>Authenticator code (if enabled)</label><input data-phone-totp placeholder="6 digits" inputmode="numeric" /></div>
         <div class="dialog-actions"><button class="btn ghost" data-phone-send>Send code</button><button class="btn primary" data-phone-verify>Verify</button></div>
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        className: 'auth-dialog',
        onMount(dialog) {
          const base = () => $('[data-auth-url]', dialog).value.trim().replace(/\/$/, '');
          const post = (path, payload) => fetch(`${base()}${path}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
          }).then(async (r) => ({ ok: r.ok, data: await r.json() }));

          $$('[data-auth-tab]', dialog).forEach((btn) => btn.addEventListener('click', () => {
            $$('[data-auth-tab]', dialog).forEach((b) => b.classList.toggle('active', b === btn));
            $$('[data-auth-panel]', dialog).forEach((p) => (p.hidden = p.dataset.authPanel !== btn.dataset.authTab));
          }));

          $('[data-auth-register]', dialog).addEventListener('click', async () => {
            const payload = {
              name: $('[data-auth-name]', dialog).value.trim(),
              email: $('[data-auth-email]', dialog).value.trim(),
              password: $('[data-auth-password]', dialog).value,
              whatsapp: $('[data-auth-whatsapp]', dialog).value.trim(),
            };
            const { ok, data } = await post('/api/auth/register', payload);
            if (!ok) return toast(data.error || 'Registration failed');
            $('[data-verify-wrap]', dialog).hidden = false;
            $('[data-auth-verify]', dialog).hidden = false;
            $('[data-auth-hint]', dialog).textContent = data.devCode ? `Email delivery is not configured. Dev code: ${data.devCode}` : 'Check your email for the verification code.';
            if (data.devCode) $('[data-verify-code]', dialog).value = data.devCode;
          });

          $('[data-auth-verify]', dialog).addEventListener('click', async () => {
            const { ok, data } = await post('/api/auth/verify-email', {
              email: $('[data-auth-email]', dialog).value.trim(),
              code: $('[data-verify-code]', dialog).value.trim(),
            });
            if (!ok) return toast(data.error || 'Verification failed');
            applyAuthResult(data, base());
            $('[data-close]', dialog)?.click();
          });

          $('[data-auth-login]', dialog).addEventListener('click', async () => {
            const { ok, data } = await post('/api/auth/login-email', {
              email: $('[data-auth-email]', dialog).value.trim(),
              password: $('[data-auth-password]', dialog).value,
              code: $('[data-totp]', dialog).value.trim() || undefined,
            });
            if (!ok) return toast(data.twoFactorRequired ? 'Enter your authenticator code.' : data.error || 'Sign-in failed');
            applyAuthResult(data, base());
            $('[data-close]', dialog)?.click();
          });

          $('[data-magic-send]', dialog).addEventListener('click', async () => {
            const { ok, data } = await post('/api/auth/magic-link', { email: $('[data-magic-email]', dialog).value.trim() });
            if (!ok) return toast(data.error || 'Could not send link');
            const hint = $('[data-auth-hint]', dialog);
            hint.textContent = data.sent ? 'Check your email for the sign-in link.' : `Email delivery is not configured. Open ${data.devLink}`;
            if (data.devLink) {
              const code = $('[data-magic-totp]', dialog).value.trim();
              const res = await fetch(code ? `${data.devLink}?code=${encodeURIComponent(code)}` : data.devLink);
              const result = await res.json();
              if (result.token) { applyAuthResult(result, base()); $('[data-close]', dialog)?.click(); }
            }
          });

          $('[data-phone-send]', dialog).addEventListener('click', async () => {
            const { ok, data } = await post('/api/auth/phone/request', { phone: $('[data-phone-number]', dialog).value.trim() });
            if (!ok) return toast(data.error || 'Could not send code');
            toast(data.sent ? 'Code sent by SMS.' : `SMS not configured. Your code: ${data.devCode}`);
          });

          $('[data-phone-verify]', dialog).addEventListener('click', async () => {
            const { ok, data } = await post('/api/auth/phone/verify', {
              phone: $('[data-phone-number]', dialog).value.trim(),
              code: $('[data-phone-code]', dialog).value.trim(),
              twoFactorCode: $('[data-phone-totp]', dialog).value.trim() || undefined,
              name: $('[data-auth-name]', dialog).value.trim(),
            });
            if (!ok) return toast(data.twoFactorRequired ? 'Enter your authenticator code.' : data.error || 'Verification failed');
            applyAuthResult(data, base());
            $('[data-close]', dialog)?.click();
          });
        },
      }
    );
  }

  async function loginToServer(url, name) {
    const res = await fetch(`${url}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error('Could not connect');
    const data = await res.json();
    applyAuthResult(data, url);
    fetch(`${url}/api/flags`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.flags) ui.flags = d.flags;
    }).catch(() => {});
  }

  function disconnectServer() {
    ui.server.source?.close();
    ui.remoteCursors.clear();
    ui.server = { url: '', token: '', user: null, connected: false, source: null, presence: [] };
    renderCursors();
    try {
      localStorage.removeItem('flowboard.server');
    } catch (err) {
      /* ignore */
    }
    render();
    toast('Disconnected from shared workspace');
  }

  function openConnectDialog() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem('flowboard.server') || '{}');
    } catch (err) {
      /* ignore */
    }
    const defaultUrl = saved.url || (location.protocol === 'file:' ? 'http://localhost:3000' : location.origin);
    openDialog(
      `<h2>Shared workspace</h2>
       <p>Start the optional server with <code>node server.js</code> to collaborate in real time.</p>
       ${ui.server.connected ? `<p class="connected-note">${icon('check')} Connected as ${esc(ui.server.user?.name || '')} · ${esc(ui.server.user?.role || '')}</p>` : ''}
       <div class="field"><label>Server URL</label><input data-server-url value="${esc(defaultUrl)}" placeholder="http://localhost:3000" /></div>
       <div class="field"><label>Your name</label><input data-server-name value="${esc(ui.server.user?.name || saved.user?.name || '')}" placeholder="Your name" /></div>
       <div class="field" data-invite-wrap ${ui.server.user?.role === 'owner' ? '' : 'hidden'}>
         <label>Invite a collaborator</label>
         <div style="display:flex;gap:8px">
           <input data-invite-name placeholder="Name" />
           <select data-invite-role><option value="member">Member</option><option value="viewer">Viewer</option></select>
           <button class="btn sm" data-invite>Invite</button>
         </div>
         <input data-invite-token readonly placeholder="Shareable invite token" style="margin-top:6px" />
       </div>
       <div class="dialog-actions">
         ${ui.server.connected ? '<button class="btn ghost" data-disconnect-server>Disconnect</button>' : ''}
         <button class="btn primary" data-connect-server>Connect / sign in</button>
       </div>`,
      {
        onMount(dialog, close) {
          $('[data-connect-server]', dialog).addEventListener('click', async () => {
            const url = $('[data-server-url]', dialog).value.trim().replace(/\/$/, '');
            const name = $('[data-server-name]', dialog).value.trim();
            if (!name) return $('[data-server-name]', dialog).focus();
            try {
              await loginToServer(url, name);
              close?.();
            } catch (err) {
              toast('Could not connect. Is the server running?');
            }
          });
          $('[data-disconnect-server]', dialog)?.addEventListener('click', () => {
            disconnectServer();
            $('[data-close]', dialog)?.click();
          });
          $('[data-invite]', dialog)?.addEventListener('click', async () => {
            const name = $('[data-invite-name]', dialog).value.trim();
            if (!name) return;
            try {
              const res = await fetch(`${ui.server.url}/api/invite?token=${encodeURIComponent(ui.server.token)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, role: $('[data-invite-role]', dialog).value }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Invite failed');
              $('[data-invite-token]', dialog).value = data.token;
              toast(`Invite created for ${name}`);
            } catch (err) {
              toast(err.message || 'Could not invite');
            }
          });
        },
      }
    );
  }

  /* ------------------------------ focus timer ------------------------------ */
  let focusTimer = null;
  function openFocusTimer(target = {}) {
    let queue = [];
    if (target && target.queue) {
      queue = (state.dock || [])
        .map((id) => findCardById(state, id))
        .filter((item) => item && !item.card.archived);
      if (target.cardId) {
        const start = queue.findIndex((item) => item.card.id === target.cardId);
        if (start > 0) queue = [...queue.slice(start), ...queue.slice(0, start)];
      }
    } else if (target && target.cardId) {
      const found = findCardById(state, target.cardId);
      if (found) queue = [found];
    }
    let queueIndex = 0;
    let card = queue[0]?.card || null;
    let board = queue[0]?.board || null;
    let remaining = 25 * 60;
    let running = false;
    let accumulated = 0; // seconds actually spent focusing
    let logged = false;
    const hasNext = () => queueIndex < queue.length - 1;
    const queueLabel = () => `${queueIndex + 1} of ${queue.length} pinned`;
    const logSession = () => {
      if (!card || logged || accumulated < 30) return 0;
      logged = true;
      const ms = accumulated * 1000;
      const end = Date.now();
      card.time ||= { estimate: 0, entries: [] };
      card.time.entries ||= [];
      card.time.entries.push({ start: end - ms, end });
      card.updatedAt = end;
      logCard(card, `You logged ${fmtDuration(ms)} of focus`, 'clock');
      logActivity(board, `You focused on “${card.title}” for ${fmtDuration(ms)}`, 'clock', '', card.id);
      save();
      render();
      return ms;
    };
    openDialog(
      `<h2>Focus timer</h2>
       <p data-focus-sub></p>
       <div class="timer-display" data-timer-clock>25:00</div>
       <p class="focus-card-meta" data-focus-meta hidden></p>
       <p class="focus-queue" data-focus-queue ${queue.length > 1 ? '' : 'hidden'}>${icon('target')}<span data-focus-queue-label>${esc(queueLabel())}</span></p>
       <div class="dialog-actions">
         <button class="btn primary" data-timer-toggle>Start</button>
         <button class="btn ghost" data-timer-reset>Reset</button>
         <button class="btn ghost" data-timer-next ${queue.length > 1 ? '' : 'hidden'}>Next pinned</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          const clock = $('[data-timer-clock]', dialog);
          const toggle = $('[data-timer-toggle]', dialog);
          const next = $('[data-timer-next]', dialog);
          const sub = $('[data-focus-sub]', dialog);
          const meta = $('[data-focus-meta]', dialog);
          const queueEl = $('[data-focus-queue]', dialog);
          const queueText = $('[data-focus-queue-label]', dialog);
          const paint = () => {
            clock.textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
          };
          const paintTarget = () => {
            if (sub) {
              sub.innerHTML = card
                ? `A 25-minute session on <strong>${esc(card.title)}</strong>. Time is logged to the card when the session ends.`
                : "A 25-minute pomodoro. Pair it with a card's time tracker.";
            }
            if (meta) {
              meta.hidden = !card;
              if (card) {
                meta.innerHTML = `${icon('clock')} <span data-focus-total>${fmtDuration(cardTimeTotal(card))}</span> tracked${card.time?.estimate ? ` · ${card.time.estimate}h estimate` : ''}`;
              }
            }
            if (queueEl) queueEl.hidden = queue.length <= 1;
            if (queueText) queueText.textContent = queueLabel();
            if (next) next.hidden = !hasNext();
          };
          const paintTotal = () => {
            const total = $('[data-focus-total]', dialog);
            if (total && card) total.textContent = fmtDuration(cardTimeTotal(card));
          };
          const stop = () => {
            if (focusTimer) clearInterval(focusTimer);
            focusTimer = null;
            running = false;
            toggle.textContent = 'Start';
          };
          const advance = () => {
            if (!hasNext()) return false;
            queueIndex++;
            card = queue[queueIndex].card;
            board = queue[queueIndex].board;
            remaining = 25 * 60;
            accumulated = 0;
            logged = false;
            paint();
            paintTarget();
            return true;
          };
          paintTarget();
          toggle.addEventListener('click', () => {
            if (running) return stop();
            running = true;
            toggle.textContent = 'Pause';
            focusTimer = setInterval(() => {
              remaining--;
              accumulated++;
              paint();
              if (remaining <= 0) {
                stop();
                const ms = logSession();
                if (hasNext()) {
                  advance();
                  toast(ms ? `Logged ${fmtDuration(ms)} — next up: “${card.title}”` : `Next up: “${card.title}”`);
                } else {
                  paintTotal();
                  if (ms) toast(`Focus session complete — logged ${fmtDuration(ms)}${card ? ` to “${card.title}”` : ''}`);
                  else toast('Focus session complete');
                  if (!card) {
                    const active = activeBoard();
                    if (active) logActivity(active, 'You completed a 25-minute focus session', 'clock');
                    save();
                  }
                }
              }
            }, 1000);
          });
          $('[data-timer-reset]', dialog).addEventListener('click', () => {
            stop();
            remaining = 25 * 60;
            accumulated = 0;
            logged = false;
            paint();
          });
          next?.addEventListener('click', () => {
            stop();
            const ms = logSession();
            if (advance()) toast(ms ? `Logged ${fmtDuration(ms)} — next up: “${card.title}”` : `Next up: “${card.title}”`);
          });
          // Log any focus time when the dialog closes, then stop the interval.
          backdropObserver(dialog, () => {
            stop();
            const ms = logSession();
            if (ms) toast(`Logged ${fmtDuration(ms)}${card ? ` to “${card.title}”` : ''}`);
          });
        },
      }
    );
  }

  function backdropObserver(dialog, callback) {
    const root = dialog.parentElement;
    if (!root || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      if (!dialog.isConnected) {
        observer.disconnect();
        callback();
      }
    });
    observer.observe(root, { childList: true });
  }

  /* ------------------------------ goals ------------------------------ */
  function openGoalsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.goals)) board.goals = [];
    const allCards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const progress = (goal) => {
      const cards = allCards.filter((c) => (goal.cardIds || []).includes(c.id));
      const items = cards.reduce((n, c) => n + (c.checklist?.length || 0), 0);
      const done = cards.reduce((n, c) => n + (c.checklist || []).filter((i) => i.done).length, 0);
      return { cards: cards.length, items, done, pct: items ? Math.round((done / items) * 100) : 0 };
    };
    openDialog(
      `<h2>Goals & OKRs</h2>
       <p>Link cards to goals and track checklist rollup progress.</p>
       <div class="template-list" data-goal-list></div>
       <div class="field"><label for="goalTitle">Goal</label><input id="goalTitle" data-goal-title placeholder="e.g. Ship v2 by Q4" maxlength="80" /></div>
       <div class="field"><label for="goalTarget">Target</label><input id="goalTarget" data-goal-target placeholder="e.g. 100% rollout" maxlength="60" /></div>
       <div class="field"><label>Link cards</label><div class="goal-cards">${allCards.map((c) => `<label class="check-row"><input type="checkbox" data-goal-card="${c.id}" /><span>${esc(c.title)}</span></label>`).join('')}</div></div>
       <div class="dialog-actions"><button class="btn ghost" data-add-goal>${icon('plus')} Add goal</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const host = $('[data-goal-list]', dialog);
          const paint = () => {
            host.innerHTML =
              board.goals.map((g) => {
                const p = progress(g);
                return `<div class="template-row">${icon('star')}<span class="grow"><strong>${esc(g.title)}</strong><small>${esc(g.target || '')} · ${p.cards} cards · ${p.done}/${p.items}</small><span class="workload-bar"><i style="width:${p.pct}%"></i></span></span><span class="muted-count">${p.pct}%</span>
                  <button class="btn danger sm" data-delete-goal="${g.id}" aria-label="Delete ${esc(g.title)}">${icon('trash')}</button></div>`;
              }).join('') || '<p class="empty-note">No goals yet.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const del = e.target.closest('[data-delete-goal]');
            if (!del) return;
            board.goals = board.goals.filter((g) => g.id !== del.dataset.deleteGoal);
            save('Goal deleted');
            render();
            paint();
          });
          $('[data-add-goal]', dialog).addEventListener('click', () => {
            const title = $('[data-goal-title]', dialog).value.trim();
            if (!title) return $('[data-goal-title]', dialog).focus();
            board.goals.push({
              id: uid('goal'), title,
              target: $('[data-goal-target]', dialog).value.trim(),
              cardIds: $$('[data-goal-card]:checked', dialog).map((i) => i.dataset.goalCard),
            });
            save('Goal created');
            render();
            $('[data-goal-title]', dialog).value = '';
            paint();
          });
        },
      }
    );
  }

  /* ------------------------------ sprints ------------------------------ */
  function openSprintsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.sprints)) board.sprints = [];
    const activeSprint = board.sprints.find((s) => s.active);
    const burndown = activeSprint && typeof sprintBurndown === 'function' ? sprintBurndown(board, activeSprint) : null;
    openDialog(
      `<h2>Sprints</h2>
       <p>${activeSprint ? `Active: <strong>${esc(activeSprint.title)}</strong>` : 'No active sprint.'}</p>
       ${burndown ? `${svgLineChart([{ name: 'Remaining', values: burndown.points.map((point) => point.remaining), color: '#5b5bd6', area: true }, { name: 'Ideal', values: burndown.points.map((point) => point.ideal), color: '#94a3b8', dashed: true }], burndown.points.map((point) => point.label), { area: true, label: 'Sprint burndown' })}<div class="dialog-actions" style="justify-content:flex-start"><button class="btn ghost sm" data-sprint-export>${icon('download')} Export burndown</button></div>` : ''}
       <div class="template-list" data-sprint-list></div>
       <div class="field"><label for="sprintTitle">Title</label><input id="sprintTitle" data-sprint-title placeholder="e.g. Sprint 14" maxlength="50" /></div>
       <div class="field"><label for="sprintStart">Start</label><input id="sprintStart" type="date" data-sprint-start value="${toISODate(Date.now())}" /></div>
       <div class="field"><label for="sprintEnd">End</label><input id="sprintEnd" type="date" data-sprint-end value="${toISODate(Date.now() + 14 * DAY)}" /></div>
       <div class="field"><label for="sprintGoal">Goal</label><input id="sprintGoal" data-sprint-goal placeholder="What should ship?" maxlength="120" /></div>
       <div class="dialog-actions"><button class="btn ghost" data-add-sprint>${icon('plus')} Add sprint</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const host = $('[data-sprint-list]', dialog);
          $('[data-sprint-export]', dialog)?.addEventListener('click', () => {
            exportChartPng($('.flow-chart', dialog), 'flowboard-burndown.png');
          });
          const paint = () => {
            host.innerHTML =
              board.sprints
                .map((s) => {
                  const cards = board.lists.flatMap((l) => l.cards).filter((c) => c.sprintId === s.id && !c.archived);
                  const done = cards.filter((c) => /done|complete|published/i.test(board.lists.find((l) => l.cards.includes(c))?.title || '')).length;
                  return `<div class="template-row">${icon('activity')}<span class="grow"><strong>${s.active ? '★ ' : ''}${esc(s.title)}</strong><small>${esc(toISODate(s.start))} → ${esc(toISODate(s.end))} · ${done}/${cards.length} done${s.goal ? ` · ${esc(s.goal)}` : ''}</small></span>
                    <button class="btn sm" data-activate-sprint="${s.id}">${s.active ? 'Active' : 'Activate'}</button>
                    <button class="btn danger sm" data-delete-sprint="${s.id}" aria-label="Delete ${esc(s.title)}">${icon('trash')}</button></div>`;
                })
                .join('') || '<p class="empty-note">No sprints yet.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const act = e.target.closest('[data-activate-sprint]');
            const del = e.target.closest('[data-delete-sprint]');
            if (act) {
              board.sprints.forEach((s) => (s.active = s.id === act.dataset.activateSprint));
              save('Sprint activated');
              render();
              paint();
            } else if (del) {
              board.sprints = board.sprints.filter((s) => s.id !== del.dataset.deleteSprint);
              board.lists.forEach((l) => l.cards.forEach((c) => { if (c.sprintId === del.dataset.deleteSprint) c.sprintId = null; }));
              save('Sprint deleted');
              render();
              paint();
            }
          });
          $('[data-add-sprint]', dialog).addEventListener('click', () => {
            const title = $('[data-sprint-title]', dialog).value.trim();
            if (!title) return $('[data-sprint-title]', dialog).focus();
            board.sprints.push({
              id: uid('sprint'), title,
              start: new Date(`${$('[data-sprint-start]', dialog).value}T09:00:00`).getTime(),
              end: new Date(`${$('[data-sprint-end]', dialog).value}T18:00:00`).getTime(),
              goal: $('[data-sprint-goal]', dialog).value.trim(),
              active: board.sprints.length === 0,
            });
            save('Sprint created');
            render();
            $('[data-sprint-title]', dialog).value = '';
            paint();
          });
        },
      }
    );
  }

  /* ------------------------------ bulk palette ------------------------------ */
  function openBulkPalette() {
    const cards = selectedCards();
    if (!cards.length) return toast('Select some cards first.');
    const board = activeBoard();
    openDialog(
      `<h2>Bulk operations</h2>
       <p>${cards.length} card${cards.length === 1 ? '' : 's'} selected.</p>
       <div class="field"><label>Move to list</label><select data-bulk-list>${visibleLists(board).map((l) => `<option value="${l.id}">${esc(l.title)}</option>`).join('')}</select><button class="btn sm" data-bulk-do="move">Move</button></div>
       <div class="field"><label>Add label</label><select data-bulk-label>${board.labels.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select><button class="btn sm" data-bulk-do="label">Apply</button></div>
       <div class="field"><label>Assign to</label><select data-bulk-assign>${board.members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select><button class="btn sm" data-bulk-do="assign">Assign</button></div>
       <div class="field"><label>Estimate (hours)</label><input type="number" data-bulk-points value="1" min="0" /><button class="btn sm" data-bulk-do="estimate">Set</button></div>
       <div class="dialog-actions"><button class="btn danger" data-bulk-do="archive">Archive selected</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $$('[data-bulk-do]', dialog).forEach((btn) => btn.addEventListener('click', () => {
            const action = btn.dataset.bulkDo;
            cards.forEach(({ card, list }) => {
              if (action === 'move') {
                const target = board.lists.find((l) => l.id === $('[data-bulk-list]', dialog).value);
                if (target && target !== list) {
                  list.cards = list.cards.filter((c) => c.id !== card.id);
                  target.cards.push(card);
                  logCard(card, `Bulk moved to ${target.title}`, 'move');
                }
              } else if (action === 'label') {
                const id = $('[data-bulk-label]', dialog).value;
                if (!card.labels.includes(id)) card.labels.push(id);
              } else if (action === 'assign') {
                card.assignee = $('[data-bulk-assign]', dialog).value;
                if (!card.members.includes(card.assignee)) card.members.push(card.assignee);
              } else if (action === 'estimate') {
                card.time ||= { estimate: 0, entries: [] };
                card.time.estimate = Number($('[data-bulk-points]', dialog).value) || 0;
              } else if (action === 'archive') {
                card.archived = true;
              }
            });
            save(`Bulk ${action} applied`);
            ui.selection.clear();
            render();
            $('[data-close]', dialog)?.click();
            toast(`Applied to ${cards.length} cards`);
          }));
        },
      }
    );
  }

  /* ------------------------------ incident mode ------------------------------ */
  function openIncidentDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    board.incident ||= { active: false, severity: 'SEV-3', timeline: [] };
    openDialog(
      `<h2>Incident mode</h2>
       <p>${board.incident.active ? `Active — ${esc(board.incident.severity)}` : 'Not active.'}</p>
       <div class="field"><label>Severity</label><select data-incident-severity>
         ${['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4'].map((s) => `<option ${board.incident.severity === s ? 'selected' : ''}>${s}</option>`).join('')}
       </select></div>
       <div class="field"><label>Timeline note</label><input data-incident-note placeholder="What happened?" /></div>
       <div class="template-list">${board.incident.timeline.slice().reverse().slice(0, 12).map((e) => `<div class="template-row">${icon('clock')}<span class="grow"><small>${esc(e.text)} · ${timeAgo(e.ts)}</small></span></div>`).join('') || '<p class="empty-note">No timeline entries.</p>'}</div>
       <div class="dialog-actions"><button class="btn ghost" data-incident-toggle>${board.incident.active ? 'Resolve incident' : 'Declare incident'}</button><button class="btn primary" data-add-incident-note>Add note</button></div>`,
      {
        onMount(dialog) {
          const refresh = () => { $('[data-close]', dialog)?.click(); openIncidentDialog(board); };
          $('[data-incident-toggle]', dialog).addEventListener('click', () => {
            board.incident.active = !board.incident.active;
            board.incident.severity = $('[data-incident-severity]', dialog).value;
            board.incident.timeline.push({ ts: Date.now(), text: board.incident.active ? `Incident declared ${board.incident.severity}` : 'Incident resolved' });
            logActivity(board, board.incident.active ? `Incident declared ${board.incident.severity}` : 'Incident resolved', 'alert');
            save('Incident updated');
            render();
            refresh();
          });
          $('[data-add-incident-note]', dialog).addEventListener('click', () => {
            const text = $('[data-incident-note]', dialog).value.trim();
            if (!text) return;
            board.incident.timeline.push({ ts: Date.now(), text });
            save('Incident note added');
            refresh();
          });
        },
      }
    );
  }

  /* ------------------------------ approval chains ------------------------------ */
  function openApprovalChainDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    board.approvalChain ||= [];
    openDialog(
      `<h2>Approval chain</h2>
       <p>Approvals must happen in the order shown.</p>
       <div class="template-list">${board.approvalChain.map((id, i) => {
         const m = board.members.find((x) => x.id === id);
         return m ? `<div class="template-row">${icon('check')}<span class="grow"><strong>${i + 1}. ${esc(m.name)}</strong></span><button class="btn danger sm" data-remove-approver="${i}">${icon('x')}</button></div>` : '';
       }).join('') || '<p class="empty-note">No chain set — any member can approve.</p>'}</div>
       <div class="field"><label>Add approver</label><select data-add-approver>${board.members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></div>
       <div class="dialog-actions"><button class="btn ghost" data-add-approver-btn>Add</button><button class="btn ghost" data-clear-chain>Clear chain</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const refresh = () => { $('[data-close]', dialog)?.click(); openApprovalChainDialog(board); };
          $('[data-add-approver-btn]', dialog).addEventListener('click', () => {
            const id = $('[data-add-approver]', dialog).value;
            if (!board.approvalChain.includes(id)) board.approvalChain.push(id);
            save('Approval chain updated');
            refresh();
          });
          $$('[data-remove-approver]', dialog).forEach((b) => b.addEventListener('click', () => {
            board.approvalChain.splice(Number(b.dataset.removeApprover), 1);
            save('Approval chain updated');
            refresh();
          }));
          $('[data-clear-chain]', dialog)?.addEventListener('click', () => {
            board.approvalChain = [];
            save('Approval chain cleared');
            refresh();
          });
        },
      }
    );
  }

  /* ------------------------------ gamification ------------------------------ */
  function openLeaderboardDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    board.gamification ||= { enabled: true, pointsPerCard: 10 };
    const perMember = board.members.map((m) => {
      const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived && (c.assignee === m.id || c.members.includes(m.id)));
      const done = cards.filter((c) => (c.activity || []).some((a) => /done|complete/i.test(a.text)));
      return { member: m, done: done.length, points: done.reduce((n, c) => n + (c.points || board.gamification.pointsPerCard), 0) };
    }).sort((a, b) => b.points - a.points);
    openDialog(
      `<h2>Leaderboard</h2>
       <p>Points from completed cards assigned to each member.</p>
       <div class="template-list">${perMember.map((r, i) => `<div class="template-row"><span class="muted-count">#${i + 1}</span>${avatar(r.member, 28)}<span class="grow"><strong>${esc(r.member.name)}</strong><small>${r.done} completed</small></span><span class="muted-count">${r.points} pts</span></div>`).join('')}</div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
    );
  }

  /* ------------------------------ collaboration 2.0 ------------------------------ */
  let rtc = null;

  function rtcTransportLive() {
    return ui.server.connected || (typeof supabaseRealtimeLive === 'function' && supabaseRealtimeLive());
  }

  async function sendRtcSignal(boardId, type, payload, target = null) {
    if (typeof supabaseBroadcastHuddle === 'function' && supabaseBroadcastHuddle(boardId, type, payload, target)) return;
    if (!ui.server.connected) return;
    await fetch(`${ui.server.url}/api/rtc/signal?token=${encodeURIComponent(ui.server.token)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boardId, type, payload, target }),
    }).catch(() => {});
  }

  function rtcPeerId(data) {
    return data.from || data.clientId || data.peerId || '';
  }

  function rtcTargeted(data) {
    return !data.target || !rtc?.selfId || data.target === rtc.selfId;
  }

  function updateHuddleStatus() {
    if (!rtc?.statusEl) return;
    const count = rtc.peers?.size || 0;
    rtc.statusEl.textContent = count ? `${count} peer${count === 1 ? '' : 's'} connected.` : 'Waiting for peers…';
  }

  function removeRtcPeer(peerId) {
    if (!rtc?.peers?.has(peerId)) return;
    const peer = rtc.peers.get(peerId);
    try { peer.pc.close(); } catch (err) { /* ignore */ }
    peer.tile?.remove();
    rtc.peers.delete(peerId);
    updateHuddleStatus();
  }

  function ensureRtcPeer(peerId, name) {
    if (!rtc?.peers || !rtc.dialog || !peerId) return null;
    let peer = rtc.peers.get(peerId);
    if (peer) {
      if (name) peer.name = name;
      return peer;
    }
    const grid = $('[data-remote-grid]', rtc.dialog);
    if (!grid) return null;
    const tile = document.createElement('div');
    tile.className = 'huddle-tile';
    tile.innerHTML = `<video autoplay playsinline></video><span>${esc(name || 'Peer')}</span>`;
    grid.appendChild(tile);
    const video = $('video', tile);
    peer = { pc: null, video, tile, name: name || 'Peer', pendingIce: [] };
    rtc.peers.set(peerId, peer);
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    peer.pc = pc;
    rtc.stream?.getTracks().forEach((track) => pc.addTrack(track, rtc.stream));
    pc.onicecandidate = (event) => {
      if (event.candidate) sendRtcSignal(rtc.boardId, 'ice', event.candidate, peerId);
    };
    pc.ontrack = (event) => {
      video.srcObject = event.streams[0] || new MediaStream([event.track]);
      updateHuddleStatus();
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) removeRtcPeer(peerId);
      else if (pc.connectionState === 'connected') updateHuddleStatus();
    };
    return peer;
  }

  async function handleRtcSignal(data) {
    if (!rtc || !rtc.peers || data.boardId !== rtc.boardId || !rtcTargeted(data)) return;
    const peerId = rtcPeerId(data);
    if (!peerId || peerId === rtc.selfId) return;
    const peer = ensureRtcPeer(peerId, data.name);
    if (!peer) return;
    try {
      if (data.type === 'join') {
        // The earlier participant offers; this avoids both sides negotiating at once.
        const joinedAt = Number(data.payload?.joinedAt) || 0;
        const tie = String(rtc.selfId) < String(peerId);
        if (rtc.joinedAt > joinedAt || (rtc.joinedAt === joinedAt && !tie)) return;
        const offer = await peer.pc.createOffer();
        await peer.pc.setLocalDescription(offer);
        await sendRtcSignal(rtc.boardId, 'offer', offer, peerId);
      } else if (data.type === 'offer') {
        await peer.pc.setRemoteDescription(data.payload);
        peer.pendingIce.splice(0).forEach((candidate) => peer.pc.addIceCandidate(candidate).catch(() => {}));
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        await sendRtcSignal(rtc.boardId, 'answer', answer, peerId);
      } else if (data.type === 'answer') {
        if (peer.pc.signalingState === 'have-local-offer') await peer.pc.setRemoteDescription(data.payload);
        peer.pendingIce.splice(0).forEach((candidate) => peer.pc.addIceCandidate(candidate).catch(() => {}));
      } else if (data.type === 'ice' && data.payload) {
        if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.payload);
        else peer.pendingIce.push(data.payload);
      } else if (data.type === 'leave') {
        removeRtcPeer(peerId);
      }
    } catch (err) {
      toast('Could not complete the peer connection.');
    }
  }

  function stopHuddle() {
    if (!rtc) return;
    try { sendRtcSignal(rtc.boardId, 'leave', {}); } catch (err) { /* ignore */ }
    rtc.stream?.getTracks().forEach((track) => track.stop());
    rtc.peers?.forEach((peer) => {
      try { peer.pc.close(); } catch (err) { /* ignore */ }
    });
    rtc = null;
  }

  function openHuddleDialog(board) {
    if (!rtcTransportLive()) return toast('Connect Supabase or the shared workspace to huddle.');
    if (ui.server.connected) postCollab('focus', '');
    openDialog(
      `<h2>Board huddle</h2>
       <p>Live audio/video with peers on ${esc(board.title)}.</p>
       <div class="huddle-videos"><video data-local autoplay muted playsinline></video><div class="huddle-remote-grid" data-remote-grid></div></div>
       <p class="empty-note" data-huddle-status>Join to start a peer connection.</p>
       <div class="dialog-actions"><button class="btn primary" data-join-huddle>Join huddle</button><button class="btn ghost" data-mic>Mute mic</button><button class="btn ghost" data-cam>Camera off</button><button class="btn danger" data-leave-huddle>Leave</button></div>`,
      {
        onMount(dialog, close) {
          const local = $('[data-local]', dialog);
          const status = $('[data-huddle-status]', dialog);
          $('[data-join-huddle]', dialog).addEventListener('click', async () => {
            try {
              if (!navigator.mediaDevices?.getUserMedia) return toast('Media devices are unavailable.');
              if (!window.RTCPeerConnection) return toast('WebRTC is unavailable here.');
              const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
              local.srcObject = stream;
              const selfId = (typeof supabaseRealtimeLive === 'function' && supabaseRealtimeLive())
                ? supabaseClientId
                : (ui.server.connected ? ui.server.token : uid('peer'));
              rtc = {
                stream,
                boardId: board.id,
                selfId,
                joinedAt: Date.now(),
                peers: new Map(),
                dialog,
                statusEl: status,
              };
              status.textContent = 'Waiting for peers…';
              await sendRtcSignal(board.id, 'join', { joinedAt: rtc.joinedAt });
            } catch (err) {
              toast('Could not start the huddle.');
            }
          });
          $('[data-mic]', dialog).addEventListener('click', (e) => {
            const track = rtc?.stream?.getAudioTracks()[0];
            if (!track) return;
            track.enabled = !track.enabled;
            e.target.textContent = track.enabled ? 'Mute mic' : 'Unmute mic';
          });
          $('[data-cam]', dialog).addEventListener('click', (e) => {
            const track = rtc?.stream?.getVideoTracks()[0];
            if (!track) return;
            track.enabled = !track.enabled;
            e.target.textContent = track.enabled ? 'Camera off' : 'Camera on';
          });
          $('[data-leave-huddle]', dialog).addEventListener('click', () => {
            stopHuddle();
            close();
          });
        },
        onClose() {
          stopHuddle();
        },
      }
    );
  }

  function openStandupDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.standups)) board.standups = [];
    openDialog(
      `<h2>Async standup</h2>
       <p>Share what you did, what's next, and what's blocked.</p>
       <div class="field"><label>Done</label><textarea data-standup-done rows="2"></textarea></div>
       <div class="field"><label>Next</label><textarea data-standup-next rows="2"></textarea></div>
       <div class="field"><label>Blockers</label><textarea data-standup-blocked rows="2"></textarea></div>
       <div class="field"><label>History</label><div class="template-list">${board.standups.slice(-10).reverse().map((s) => `<div class="template-row"><span class="grow"><strong>${esc(s.author)} · ${esc(fmtDue(s.ts))}</strong><small>${esc(s.done)} · ${esc(s.next)}${s.blocked ? ` · blocked: ${esc(s.blocked)}` : ''}</small></span></div>`).join('') || '<span class="empty-note">No standups yet.</span>'}</div></div>
       <div class="dialog-actions"><button class="btn ghost" data-voice-status>${icon('message')} Speak</button><button class="btn ghost" data-summarize-standup>${icon('activity')} AI digest</button><button class="btn primary" data-post-standup>Post standup</button></div>`,
      {
        onMount(dialog) {
          $('[data-voice-status]', dialog).addEventListener('click', () => {
            const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SR) return toast('Voice input is not supported here.');
            const recognition = new SR();
            recognition.lang = navigator.language || 'en-US';
            recognition.onresult = (e) => {
              const text = e.results[0][0].transcript;
              $('[data-standup-done]', dialog).value = text;
            };
            recognition.onerror = () => toast('Could not hear you.');
            recognition.start();
            toast('Listening… speak your update.');
          });
          $('[data-summarize-standup]', dialog).addEventListener('click', async () => {
            const recent = board.standups.slice(-5);
            const source = recent.map((s) => `${s.author}: done ${s.done}; next ${s.next}; blocked ${s.blocked || 'none'}`).join('\n');
            const summary = await aiComplete(`Summarize these standups into a short team status update:\n${source}`) || `Standup summary: ${recent.length} updates. Blockers: ${recent.filter((s) => s.blocked).map((s) => s.blocked).join('; ') || 'none'}.`;
            const list = visibleLists(board)[0];
            if (!list) return toast('Add a list first.');
            const now = Date.now();
            list.cards.push({
              id: uid('c'), title: 'Standup digest', desc: summary, labels: [], due: null, dueDone: false, members: [],
              checklist: [], comments: [], attachments: [], activity: [], fieldValues: {}, time: { estimate: 0, entries: [] },
              links: [], votes: [], reactions: {}, approvals: [], parentId: null, sprintId: null, snoozedUntil: null,
              crdt: null, cover: null, createdAt: now, updatedAt: now,
            });
            save('Standup digest created');
            render();
            toast('Digest created as a card');
          });
          $('[data-post-standup]', dialog).addEventListener('click', () => {
            board.standups.push({
              id: uid('standup'), ts: Date.now(), author: ui.server.user?.name || 'You',
              done: $('[data-standup-done]', dialog).value.trim(),
              next: $('[data-standup-next]', dialog).value.trim(),
              blocked: $('[data-standup-blocked]', dialog).value.trim(),
            });
            logActivity(board, 'You posted an async standup', 'message');
            save('Standup posted');
            $('[data-close]', dialog)?.click();
            toast('Standup posted');
          });
        },
      }
    );
  }

  function openWhiteboardDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    board.whiteboard ||= {};
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived).slice(0, 60);
    cards.forEach((c, i) => {
      if (!board.whiteboard[c.id]) board.whiteboard[c.id] = { x: 20 + (i % 5) * 190, y: 20 + Math.floor(i / 5) * 110 };
    });
    const lines = cards.flatMap((c) => (c.links || []).filter((id) => cards.some((x) => x.id === id)).map((id) => {
      const a = board.whiteboard[c.id];
      const b = board.whiteboard[id];
      return `<line x1="${a.x + 80}" y1="${a.y + 25}" x2="${b.x + 80}" y2="${b.y + 25}" stroke="#a855f7" stroke-width="2" />`;
    })).join('');
    openDialog(
      `<h2>Whiteboard</h2>
       <p>Drag cards to arrange them; links show as connectors.</p>
       <div class="whiteboard" data-whiteboard>
         <svg class="wb-lines">${lines}</svg>
         ${cards.map((c) => `<div class="wb-card" data-wb-card="${c.id}" style="left:${board.whiteboard[c.id].x}px;top:${board.whiteboard[c.id].y}px">${esc(c.title)}</div>`).join('')}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const surface = $('[data-whiteboard]', dialog);
          let dragging = null;
          surface.addEventListener('pointerdown', (e) => {
            const card = e.target.closest('[data-wb-card]');
            if (!card) return;
            const pos = board.whiteboard[card.dataset.wbCard];
            dragging = { card, pos, dx: e.clientX - surface.getBoundingClientRect().left - pos.x, dy: e.clientY - surface.getBoundingClientRect().top - pos.y };
            card.setPointerCapture(e.pointerId);
          });
          surface.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const r = surface.getBoundingClientRect();
            dragging.pos.x = Math.max(0, e.clientX - r.left - dragging.dx);
            dragging.pos.y = Math.max(0, e.clientY - r.top - dragging.dy);
            dragging.card.style.left = `${dragging.pos.x}px`;
            dragging.card.style.top = `${dragging.pos.y}px`;
          });
          surface.addEventListener('pointerup', () => {
            if (!dragging) return;
            save('Whiteboard updated');
            dragging = null;
          });
        },
      }
    );
  }

  function openApprovalInbox(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const pending = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived && board.approvalRequired && !(c.approvals || []).length);
    const unresolved = board.lists.flatMap((l) => l.cards).flatMap((c) => c.comments.filter((x) => !x.resolved).map((x) => ({ card: c, comment: x })));
    openDialog(
      `<h2>Approval inbox</h2>
       <p>Everything waiting on a decision.</p>
       <div class="popover-title">Needs approval <span class="muted-count">${pending.length}</span></div>
       <div class="template-list">${pending.map((c) => `<div class="template-row">${icon('check')}<span class="grow"><strong>${esc(c.title)}</strong></span><button class="btn sm" data-approve-card="${c.id}">Approve</button></div>`).join('') || '<span class="empty-note">All caught up.</span>'}</div>
       <div class="popover-title" style="padding-top:10px">Unresolved comments <span class="muted-count">${unresolved.length}</span></div>
       <div class="template-list">${unresolved.slice(0, 20).map(({ card, comment }) => `<div class="template-row">${icon('message')}<span class="grow"><strong>${esc(card.title)}</strong><small>${esc(comment.text.slice(0, 100))}</small></span><button class="btn sm" data-resolve-inbox="${card.id}|${comment.id}">Resolve</button></div>`).join('') || '<span class="empty-note">No unresolved comments.</span>'}</div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $$('[data-approve-card]', dialog).forEach((b) => b.addEventListener('click', () => {
            const c = board.lists.flatMap((l) => l.cards).find((x) => x.id === b.dataset.approveCard);
            if (!c) return;
            c.approvals = [ui.server.user?.id || 'm_you'];
            logCard(c, 'Approved from the inbox', 'check');
            save('Card approved');
            b.closest('.template-row')?.remove();
          }));
          $$('[data-resolve-inbox]', dialog).forEach((b) => b.addEventListener('click', () => {
            const [cardId, commentId] = b.dataset.resolveInbox.split('|');
            const c = board.lists.flatMap((l) => l.cards).find((x) => x.id === cardId);
            const comment = c?.comments.find((x) => x.id === commentId);
            if (!comment) return;
            comment.resolved = true;
            logCard(c, 'A comment was resolved from the inbox', 'check');
            save('Comment resolved');
            b.closest('.template-row')?.remove();
          }));
        },
      }
    );
  }

  /* ------------------------------ polls ------------------------------ */
  function openPollsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    board.polls ||= [];
    const me = ui.server.user?.id || 'm_you';
    openDialog(
      `<h2>Polls & decisions</h2>
       <div class="template-list">${board.polls.map((p) => {
         const total = Object.keys(p.votes || {}).length;
         return `<div class="template-row">${icon('activity')}<span class="grow"><strong>${esc(p.question)}</strong><small>${p.options.map((o, i) => `${esc(o)}: ${Object.values(p.votes || {}).filter((v) => v === i).length}`).join(' · ')} · ${total} votes</small></span>
           <select data-poll-option="${p.id}">${p.options.map((o, i) => `<option value="${i}" ${p.votes?.[me] === i ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
           <button class="btn sm" data-vote-poll="${p.id}">Vote</button></div>`;
       }).join('') || '<p class="empty-note">No polls yet.</p>'}</div>
       <div class="field"><label>Question</label><input data-poll-question placeholder="Which approach should we ship?" /></div>
       <div class="field"><label>Options (one per line)</label><textarea data-poll-options rows="3" placeholder="Option A&#10;Option B"></textarea></div>
       <div class="dialog-actions"><button class="btn ghost" data-add-poll>Create poll</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $('[data-add-poll]', dialog).addEventListener('click', () => {
            const question = $('[data-poll-question]', dialog).value.trim();
            const options = $('[data-poll-options]', dialog).value.split('\n').map((s) => s.trim()).filter(Boolean);
            if (!question || options.length < 2) return toast('A question and two options are required.');
            board.polls.push({ id: uid('poll'), question, options, votes: {} });
            logActivity(board, `You created a poll: ${question}`, 'activity');
            save('Poll created');
            $('[data-close]', dialog)?.click();
            openPollsDialog(board);
          });
          $$('[data-vote-poll]', dialog).forEach((b) => b.addEventListener('click', () => {
            const poll = board.polls.find((p) => p.id === b.dataset.votePoll);
            if (!poll) return;
            poll.votes ||= {};
            poll.votes[me] = Number($(`[data-poll-option="${poll.id}"]`, dialog).value);
            save('Vote recorded');
            $('[data-close]', dialog)?.click();
            openPollsDialog(board);
          }));
        },
      }
    );
  }

  /* ------------------------------ reports & alerts ------------------------------ */
  function openReportsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    board.reportSubscriptions ||= [];
    const anomalies = detectAnomalies(board);
    openDialog(
      `<h2>Reports & alerts</h2>
       <p>Subscriptions deliver board reports to WhatsApp or email.</p>
       <div class="template-list">${board.reportSubscriptions.map((s) => `<div class="template-row">${icon('activity')}<span class="grow"><strong>${esc(s.name)}</strong><small>${esc(s.channel)} · ${esc(s.text)}</small></span><button class="btn sm" data-send-report="${s.id}">Send</button><button class="btn danger sm" data-delete-report="${s.id}">${icon('trash')}</button></div>`).join('') || '<p class="empty-note">No subscriptions yet.</p>'}</div>
       <div class="field"><label>Name</label><input data-report-name placeholder="e.g. Weekly risk digest" /></div>
       <div class="field"><label>Query</label><input data-report-query placeholder="overdue cards" /></div>
       <div class="field"><label>Channel</label><select data-report-channel><option value="whatsapp">WhatsApp</option><option value="email">Email</option></select></div>
       <div class="dialog-actions"><button class="btn ghost" data-add-report>Subscribe</button><button class="btn ghost" data-warehouse-export>${icon('download')} Warehouse CSV</button><button class="btn primary" data-close>Done</button></div>
       <div class="popover-title" style="padding:10px 0 4px">Anomalies <span class="muted-count">${anomalies.length}</span></div>
       <div class="template-list">${anomalies.length ? anomalies.map((a) => `<div class="template-row">${icon('alert')}<span class="grow"><small>${esc(a)}</small></span></div>`).join('') : '<p class="empty-note">Nothing unusual.</p>'}</div>`,
      {
        onMount(dialog) {
          $('[data-add-report]', dialog).addEventListener('click', () => {
            const name = $('[data-report-name]', dialog).value.trim();
            const text = $('[data-report-query]', dialog).value.trim();
            if (!name || !text) return toast('Name and query are required.');
            board.reportSubscriptions.push({ id: uid('report'), name, text, channel: $('[data-report-channel]', dialog).value });
            save('Report subscription added');
            $('[data-close]', dialog)?.click();
            openReportsDialog(board);
          });
          $$('[data-delete-report]', dialog).forEach((b) => b.addEventListener('click', () => {
            board.reportSubscriptions = board.reportSubscriptions.filter((s) => s.id !== b.dataset.deleteReport);
            save('Report subscription removed');
            $('[data-close]', dialog)?.click();
            openReportsDialog(board);
          }));
          $$('[data-send-report]', dialog).forEach((b) => b.addEventListener('click', async () => {
            const sub = board.reportSubscriptions.find((s) => s.id === b.dataset.sendReport);
            if (!sub || !ui.server.connected) return toast('Connect to the server first.');
            const cards = queryBoard(board, sub.text);
            const body = `${sub.name}: ${cards.length} cards\n${cards.slice(0, 10).map((c) => `- ${c.title}`).join('\n')}`;
            const res = await fetch(`${ui.server.url}/api/reports/send?token=${encodeURIComponent(ui.server.token)}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ channel: sub.channel, subject: sub.name, body }),
            });
            const data = await res.json();
            toast(data.sent ? 'Report sent' : 'Delivery not configured');
          }));
          $('[data-warehouse-export]', dialog).addEventListener('click', async () => {
            if (!ui.server.connected) return toast('Connect to the server first.');
            const res = await fetch(`${ui.server.url}/api/warehouse/export?token=${encodeURIComponent(ui.server.token)}`);
            const data = await res.json();
            const header = 'board,workspace,list,card,title,points,due,created,updated,archived';
            const lines = data.rows.map((r) => [r.board, r.workspace, r.list, r.card, `"${String(r.title).replace(/"/g, '""')}"`, r.points, r.due || '', r.created || '', r.updated || '', r.archived].join(','));
            downloadText('flowboard-warehouse.csv', [header, ...lines].join('\n'), 'text/csv');
            toast(`${data.count} rows exported`);
          });
        },
      }
    );
  }

  /* ------------------------------ analytics & reporting ------------------------------ */
  function openDashboardDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.dashboardWidgets)) board.dashboardWidgets = [];
    const types = ['cards', 'overdue', 'risk', 'workload', 'velocity', 'due'];
    const cardList = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const valueFor = (type) => {
      if (type === 'cards') return cardList.length;
      if (type === 'overdue') return cardList.filter((c) => dueState(c) === 'overdue').length;
      if (type === 'risk') return cardList.filter((c) => cardRisk(board, c).score >= 40).length;
      if (type === 'workload') return board.members.length;
      if (type === 'velocity') return cardList.reduce((n, c) => n + (c.points || 0), 0);
      if (type === 'due') return cardList.filter((c) => c.due && !c.dueDone).length;
      return 0;
    };
    openDialog(
      `<h2>Board dashboard</h2>
       <p>Arrange widgets from your board's live data.</p>
       <div class="stat-grid" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))">
         ${board.dashboardWidgets.map((w) => `<div><strong>${valueFor(w.type)}</strong><span>${esc(w.title || w.type)}</span><button class="icon-btn small" data-remove-widget="${w.id}" aria-label="Remove widget">${icon('x')}</button></div>`).join('') || '<p class="empty-note">No widgets yet.</p>'}
       </div>
       <div class="field"><label>Add widget</label><div style="display:flex;gap:8px"><select data-widget-type>${types.map((t) => `<option value="${t}">${t}</option>`).join('')}</select><button class="btn sm" data-add-widget>Add</button></div></div>
       <div class="dialog-actions"><button class="btn ghost sm" data-refresh-dashboard>Refresh</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const refreshDashboard = () => { $('[data-close]', dialog)?.click(); openDashboardDialog(board); };
          $('[data-refresh-dashboard]', dialog).addEventListener('click', refreshDashboard);
          const liveTimer = setInterval(() => { if (dialog.isConnected) refreshDashboard(); }, 15000);
          dialog.addEventListener('DOMNodeRemoved', () => clearInterval(liveTimer), { once: true });
          $('[data-add-widget]', dialog).addEventListener('click', () => {
            const type = $('[data-widget-type]', dialog).value;
            board.dashboardWidgets.push({ id: uid('widget'), type, title: type[0].toUpperCase() + type.slice(1) });
            save('Dashboard widget added');
            $('[data-close]', dialog)?.click();
            openDashboardDialog(board);
          });
          $$('[data-remove-widget]', dialog).forEach((b) => b.addEventListener('click', () => {
            board.dashboardWidgets = board.dashboardWidgets.filter((w) => w.id !== b.dataset.removeWidget);
            save('Dashboard widget removed');
            $('[data-close]', dialog)?.click();
            openDashboardDialog(board);
          }));
        },
      }
    );
  }

  function openSavedQueriesDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.savedQueries)) board.savedQueries = [];
    openDialog(
      `<h2>Saved queries</h2>
       <p>Reuse natural-language board queries.</p>
       <div class="template-list">${board.savedQueries.map((q) => `<div class="template-row">${icon('search')}<span class="grow"><strong>${esc(q.name)}</strong><small>${esc(q.text)} · ${queryBoard(board, q.text).length} results</small></span><button class="btn sm" data-run-query="${q.id}">Run</button><button class="btn danger sm" data-delete-query="${q.id}">${icon('trash')}</button></div>`).join('') || '<p class="empty-note">No saved queries.</p>'}</div>
       <div class="field"><label>Query text</label><input data-query-text placeholder="overdue cards assigned to Ava" /></div>
       <div class="dialog-actions"><button class="btn ghost" data-save-query>Save current query</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $('[data-save-query]', dialog).addEventListener('click', () => {
            const text = $('[data-query-text]', dialog).value.trim();
            if (!text) return $('[data-query-text]', dialog).focus();
            board.savedQueries.push({ id: uid('query'), name: text.slice(0, 40), text });
            save('Query saved');
            $('[data-query-text]', dialog).value = '';
            $('[data-close]', dialog)?.click();
            openSavedQueriesDialog(board);
          });
          $$('[data-run-query]', dialog).forEach((b) => b.addEventListener('click', () => {
            const q = board.savedQueries.find((x) => x.id === b.dataset.runQuery);
            if (!q) return;
            $('[data-close]', dialog)?.click();
            ui.q = q.text;
            applyBoardFilter();
            render();
            toast(`Query “${q.name}” applied`);
          }));
          $$('[data-delete-query]', dialog).forEach((b) => b.addEventListener('click', () => {
            board.savedQueries = board.savedQueries.filter((q) => q.id !== b.dataset.deleteQuery);
            save('Query deleted');
            $('[data-close]', dialog)?.click();
            openSavedQueriesDialog(board);
          }));
        },
      }
    );
  }

  function exportBiCsv(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const rows = [['board', 'list', 'card', 'points', 'estimate_h', 'logged_h', 'due', 'labels', 'members', 'created', 'updated'].join(',')];
    board.lists.forEach((l) => l.cards.forEach((c) => {
      const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      rows.push([
        escCsv(board.title), escCsv(l.title), escCsv(c.title), c.points || 0,
        c.time?.estimate || 0, (cardTimeTotal(c) / 3600000).toFixed(2),
        c.due ? toISODate(c.due) : '', escCsv((c.labels || []).join('|')),
        escCsv((c.members || []).join('|')), c.createdAt ? toISODate(c.createdAt) : '',
        c.updatedAt ? toISODate(c.updatedAt) : '',
      ].join(','));
    }));
    downloadText(`${safeFileName(board.title)}-bi.csv`, rows.join('\n'), 'text/csv');
    toast('BI CSV exported');
  }

  function openCohortDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const cohorts = new Map();
    board.lists.flatMap((l) => l.cards).forEach((c) => {
      const key = c.createdAt ? toISODate(c.createdAt).slice(0, 7) : 'unknown';
      const entry = cohorts.get(key) || { total: 0, done: 0 };
      entry.total++;
      if ((c.activity || []).some((a) => /done|complete/i.test(a.text))) entry.done++;
      cohorts.set(key, entry);
    });
    const max = Math.max(1, ...[...cohorts.values()].map((c) => c.total));
    openDialog(
      `<h2>Cohort analysis</h2>
       <p>Cards grouped by creation month, with completion rate.</p>
       <div class="chart">${[...cohorts.entries()].sort().map(([month, c]) => `<div class="chart-row"><span>${esc(month)}</span><div class="chart-bars"><i class="created" style="width:${(c.total / max) * 100}%"></i><i class="done" style="width:${(c.done / max) * 100}%"></i></div><span class="chart-nums">${c.done}/${c.total}</span></div>`).join('')}</div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
    );
  }

  /* ------------------------------ advanced planning ------------------------------ */
  function openVelocityDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const weeks = Array.from({ length: 6 }, (_, i) => {
      const end = Date.now() - i * 7 * DAY;
      return { label: fmtDue(end - 7 * DAY), start: end - 7 * DAY, end, points: 0, cards: 0 };
    });
    board.lists.flatMap((l) => l.cards).forEach((c) => {
      const done = (c.activity || []).find((a) => /done|complete|published/i.test(a.text));
      if (!done) return;
      const week = weeks.find((w) => done.ts >= w.start && done.ts < w.end);
      if (week) { week.points += c.points || 0; week.cards++; }
    });
    const total = weeks.reduce((n, w) => n + w.points, 0);
    openDialog(
      `<h2>Velocity</h2>
       <p>${total} points completed across the last six weeks.</p>
       <div class="chart">${weeks.map((w) => `<div class="chart-row"><span>${esc(w.label)}</span><div class="chart-bars"><i class="created" style="width:${Math.max(2, (w.points / Math.max(1, ...weeks.map((x) => x.points))) * 100)}%"></i></div><span class="chart-nums">${w.points} / ${w.cards}</span></div>`).join('')}</div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
    );
  }

  function openWhatIfDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const downstream = (card, seen = new Set()) => {
      (card.links || []).filter((id) => card.linkTypes?.[id] === 'blocks').forEach((id) => {
        if (seen.has(id)) return;
        seen.add(id);
        const next = cards.find((c) => c.id === id);
        if (next) downstream(next, seen);
      });
      return [...seen].map((id) => cards.find((c) => c.id === id)).filter(Boolean);
    };
    openDialog(
      `<h2>What-if impact</h2>
       <p>See which dependent cards slip when a card moves.</p>
       <div class="field"><label>Card</label><select data-impact-card>${cards.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}</select></div>
       <div class="field"><label>Slip (days)</label><input type="number" data-impact-days value="3" min="1" max="90" /></div>
       <p class="empty-note" data-impact-result>Select a card to preview impact.</p>
       <div class="dialog-actions"><button class="btn ghost" data-apply-impact>Apply shift</button><button class="btn ghost" data-smart-plan>Smart plan</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const select = $('[data-impact-card]', dialog);
          const result = $('[data-impact-result]', dialog);
          const affected = () => {
            const card = cards.find((c) => c.id === select.value);
            return card ? downstream(card) : [];
          };
          const preview = () => {
            const list = affected();
            result.textContent = list.length ? `${list.length} downstream card(s): ${list.map((c) => c.title).join(', ')}` : 'No downstream dependencies.';
          };
          select.addEventListener('change', preview);
          preview();
          $('[data-smart-plan]', dialog).addEventListener('click', async () => {
            const list = affected();
            if (!list.length) return toast('Nothing to reschedule.');
            const suggestion = await aiComplete(`Suggest realistic sequential due dates (YYYY-MM-DD) for these dependent cards starting today: ${list.map((c) => c.title).join(', ')}`);
            const dates = suggestion?.match(/\d{4}-\d{2}-\d{2}/g) || [];
            list.forEach((c, i) => {
              const stamp = dates[i] ? new Date(`${dates[i]}T12:00:00`).getTime() : Date.now() + (i + 1) * 3 * DAY;
              if (c.due !== stamp) {
                c.due = stamp;
                logCard(c, 'Smart plan set a new due date', 'calendar');
              }
            });
            save('Smart plan applied');
            render();
            toast('Smart plan applied');
          });
          $('[data-apply-impact]', dialog).addEventListener('click', () => {
            const days = Math.max(1, Number($('[data-impact-days]', dialog).value) || 3);
            affected().forEach((c) => {
              if (c.due) c.due += days * DAY;
              logCard(c, `What-if shifted this card by ${days} days`, 'calendar');
            });
            save('What-if shift applied');
            render();
            toast('Dependent cards shifted');
          });
        },
      }
    );
  }

  function openSlaDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const days = board.slaDays || 0;
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const breached = days ? cards.filter((c) => Date.now() - (c.createdAt || Date.now()) > days * DAY && !/done|complete/i.test(board.lists.find((l) => l.cards.includes(c))?.title || '')) : [];
    openDialog(
      `<h2>SLA policies</h2>
       <div class="field"><label>Default response SLA (days, 0 = off)</label><input type="number" data-sla-days value="${days}" min="0" max="365" /></div>
       <div class="template-list">${(board.slaRules || []).map((r) => `<div class="template-row">${icon('clock')}<span class="grow"><strong>${esc(board.labels.find((l) => l.id === r.labelId)?.name || 'Label')}</strong><small>${r.days} days</small></span><button class="btn danger sm" data-delete-sla="${r.id}">${icon('trash')}</button></div>`).join('') || '<p class="empty-note">No label-specific policies.</p>'}</div>
       <div class="field"><label>Label-specific policy</label><div style="display:flex;gap:8px"><select data-sla-label>${board.labels.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select><input type="number" data-sla-rule-days value="3" min="1" max="365" /><button class="btn sm" data-add-sla>Add</button></div></div>
       <p class="empty-note" data-sla-result>${days ? `${breached.length} card(s) breached the ${days}-day SLA.` : 'Set an SLA to see breaches.'}</p>
       <div class="dialog-actions"><button class="btn ghost" data-save-sla>Save SLA</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $('[data-add-sla]', dialog).addEventListener('click', () => {
            board.slaRules ||= [];
            board.slaRules.push({ id: uid('sla'), labelId: $('[data-sla-label]', dialog).value, days: Math.max(1, Number($('[data-sla-rule-days]', dialog).value) || 3) });
            save('SLA policy added');
            $('[data-close]', dialog)?.click();
            openSlaDialog(board);
          });
          $$('[data-delete-sla]', dialog).forEach((b) => b.addEventListener('click', () => {
            board.slaRules = board.slaRules.filter((r) => r.id !== b.dataset.deleteSla);
            save('SLA policy removed');
            $('[data-close]', dialog)?.click();
            openSlaDialog(board);
          }));
          $('[data-save-sla]', dialog).addEventListener('click', () => {
            board.slaDays = Math.max(0, Number($('[data-sla-days]', dialog).value) || 0);
            save('SLA updated');
            toast('SLA saved');
            $('[data-close]', dialog)?.click();
          });
        },
      }
    );
  }

  function openRefineDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const list = visibleLists(board)[0];
    if (!list) return toast('Add a list first.');
    openDialog(
      `<h2>Backlog refinement</h2>
       <p>Quickly set points, labels, and due dates on ${esc(list.title)}.</p>
       <div class="template-list">${visibleCards(list).map((c) => `<div class="template-row"><span class="grow"><strong>${esc(c.title)}</strong></span>
         <input type="number" min="0" data-refine-points="${c.id}" value="${c.points || 0}" title="Points" style="width:60px" />
         <select data-refine-label="${c.id}"><option value="">No label</option>${board.labels.map((l) => `<option value="${l.id}" ${c.labels.includes(l.id) ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
         <input type="date" data-refine-due="${c.id}" value="${c.due ? toISODate(c.due) : ''}" />
       </div>`).join('')}</div>
       <div class="dialog-actions"><button class="btn primary" data-save-refine>Save</button></div>`,
      {
        onMount(dialog) {
          $('[data-save-refine]', dialog).addEventListener('click', () => {
            visibleCards(list).forEach((c) => {
              c.points = Math.max(0, Number($(`[data-refine-points="${c.id}"]`, dialog).value) || 0);
              const label = $(`[data-refine-label="${c.id}"]`, dialog).value;
              c.labels = label ? [label] : [];
              const due = $(`[data-refine-due="${c.id}"]`, dialog).value;
              c.due = due ? new Date(`${due}T12:00:00`).getTime() : null;
              c.updatedAt = Date.now();
            });
            save('Backlog refined');
            render();
            $('[data-close]', dialog)?.click();
            toast('Backlog updated');
          });
        },
      }
    );
  }

  /* ------------------------------ risk & intelligence ------------------------------ */
  function openRiskReportDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const rows = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived).map((c) => ({ card: c, risk: cardRisk(board, c) })).filter((r) => r.risk.score > 0).sort((a, b) => b.risk.score - a.risk.score);
    openDialog(
      `<h2>Risk report</h2>
       <p>Heuristic score from due dates, stale activity, blockers, approvals, and checklists.</p>
       <div class="template-list">
         ${rows.length ? rows.map((r) => `<div class="template-row">${icon('alert')}<span class="grow"><strong>${esc(r.card.title)}</strong><small>${esc(r.risk.reasons.join(', '))}</small></span><span class="muted-count">${r.risk.score}</span></div>`).join('') : '<p class="empty-note">No risks detected.</p>'}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
    );
  }

  function queryBoard(board, text) {
    const q = String(text || '').toLowerCase();
    let cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    if (/overdue/.test(q)) cards = cards.filter((c) => dueState(c) === 'overdue');
    if (/due (this week|soon|within)/.test(q)) cards = cards.filter((c) => c.due && dueState(c) !== 'later' && !c.dueDone);
    if (/blocked/.test(q)) cards = cards.filter((c) => isCardBlocked(board, c).length);
    if (/at risk|risky/.test(q)) cards = cards.filter((c) => cardRisk(board, c).score >= 40);
    if (/unassigned/.test(q)) cards = cards.filter((c) => !c.assignee);
    const member = board.members.find((m) => q.includes(m.name.toLowerCase()));
    if (member) cards = cards.filter((c) => c.assignee === member.id || c.members.includes(member.id));
    const label = board.labels.find((l) => q.includes(l.name.toLowerCase()));
    if (label) cards = cards.filter((c) => c.labels.includes(label.id));
    const list = board.lists.find((l) => q.includes(l.title.toLowerCase()));
    if (list) cards = cards.filter((c) => l0(c, list));
    const words = q.split(/\s+/).filter((w) => w.length > 3 && !['show', 'cards', 'with', 'that', 'are', 'the'].includes(w));
    if (words.length && cards.length > 5) cards = cards.filter((c) => words.some((w) => `${c.title} ${c.desc}`.toLowerCase().includes(w)));
    return cards;
    function l0(card, target) { return board.lists.find((l) => l.cards.includes(card))?.id === target.id; }
  }

  async function openBoardQueryDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    openDialog(
      `<h2>Ask your board</h2>
       <p>Try “overdue cards assigned to Ava”, “blocked cards”, or “Design cards in Review”.</p>
       <div class="field"><input data-query-input placeholder="Ask a question…" autocomplete="off" /></div>
       <div class="template-list" data-query-results><p class="empty-note">Type a query to see matching cards.</p></div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const input = $('[data-query-input]', dialog);
          const results = $('[data-query-results]', dialog);
          const paint = () => {
            const cards = queryBoard(board, input.value);
            results.innerHTML = cards.length
              ? cards.map((c) => `<button class="search-card" data-action="search-result" data-board-id="${board.id}" data-card-id="${c.id}">${esc(c.title)}</button>`).join('')
              : '<p class="empty-note">No matching cards.</p>';
          };
          input.addEventListener('input', paint);
          input.focus();
        },
      }
    );
  }

  function openWeeklyReportDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const since = Date.now() - 7 * DAY;
    const recent = board.activity.filter((a) => a.ts >= since);
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const done = recent.filter((a) => /complet|done|finish/i.test(a.text)).length;
    const report = `${board.title} — weekly report\n\n${cards.length} active cards, ${board.health ?? boardHealth(board)}/100 health. ${done} cards completed this week.\n\nHighlights:\n${recent.slice(0, 8).map((a) => `- ${a.text}`).join('\n') || '- No activity this week.'}\n\nRisks:\n${cards.filter((c) => cardRisk(board, c).score >= 40).slice(0, 5).map((c) => `- ${c.title} (${cardRisk(board, c).reasons.join(', ')})`).join('\n') || '- None detected.'}`;
    openDialog(
      `<h2>Weekly report</h2>
       <textarea data-report rows="12" readonly>${esc(report)}</textarea>
       <div class="dialog-actions">
         <button class="btn ghost" data-ai-report>${icon('activity')} Enhance with AI</button>
         <button class="btn ghost" data-copy-report>Copy</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          $('[data-copy-report]', dialog).addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText($('[data-report]', dialog).value);
              toast('Report copied');
            } catch (err) { toast('Select the text to copy it.'); }
          });
          $('[data-ai-report]', dialog).addEventListener('click', async () => {
            toast('Asking AI…');
            const result = await aiComplete(`Turn this raw board report into a concise weekly status update for a team:\n${report}`);
            if (result) $('[data-report]', dialog).value = result;
            else toast('No AI endpoint configured.');
          });
        },
      }
    );
  }

  /* ------------------------------ epics ------------------------------ */
  function openEpicsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const parents = board.lists.flatMap((l) => l.cards).filter((c) => (c.parentId ? false : subcardStats(board, c).subs.length));
    openDialog(
      `<h2>Epics</h2>
       <p>Cards with subcards show their rollup progress here.</p>
       <div class="template-list">
         ${parents.length ? parents.map((c) => {
           const s = subcardStats(board, c);
           return `<div class="template-row">${icon('check-square')}<span class="grow"><strong>${esc(c.title)}</strong><small>${s.subs.length} subcards · ${s.done}/${s.steps} checklist items</small><span class="workload-bar"><i style="width:${s.pct}%"></i></span></span><span class="muted-count">${s.pct}%</span></div>`;
         }).join('') : '<p class="empty-note">Add subcards to a card to create an epic.</p>'}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
    );
  }

  /* ------------------------------ workload ------------------------------ */
  function openWorkloadDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const rows = board.members.map((m) => {
      const mine = cards.filter((c) => c.assignee === m.id || c.members.includes(m.id));
      return {
        member: m,
        assigned: cards.filter((c) => c.assignee === m.id).length,
        cards: mine.length,
        estimate: mine.reduce((n, c) => n + (c.time?.estimate || 0), 0),
        logged: mine.reduce((n, c) => n + cardTimeTotal(c), 0),
      };
    });
    const max = Math.max(1, ...rows.map((r) => r.cards));
    openDialog(
      `<h2>Workload</h2>
       <p>Assigned and involved cards per member. Bars show relative card load.</p>
       <div class="template-list">
         ${rows.map((r) => `<div class="template-row">${avatar(r.member, 28)}<span class="grow"><strong>${esc(r.member.name)}</strong><small>${r.assigned} assigned · ${r.estimate}h est · ${fmtDuration(r.logged)} logged</small>
           <span class="workload-bar"><i style="width:${(r.cards / max) * 100}%"></i></span></span><span class="muted-count">${r.cards}</span></div>`).join('')}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
    );
  }

  /* ------------------------------ time report ------------------------------ */
  function openTimeReportDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const rows = board.lists
      .flatMap((l) => l.cards)
      .filter((c) => !c.archived)
      .map((c) => {
        const logged = cardTimeTotal(c);
        const estimateMs = (c.time?.estimate || 0) * 3600000;
        return { card: c, logged, estimateMs, remaining: estimateMs - logged };
      });
    const totalLogged = rows.reduce((n, r) => n + r.logged, 0);
    const totalEstimate = rows.reduce((n, r) => n + r.estimateMs, 0);
    openDialog(
      `<h2>Time report</h2>
       <p>${rows.length} cards · ${fmtDuration(totalLogged)} logged of ${fmtDuration(totalEstimate)} estimated.</p>
       <div class="template-list" style="max-height:46vh">
         <table class="card-table time-table">
           <thead><tr><th>Card</th><th>Estimate</th><th>Logged</th><th>Remaining</th></tr></thead>
           <tbody>${rows.map((r) => `<tr><td>${esc(r.card.title)}</td><td>${r.estimateMs ? fmtDuration(r.estimateMs) : '—'}</td><td>${r.logged ? fmtDuration(r.logged) : '—'}</td><td>${r.estimateMs ? (r.remaining < 0 ? `+${fmtDuration(-r.remaining)} over` : fmtDuration(r.remaining)) : '—'}</td></tr>`).join('')}</tbody>
         </table>
       </div>
       <div class="dialog-actions"><button class="btn ghost" data-export-time>${icon('download')} Export CSV</button><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          $('[data-export-time]', dialog).addEventListener('click', () => {
            const lines = [['Card', 'Estimate hours', 'Logged hours', 'Remaining hours'].join(',')];
            rows.forEach((r) => lines.push([`"${r.card.title.replace(/"/g, '""')}"`, r.estimateMs / 3600000, (r.logged / 3600000).toFixed(2), (r.remaining / 3600000).toFixed(2)].join(',')));
            downloadText(`${safeFileName(board.title)}-time.csv`, lines.join('\n'), 'text/csv');
            toast('Time report exported');
          });
        },
      }
    );
  }

  /* ------------------------------ analytics ------------------------------ */
  function openAnalyticsDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const cards = board.lists.flatMap((l) => l.cards).filter((c) => !c.archived);
    const now = Date.now();
    const weeks = Array.from({ length: 6 }, (_, i) => {
      const end = now - i * 7 * DAY;
      return { start: end - 7 * DAY, end, label: fmtDue(end - 7 * DAY), created: 0, done: 0 };
    });
    let cycleTotal = 0;
    let cycleCount = 0;
    cards.forEach((c) => {
      const created = c.createdAt || now;
      const cw = weeks.find((w) => created >= w.start && created < w.end);
      if (cw) cw.created++;
      const done = (c.activity || []).find((a) => /done/i.test(a.text) && /move|mark/i.test(a.text));
      if (done) {
        const dw = weeks.find((w) => done.ts >= w.start && done.ts < w.end);
        if (dw) dw.done++;
        cycleTotal += Math.max(0, done.ts - created) / DAY;
        cycleCount++;
      }
    });
    const max = Math.max(1, ...weeks.map((w) => Math.max(w.created, w.done)));
    const overdue = cards.filter((c) => c.due && dueState(c) === 'overdue').length;
    const withDue = cards.filter((c) => c.due).length;
    const wip = visibleLists(board).map((l) => [l.title, l.cards.filter((c) => !c.archived).length]);
    const maxWip = Math.max(1, ...wip.map(([, n]) => n));
    const history = (board.history || []).slice(-14);
    const maxHistory = Math.max(1, ...history.map((h) => h.total));
    const flow = typeof cumulativeFlow === 'function' ? cumulativeFlow(board, 28) : null;

    openDialog(
      `<h2>Board analytics</h2>
       <p>A snapshot of flow and due-date health for ${esc(board.title)}.</p>
       <div class="stat-grid">
         <div><strong>${cards.length}</strong><span>Active cards</span></div>
         <div><strong>${overdue}</strong><span>Overdue</span></div>
         <div><strong>${withDue ? Math.round(((withDue - overdue) / withDue) * 100) : 100}%</strong><span>On track</span></div>
         <div><strong>${cycleCount ? (cycleTotal / cycleCount).toFixed(1) : '—'}</strong><span>Avg cycle (days)</span></div>
         <div><strong>${boardHealth(board)}</strong><span>Health score</span></div>
       </div>
       <div class="popover-title" style="padding:12px 0 6px">Card count over time</div>
       <div class="sparkline">${history.length ? history.map((h) => `<i style="height:${Math.max(4, (h.total / maxHistory) * 100)}%" title="${esc(h.date)}: ${h.total} cards"></i>`).join('') : '<span class="empty-note">Snapshots start on first load.</span>'}</div>
       <div class="popover-title" style="padding:12px 0 6px">Created vs completed (last 6 weeks)</div>
       <div class="chart">
         ${weeks
           .map(
             (w) => `<div class="chart-row"><span>${esc(w.label)}</span>
               <div class="chart-bars"><i class="created" style="width:${(w.created / max) * 100}%"></i><i class="done" style="width:${(w.done / max) * 100}%"></i></div>
               <span class="chart-nums">${w.created}/${w.done}</span></div>`
           )
           .join('')}
       </div>
       <div class="popover-title" style="padding:12px 0 6px">Cards per list</div>
       <div class="chart">
         ${wip.map(([title, n]) => `<div class="chart-row"><span>${esc(title)}</span><div class="chart-bars"><i class="created" style="width:${(n / maxWip) * 100}%"></i></div><span class="chart-nums">${n}</span></div>`).join('')}
       </div>
       ${flow ? `<div class="popover-title" style="padding:12px 0 6px">Cumulative flow · last 28 days</div>${svgLineChart(flow.series.map((line, index) => ({ ...line, color: CHART_COLORS[index % CHART_COLORS.length] })), flow.labels, { area: true, label: 'Cumulative flow' })}<div class="dialog-actions" style="justify-content:flex-start"><button class="btn ghost sm" data-analytics-flow>${icon('download')} Export flow PNG</button></div>` : ''}
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        className: 'analytics-dialog',
        onMount(dialog) {
          $('[data-analytics-flow]', dialog)?.addEventListener('click', () => {
            const charts = $$('.flow-chart', dialog);
            exportChartPng(charts[charts.length - 1], 'flowboard-cumulative-flow.png');
          });
        },
      }
    );
  }

  /* ------------------------------ swimlanes ------------------------------ */
  function openSwimlanePopover(anchor) {
    const board = activeBoard();
    if (!board) return;
    const opt = (type, id, label, swatch = '') =>
      `<button class="menu-item ${ui.swimlane?.type === type && ui.swimlane?.id === id ? 'active' : ''}" data-swimlane="${type}" data-id="${esc(id)}">${swatch}<span>${esc(label)}</span></button>`;
    openPopover(
      anchor,
      `<div class="popover-title">Swimlanes</div>
       <div class="menu">
         ${opt('', '', 'None', ui.swimlane ? '' : icon('check'))}
         <div class="popover-title" style="padding:6px 12px 2px">By member</div>
         ${board.members.map((m) => opt('member', m.id, m.name, avatar(m, 22))).join('')}
         <div class="popover-title" style="padding:6px 12px 2px">By label</div>
         ${board.labels.map((l) => opt('label', l.id, l.name, `<span class="label-dot" style="background:${l.color}"></span>`)).join('')}
       </div>`,
      {
        onMount(pop) {
          $$('[data-swimlane]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              const type = btn.dataset.swimlane;
              ui.swimlane = type ? { type, id: btn.dataset.id } : null;
              ui.viewMode = 'board';
              closePopover();
              render();
            })
          );
        },
      }
    );
  }

  /* ------------------------------ cross-board transfer ------------------------------ */
  function openSendToBoardDialog(mode = 'move') {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const targets = state.boards.filter((b) => b.id !== board.id && !b.archived);
    if (!targets.length) return toast('Create another board first.');
    const listOptions = (target) => {
      const lists = visibleLists(target);
      return lists.length
        ? lists.map((l) => `<option value="${l.id}">${esc(l.title)}</option>`).join('')
        : '<option value="">No lists yet</option>';
    };
    openDialog(
      `<h2>Send “${esc(card.title)}” to another board</h2>
       <p>Labels and members are matched by name. Board-specific data like links and approvals is cleared.</p>
       <div class="field"><label for="sendMode">Mode</label><select id="sendMode" data-send-mode>
         <option value="move" ${mode === 'move' ? 'selected' : ''}>Move — remove it from this board</option>
         <option value="copy" ${mode === 'copy' ? 'selected' : ''}>Copy — keep this card here</option>
       </select></div>
       <div class="field"><label for="sendBoard">Board</label><select id="sendBoard" data-send-board>
         ${targets.map((b) => `<option value="${b.id}">${esc(b.title)}</option>`).join('')}
       </select></div>
       <div class="field"><label for="sendList">List</label><select id="sendList" data-send-list>${listOptions(targets[0])}</select></div>
       <label class="check-row"><input type="checkbox" data-send-open checked /> Open the card on the destination board</label>
       <div class="dialog-actions"><button class="btn primary" data-send-go>Send card</button></div>`,
      {
        onMount(dialog, close) {
          const boardSel = $('[data-send-board]', dialog);
          const listSel = $('[data-send-list]', dialog);
          const syncLists = () => {
            const target = state.boards.find((b) => b.id === boardSel.value);
            listSel.innerHTML = target ? listOptions(target) : '';
          };
          boardSel.addEventListener('change', syncLists);
          $('[data-send-go]', dialog).addEventListener('click', () => {
            const targetBoard = state.boards.find((b) => b.id === boardSel.value);
            const targetList = targetBoard?.lists.find((l) => l.id === listSel.value);
            if (!targetBoard || !targetList) return toast('Choose a destination list.');
            const copying = $('[data-send-mode]', dialog).value === 'copy';
            let finalCard;
            if (copying) {
              finalCard = retargetCard(card, board, targetBoard);
              targetList.cards.push(finalCard);
              logActivity(board, `You copied “${card.title}” to ${targetBoard.title}`, 'copy', '', card.id);
              logActivity(targetBoard, `“${card.title}” was copied from ${board.title}`, 'copy', '', finalCard?.id || card.id);
            } else {
              const sourceList = board.lists.find((l) => l.cards.some((c) => c.id === card.id));
              Object.assign(card, retargetCard(card, board, targetBoard, { keepIds: true }));
              if (sourceList) sourceList.cards = sourceList.cards.filter((c) => c.id !== card.id);
              if (board.follows?.cards) board.follows.cards = board.follows.cards.filter((id) => id !== card.id);
              targetList.cards.push(card);
              logActivity(board, `You moved “${card.title}” to ${targetBoard.title}`, 'move', '', card.id);
              logActivity(targetBoard, `“${card.title}” was moved from ${board.title}`, 'move', '', card.id);
              finalCard = card;
            }
            save(copying ? 'Card copied to another board' : 'Card moved to another board');
            const openDestination = !!$('[data-send-open]', dialog)?.checked;
            close();
            if (openDestination) {
              ui.workspaceId = targetBoard.workspaceId || ui.workspaceId;
              ui.boardId = targetBoard.id;
              ui.view = 'board';
              ui.modal = { boardId: targetBoard.id, cardId: finalCard.id };
              render();
              renderModal();
            } else {
              ui.modal = null;
              render();
            }
            toast(copying ? `Copied to ${targetBoard.title}` : `Moved to ${targetBoard.title}`);
          });
        },
      }
    );
  }

  /* ------------------------------ archived boards ------------------------------ */
  function openArchivedBoardsDialog() {
    const archived = state.boards.filter((b) => b.archived);
    openDialog(
      `<h2>Archived boards</h2>
       <p>Archived boards stay on this device but are hidden from your home screen.</p>
       <div class="template-list" data-archived-boards>
         ${archived.length
           ? archived.map((b) => `<div class="template-row">${icon('board')}<span class="grow"><strong>${esc(b.title)}</strong><small>${visibleLists(b).length} lists · ${boardCardCount(b)} cards</small></span>
               <button class="btn sm" data-restore-board="${b.id}">Restore</button>
               <button class="btn danger sm" data-delete-archived-board="${b.id}" aria-label="Delete ${esc(b.title)} permanently">${icon('trash')}</button></div>`).join('')
           : '<p class="empty-note">No archived boards.</p>'}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog, close) {
          const refresh = () => {
            close();
            openArchivedBoardsDialog();
          };
          $$('[data-restore-board]', dialog).forEach((btn) => btn.addEventListener('click', () => {
            const board = state.boards.find((b) => b.id === btn.dataset.restoreBoard);
            if (!board) return;
            delete board.archived;
            if (!state.workspaces.some((w) => w.id === board.workspaceId)) board.workspaceId = state.workspaces[0]?.id;
            save('Board restored');
            render();
            refresh();
            toast(`Restored “${board.title}”`);
          }));
          $$('[data-delete-archived-board]', dialog).forEach((btn) => btn.addEventListener('click', async () => {
            const board = state.boards.find((b) => b.id === btn.dataset.deleteArchivedBoard);
            if (!board) return;
            const ok = await confirmDialog({
              title: `Delete “${board.title}”?`,
              message: 'The board and all of its cards will move to the trash for 30 days.',
              confirmText: 'Delete board',
            });
            if (!ok) return;
            const snapshot = JSON.parse(JSON.stringify(board));
            delete snapshot.archived;
            trashItem('board', snapshot);
            state.boards = state.boards.filter((b) => b.id !== board.id);
            save('Board deleted');
            render();
            refresh();
          }));
        },
      }
    );
  }

  /* ------------------------------ card templates ------------------------------ */
  function openTemplatesDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!Array.isArray(board.templates)) board.templates = [];
    openDialog(
      `<h2>Card templates</h2>
       <p>Templates prefill new cards with a description, labels, and a checklist.</p>
       <div class="template-list" data-template-list></div>
       <div class="field"><label for="templateTitle">Title</label><input id="templateTitle" data-template-title placeholder="e.g. Weekly review" maxlength="120" /></div>
       <div class="field"><label for="templateDesc">Description</label><textarea id="templateDesc" data-template-desc rows="2" placeholder="What should this card include?"></textarea></div>
       <div class="field"><label for="templateCheck">Checklist (one item per line)</label><textarea id="templateCheck" data-template-check rows="3" placeholder="Draft&#10;Review&#10;Publish"></textarea></div>
       <div class="dialog-actions">
         <button class="btn ghost" data-add-template>${icon('plus')} Add template</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        className: 'template-dialog',
        onMount(dialog) {
          const host = $('[data-template-list]', dialog);
          const paint = () => {
            host.innerHTML =
              board.templates
                .map(
                  (t) => `<div class="template-row">
                    ${icon('inbox')}<span class="grow"><strong>${esc(t.title)}</strong><small>${(t.checklist || []).length} checklist item${(t.checklist || []).length === 1 ? '' : 's'}</small></span>
                    <button class="btn danger sm" data-delete-template="${t.id}" aria-label="Delete ${esc(t.title)}">${icon('trash')}</button>
                  </div>`
                )
                .join('') || '<p class="empty-note">No templates yet — create one below.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const del = e.target.closest('[data-delete-template]');
            if (!del) return;
            board.templates = board.templates.filter((t) => t.id !== del.dataset.deleteTemplate);
            save('Template deleted');
            render();
            paint();
          });
          $('[data-add-template]', dialog).addEventListener('click', () => {
            const title = $('[data-template-title]', dialog).value.trim();
            if (!title) {
              $('[data-template-title]', dialog).focus();
              return;
            }
            board.templates.push({
              id: uid('tpl'),
              title,
              desc: $('[data-template-desc]', dialog).value.trim(),
              checklist: $('[data-template-check]', dialog).value
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
            });
            save('Template added');
            render();
            $('[data-template-title]', dialog).value = '';
            $('[data-template-desc]', dialog).value = '';
            $('[data-template-check]', dialog).value = '';
            paint();
          });
        },
      }
    );
  }

  /* ------------------------------ checklist templates ------------------------------ */
  function openChecklistTemplatesDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    board.checklistTemplates ||= [];
    openDialog(
      `<h2>Checklist templates</h2>
       <p>Reusable checklists you can apply to any card on this board.</p>
       <div class="template-list" data-cl-template-list></div>
       <div class="field"><label for="clTemplateTitle">Title</label><input id="clTemplateTitle" data-cl-title placeholder="e.g. Release checklist" maxlength="120" /></div>
       <div class="field"><label for="clTemplateItems">Items (one per line)</label><textarea id="clTemplateItems" data-cl-items rows="4" placeholder="Write tests&#10;Update docs&#10;Publish"></textarea></div>
       <div class="dialog-actions">
         <button class="btn ghost" data-cl-add>${icon('plus')} Add template</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          const host = $('[data-cl-template-list]', dialog);
          const paint = () => {
            host.innerHTML =
              board.checklistTemplates
                .map(
                  (t) => `<div class="template-row">
                    ${icon('check-square')}<span class="grow"><strong>${esc(t.title)}</strong><small>${(t.items || []).length} item${(t.items || []).length === 1 ? '' : 's'}</small></span>
                    <button class="btn danger sm" data-cl-delete="${t.id}" aria-label="Delete ${esc(t.title)}">${icon('trash')}</button>
                  </div>`
                )
                .join('') || '<p class="empty-note">No checklist templates yet.</p>';
          };
          paint();
          host.addEventListener('click', (e) => {
            const del = e.target.closest('[data-cl-delete]');
            if (!del) return;
            board.checklistTemplates = board.checklistTemplates.filter((t) => t.id !== del.dataset.clDelete);
            save('Checklist template deleted');
            render();
            paint();
          });
          $('[data-cl-add]', dialog).addEventListener('click', () => {
            const title = $('[data-cl-title]', dialog).value.trim();
            const items = $('[data-cl-items]', dialog).value.split('\n').map((s) => s.trim()).filter(Boolean);
            if (!title || !items.length) return toast('Add a title and at least one item.');
            board.checklistTemplates.push({ id: uid('cltpl'), title, items });
            save('Checklist template added');
            render();
            $('[data-cl-title]', dialog).value = '';
            $('[data-cl-items]', dialog).value = '';
            paint();
            toast(`Saved “${title}”`);
          });
        },
      }
    );
  }
