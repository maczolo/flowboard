/* Flowboard — 50-card-modal.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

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
    if (typeof window !== 'undefined' && window.parent && window.parent !== window && ui.embed) {
      try { window.parent.postMessage({ type: 'flowboard:cardOpened', cardId }, '*'); } catch (err) { /* ignore */ }
    }
    const board = activeBoard();
    if (!board) return;
    ui.modal = { boardId: board.id, cardId };
    ui.descPreview = false;
    postCollab('focus', cardId);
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
          .map((l) => `<span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span>`)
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
    return `<span class="avatar" style="--av:${readableColor(color)};color:#ffffff;width:28px;height:28px;font-size:10px">${esc(initials(name))}</span>`;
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
                <div class="section-title">${icon('align')} Description
                  <button class="btn ghost sm" data-action="toggle-desc-preview" style="margin-left:auto">${ui.descPreview ? 'Edit' : 'Preview'}</button>
                </div>
                ${markdownToolbarHtml()}
                <div class="md-wrap"><textarea data-role="card-desc" placeholder="Add a more detailed description…" ${ui.descPreview ? 'hidden' : ''}>${esc(card.desc)}</textarea></div>
                <div class="desc-preview markdown" data-role="card-desc-preview" ${ui.descPreview ? '' : 'hidden'}>${markdownToHtml(card.desc, board)}</div>
              </section>

              ${
                (board.fields || []).length
                  ? `<section>
                      <div class="section-title">${icon('grid')} Custom fields</div>
                      <div class="field-grid">
                        ${board.fields
                          .map((field) => {
                            const value = card.fieldValues?.[field.id] ?? '';
                            let input;
                            if (field.type === 'formula') {
                              const computed = evaluateFormula(field.options?.[0] || field.name, card, board);
                              input = `<output class="formula-value">${computed ?? '—'}</output>`;
                            } else if (field.type === 'rollup') {
                              input = `<output class="formula-value">${esc(rollupValue(card, field))}</output>`;
                            } else if (field.type === 'checkbox') {
                              input = `<label class="check-row compact"><input type="checkbox" data-field-value="${field.id}" ${value ? 'checked' : ''} /><span>${value ? 'Checked' : 'Unchecked'}</span></label>`;
                            } else if (field.type === 'url') {
                              input = `<input type="url" data-field-value="${field.id}" value="${esc(value)}" placeholder="https://…" />${value ? `<a class="field-link" href="${esc(value)}" target="_blank" rel="noopener noreferrer">Open link</a>` : ''}`;
                            } else if (field.type === 'multi') {
                              input = `<div class="multi-field">${(field.options || []).map((o) => `<label class="check-row compact"><input type="checkbox" data-field-multi="${field.id}" data-option="${esc(o)}" ${(Array.isArray(value) ? value : []).includes(o) ? 'checked' : ''} /><span>${esc(o)}</span></label>`).join('') || '<span class="empty-note">No options</span>'}</div>`;
                            } else if (field.type === 'select') {
                              input = `<select data-field-value="${field.id}"><option value="">—</option>${(field.options || []).map((o) => `<option value="${esc(o)}" ${value === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
                            } else if (field.type === 'date') {
                              input = `<input type="date" data-field-value="${field.id}" value="${value ? toISODate(value) : ''}" />`;
                            } else {
                              input = `<input type="${field.type === 'number' ? 'number' : 'text'}" data-field-value="${field.id}" value="${esc(value)}" placeholder="—" />`;
                            }
                            return `<div class="field"><label>${esc(field.name)}</label>${input}</div>`;
                          })
                          .join('')}
                      </div>
                    </section>`
                  : ''
              }

              <section>
                <div class="section-title">${icon('clock')} Time tracking</div>
                <div class="time-row">
                  <label>Estimate <input type="number" min="0" step="0.25" data-time-estimate value="${card.time?.estimate || 0}" aria-label="Estimate in hours" /> h</label>
                  <label>Points <input type="number" min="0" step="1" data-card-points value="${card.points || 0}" aria-label="Story points" /></label>
                  <button class="btn sm ${card.timerStart ? 'danger' : 'primary'}" data-action="toggle-timer">${card.timerStart ? `${icon('x')} Stop timer` : `${icon('clock')} Start timer`}</button>
                  <span class="time-total" data-timer-display>${fmtDuration(cardTimeTotal(card))}${card.time?.estimate ? ` / ${card.time.estimate}h est.` : ''}</span>
                </div>
              </section>

              <section>
                <div class="section-title">${icon('link')} Linked cards <span class="muted-count">${(card.links || []).length || ''}</span><button class="btn ghost sm section-action" data-action="filter-connected" data-card-id="${card.id}" title="Show only cards connected to this one">${icon('filter')} Filter board</button></div>
                <div class="link-list">
                  ${(card.links || [])
                    .map((id) => {
                      const found = findCardById(state, id);
                      const linked = found?.card;
                      const type = card.linkTypes?.[id] || 'relates';
                      const label = { relates: '', blocks: 'blocks ', 'blocked-by': 'blocked by ', duplicates: 'dup of ' }[type];
                      return linked ? `<span class="link-chip">${esc(label)}${esc(linked.title)}${found.board.id !== board.id ? `<small class="link-board">${esc(found.board.title)}</small>` : ''}<button class="icon-btn small" data-action="remove-link" data-link-id="${id}" aria-label="Unlink ${esc(linked.title)}">${icon('x')}</button></span>` : '';
                    })
                    .join('') || '<div class="empty-note">No linked cards.</div>'}
                </div>
                <button class="btn ghost sm" data-action="card-links" style="margin-top:6px">${icon('plus')} Link a card</button>
              </section>

              <section>
                <div class="section-title">${icon('link')} Referenced by <span class="muted-count">${backlinksFor(card.id).length || ''}</span></div>
                <div class="link-list">
                  ${backlinksFor(card.id).map(({ board: sourceBoard, card: sourceCard, type }) => `<button class="link-chip backlink-chip" data-action="search-result" data-board-id="${sourceBoard.id}" data-card-id="${sourceCard.id}" title="Open ${esc(sourceCard.title)}">${icon('chevron')}<span>${esc(sourceCard.title)}</span><small class="link-board">${esc(sourceBoard.title)} · ${esc(type)}</small></button>`).join('') || '<div class="empty-note">No cards reference this one yet.</div>'}
                </div>
              </section>

              <section>
                <div class="section-title">${icon('check-square')} Subcards <span class="muted-count">${subcardStats(board, card).subs.length || ''}</span></div>
                ${subcardStats(board, card).steps ? `<div class="progress"><i style="width:${subcardStats(board, card).pct}%"></i></div>` : ''}
                <div class="link-list">
                  ${subcardStats(board, card).subs.map((s) => `<span class="link-chip">${esc(s.title)}<button class="icon-btn small" data-action="search-result" data-board-id="${board.id}" data-card-id="${s.id}" aria-label="Open ${esc(s.title)}">${icon('chevron')}</button></span>`).join('') || '<div class="empty-note">No subcards yet.</div>'}
                </div>
                <form class="inline-form" data-role="subcard-form">
                  <input type="text" data-role="subcard-input" placeholder="Add a subcard…" maxlength="140" />
                  <button class="btn sm" type="submit">Add</button>
                </form>
              </section>

              ${
                board.approvalRequired
                  ? `<section>
                      <div class="section-title">${icon('check')} Approvals</div>
                      <div class="approval-list">
                        ${(() => {
                          const chain = (board.approvalChain || []).length ? board.approvalChain : board.members.map((m) => m.id);
                          return chain.map((id, index) => {
                            const m = board.members.find((x) => x.id === id);
                            if (!m) return '';
                            const approved = (card.approvals || []).includes(id);
                            const ready = index === 0 || chain.slice(0, index).every((prev) => (card.approvals || []).includes(prev));
                            return `<button class="approval ${approved ? 'approved' : ''}" data-action="toggle-approval" data-member-id="${id}" ${ready ? '' : 'disabled title="Earlier approver is pending"'}>${avatar(m, 22)}<span>${index + 1}. ${esc(m.name)}</span>${approved ? icon('check') : ''}</button>`;
                          }).join('');
                        })()}
                      </div>
                      ${!(card.approvals || []).length ? '<p class="empty-note">This board requires approval before a card is considered done.</p>' : ''}
                    </section>`
                  : ''
              }

              ${(card.embeds || []).length ? `<section>
                <div class="section-title">${icon('link')} Embeds</div>
                ${card.embeds.map((url, i) => `<div class="embed-wrap"><iframe src="${esc(url)}" loading="lazy" title="Embed ${i + 1}" allow="fullscreen; camera; microphone"></iframe><button class="btn danger sm" data-action="remove-embed" data-embed-index="${i}">Remove</button></div>`).join('')}
              </section>` : ''}

              <section>
                <div class="section-title">${icon('heart')} Votes & reactions</div>
                <div class="vote-row">
                  <button class="btn sm ${(card.votes || []).includes('m_you') ? 'primary' : ''}" data-action="toggle-vote">
                    ${icon('heart')} ${(card.votes || []).length} vote${(card.votes || []).length === 1 ? '' : 's'}
                  </button>
                  ${reactionsHtml(card.reactions, 'card', card.id)}
                </div>
                ${(card.stickers || []).length ? `<div class="card-stickers">${card.stickers.map((s) => `<button class="sticker-chip" data-action="remove-sticker" data-emoji="${esc(s)}" aria-label="Remove ${esc(s)} sticker">${esc(s)}</button>`).join('')}</div>` : ''}
              </section>

              <section>
                <div class="section-title">
                  ${icon('check-square')} Checklist
                  <span class="muted-count" id="modal-check-count">${stats.done}/${stats.total}</span>
                  ${card.checklist.length ? `<button class="btn ghost sm" data-action="toggle-all-check" style="margin-left:auto">${stats.done === stats.total ? 'Mark all incomplete' : 'Mark all done'}</button>` : ''}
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
                        <button class="icon-btn small promote-item" data-action="promote-check" data-item-id="${item.id}" title="${item.cardId ? 'Open the card created from this item' : 'Convert to a card'}" aria-label="${item.cardId ? 'Open card' : 'Convert to card'}">${icon('board')}</button>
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
                        <span class="att-thumb" ${isImg && att.data ? `style="background-image:url('${att.data}')"` : isImg ? `data-blob-key="${esc(att.blobKey || att.id)}" data-blob-thumb="1" data-blob-role="bg"` : ''}>${isImg ? '' : icon('folder')}</span>
                        <div class="att-info">
                          <div class="att-name">${esc(att.name)}</div>
                          <div class="att-size">${formatBytes(att.size)}${isImg ? ' · image' : ''}</div>
                        </div>
                        <div class="att-actions">
                          <a class="icon-btn small" ${att.data ? `href="${att.data}"` : `data-blob-key="${esc(att.blobKey || att.id)}"`} download="${esc(att.name)}" title="Download" aria-label="Download ${esc(att.name)}">${icon('download')}</a>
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
                      ? (() => {
                          const renderComment = (c, depth = 0) => {
                            const replies = card.comments.filter((r) => r.parentId === c.id);
                            return `<div class="comment ${c.resolved ? 'resolved' : ''}" style="margin-left:${depth * 22}px">
                              ${authorAvatar(board, c.author)}
                              <div class="comment-body">
                                <div class="comment-head">
                                  <span class="comment-author">${esc(c.author)}</span>
                                  <span class="comment-time">${timeAgo(c.ts)}</span>
                                  ${c.resolved ? '<span class="resolved-tag">resolved</span>' : ''}
                                  <button class="icon-btn small" data-action="reply-comment" data-comment-id="${c.id}" title="Reply" aria-label="Reply">${icon('message')}</button>
                                  <button class="icon-btn small" data-action="resolve-comment" data-comment-id="${c.id}" title="Resolve" aria-label="Resolve">${icon('check')}</button>
                                  <button class="icon-btn small remove-item" data-action="remove-comment" data-comment-id="${c.id}" aria-label="Delete comment" style="margin-left:auto">${icon('x')}</button>
                                </div>
                                ${ui.editingComment === `${card.id}|${c.id}` ? `<textarea class="comment-edit" data-comment-edit="${c.id}" rows="3" aria-label="Edit comment">${esc(c.text)}</textarea>` : `<div class="comment-text markdown">${markdownToHtml(c.text, board)}</div>`}
                                ${c.video ? `<video class="comment-video" src="${c.video}" controls playsinline></video>` : ''}
                                <button class="icon-btn small" data-action="edit-comment" data-comment-id="${c.id}" title="Edit comment" aria-label="Edit comment">${icon('edit')}</button>
                                ${reactionsHtml(c.reactions, 'comment', c.id)}
                              </div>
                            </div>${replies.map((r) => renderComment(r, depth + 1)).join('')}`;
                          };
                          return card.comments.filter((c) => !c.parentId).map((c) => renderComment(c)).join('');
                        })()
                      : '<div class="empty-note">No comments yet. Start the conversation.</div>'
                  }
                </div>
                <form class="comment-form" data-role="comment-form">
                  ${authorAvatar(board, 'You')}
                  <div class="composer">
                    ${markdownToolbarHtml()}
                    <textarea data-role="comment-input" placeholder="${ui.commentReply ? 'Write a reply…' : 'Write a comment…'}" rows="2" aria-label="Comment"></textarea>
                    <div class="composer-actions">${ui.commentReply ? `<button class="btn ghost sm" type="button" data-action="cancel-reply">Cancel reply</button>` : ''}<button class="btn ghost sm" type="button" data-action="record-video">${icon('image')} Video</button><button class="btn primary sm" type="submit">Comment</button></div>
                  </div>
                </form>
              </section>

              <details class="activity-log">
                <summary>${icon('activity')} Activity <span class="muted-count">${(card.activity || []).length || ''}</span></summary>
                <div class="activity-entries">
                  ${
                    (card.activity || []).length
                      ? card.activity
                          .map(
                            (a) => `<div class="activity-entry">${icon(a.icon || 'activity')}<span>${esc(a.text)}</span><time>${timeAgo(a.ts)}</time></div>`
                          )
                          .join('')
                      : '<div class="empty-note">No activity recorded yet.</div>'
                  }
                </div>
              </details>
            </div>

            <aside class="modal-side">
              <div class="side-title">Add to card</div>
              <button class="side-btn" data-action="card-type">${icon('layers')} ${cardType(card) ? `Type · ${CARD_TYPE_META[cardType(card)].label}` : 'Set type'}</button>
              <button class="side-btn ${cardPriority(card) ? `priority-${cardPriority(card)}` : ''}" data-action="card-priority">${icon('flag')} ${cardPriority(card) ? `Priority · ${CARD_PRIORITY_META[cardPriority(card)].label}` : 'Set priority'}</button>
              <button class="side-btn" data-action="card-sprint">${icon('activity')} ${card.sprintId ? `Sprint · ${esc((board.sprints || []).find((s) => s.id === card.sprintId)?.title || 'Unknown')}` : 'Add to sprint'}</button>
              <button class="side-btn" data-action="card-assignee">${icon('user')} ${card.assignee ? `Assignee · ${esc(board.members.find((m) => m.id === card.assignee)?.name || 'Unknown')}` : 'Assign'}</button>
              <button class="side-btn" data-action="card-members">${icon('users')} Members</button>
              <button class="side-btn" data-action="card-labels">${icon('tag')} Labels</button>
              <button class="side-btn" data-action="card-due" ${card.due ? `style="color:${card.dueDone ? 'var(--ok)' : dueState(card) === 'overdue' ? 'var(--danger)' : 'var(--text)'}"` : ''}>
                ${icon(card.dueDone ? 'check' : 'clock')} ${esc(dueTxt)}${card.dueDone ? ' · done' : ''}
              </button>
              <button class="side-btn" data-action="card-start">${icon('calendar')} ${card.start ? `Starts · ${fmtDue(card.start)}` : 'Set start date'}</button>
              <button class="side-btn" data-action="card-stickers">${icon('sticker')} Stickers${card.stickers?.length ? ` · ${card.stickers.length}` : ''}</button>
              <button class="side-btn" data-action="card-location">${icon('pin')} ${card.geo ? esc(card.geo.label || 'Location') : 'Add location'}</button>
              <button class="side-btn" data-action="card-cover">${icon('image')} Cover</button>
              <button class="side-btn" data-action="card-attachment">${icon('paperclip')} Attachment</button>
              <button class="side-btn" data-action="card-embed">${icon('link')} Embed link</button>
              <button class="side-btn" data-action="popout-card">${icon('link')} Pop out card</button>
              <button class="side-btn" data-action="focus-checklist">${icon('check-square')} Checklist</button>
              <button class="side-btn" data-action="apply-checklist-template">${icon('check-square')} Checklist template</button>
              <button class="side-btn" data-action="card-time">${icon('clock')} Time ${cardTimeTotal(card) ? `· ${fmtDuration(cardTimeTotal(card))}` : ''}</button>
              <button class="side-btn" data-action="card-links">${icon('link')} Linked cards</button>
              <button class="side-btn" data-action="card-snooze">${icon('clock')} ${card.snoozedUntil ? `Snoozed · ${fmtDue(card.snoozedUntil)}` : 'Snooze'}</button>
              <button class="side-btn ${card.recurring ? 'active' : ''}" data-action="toggle-recurring">${icon('repeat')} ${card.recurring ? `Recurring · ${card.dueRecurrence || 'weekly'}` : 'Make recurring'}</button>
              <button class="side-btn ${card.watching ? 'active' : ''}" data-action="toggle-watch">${icon('bell')} ${card.watching ? 'Watching' : 'Watch card'}</button>
              <button class="side-btn ${(board.follows?.cards || []).includes(card.id) ? 'active' : ''}" data-action="toggle-follow">${icon('star')} ${(board.follows?.cards || []).includes(card.id) ? 'Following' : 'Follow'}</button>
              <button class="side-btn ${(state.dock || []).includes(card.id) ? 'active' : ''}" data-action="toggle-dock">${icon('grid')} ${(state.dock || []).includes(card.id) ? 'Unpin' : 'Pin to dock'}</button>
              <button class="side-btn" data-action="card-qr">${icon('link')} QR code</button>
              <button class="side-btn" data-action="ai-suggest">${icon('activity')} AI suggest</button>
              <button class="side-btn" data-action="card-move">${icon('move')} Move</button>
              <button class="side-btn" data-action="send-card">${icon('board')} Send to board</button>
              <div class="side-title">Actions</div>
              <button class="side-btn" data-action="duplicate-card">${icon('copy')} Duplicate</button>
              <button class="side-btn" data-action="archive-card">${icon('archive')} Archive</button>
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
    hydrateBlobs(root);
    renderCollabIndicators();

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
      let crdtSyncing = false;
      descEl.addEventListener('input', () => {
        if (!applyCrdtText(card, descEl.value)) card.desc = descEl.value;
        card.updatedAt = Date.now();
        save();
        postCrdt(card);
        const doc = crdtDocs.get(card.id);
        if (doc && channel) {
          try {
            channel.postMessage({ type: 'crdt', cardId: card.id, docKey: 'desc', update: crdtSnapshot(card, 'desc') });
          } catch (err) { /* ignore */ }
        }
      });
      const text = crdtText(card);
      if (text) {
        text.observe(() => {
          if (crdtSyncing) return;
          card.desc = text.toString();
          card.crdt = crdtSnapshot(card);
          crdtSyncing = true;
          descEl.value = card.desc;
          autosize(descEl, 400);
          crdtSyncing = false;
        });
      }
      descEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation(); // blur only — don't let the global handler close the card
          descEl.blur();
        }
      });
    }

    const estimate = $('[data-time-estimate]', root);
    estimate?.addEventListener('change', () => {
      card.time ||= { estimate: 0, entries: [] };
      card.time.estimate = Math.max(0, Number(estimate.value) || 0);
      card.updatedAt = Date.now();
      logCard(card, `You set the estimate to ${card.time.estimate}h`, 'clock');
      save();
    });

    const pointsInput = $('[data-card-points]', root);
    pointsInput?.addEventListener('change', () => {
      card.points = Math.max(0, Number(pointsInput.value) || 0);
      card.updatedAt = Date.now();
      logCard(card, `You set ${card.points} story points`, 'activity');
      save();
    });

    $$('[data-field-value]', root).forEach((input) => {
      const commit = () => {
        const field = (board.fields || []).find((f) => f.id === input.dataset.fieldValue);
        if (!field) return;
        let value = input.type === 'checkbox' ? input.checked : input.value;
        if (field.type === 'date') value = value ? new Date(`${value}T12:00:00`).getTime() : null;
        else if (field.type === 'number' && value !== '') value = Number(value);
        if (!card.fieldValues) card.fieldValues = {};
        if (value === '' || value == null || value === false) delete card.fieldValues[field.id];
        else card.fieldValues[field.id] = value;
        card.updatedAt = Date.now();
        logCard(card, `You updated “${field.name}”`, 'align');
        save();
        if (field.type === 'checkbox') renderModal();
      };
      input.addEventListener('input', commit);
      input.addEventListener('change', commit);
    });

    $$('[data-field-multi]', root).forEach((input) => {
      input.addEventListener('change', () => {
        const field = (board.fields || []).find((f) => f.id === input.dataset.fieldMulti);
        if (!field) return;
        const selected = $$('[data-field-multi]', root)
          .filter((box) => box.dataset.fieldMulti === field.id && box.checked)
          .map((box) => box.dataset.option);
        card.fieldValues ||= {};
        if (selected.length) card.fieldValues[field.id] = selected;
        else delete card.fieldValues[field.id];
        card.updatedAt = Date.now();
        logCard(card, `You updated “${field.name}”`, 'align');
        save();
      });
    });

    $$('.md-toolbar [data-md]', root).forEach((btn) =>
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const area = btn.closest('.md-toolbar')?.nextElementSibling?.querySelector?.('textarea') || btn.closest('.composer')?.querySelector('textarea');
        const kind = btn.dataset.md;
        const pairs = {
          bold: ['**', '**', 'bold text'],
          italic: ['*', '*', 'italic text'],
          link: ['[', '](https://example.com)', 'link text'],
          list: ['\n- ', '', 'list item'],
          task: ['\n- [ ] ', '', 'task item'],
          code: ['`', '`', 'code'],
        };
        const [before, after, placeholder] = pairs[kind] || ['', '', ''];
        wrapSelection(area, before, after, placeholder);
      })
    );

    const subcardForm = $('[data-role="subcard-form"]', root);
    subcardForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('[data-role="subcard-input"]', subcardForm);
      const title = input.value.trim();
      if (!title) return;
      const now = Date.now();
      const sub = {
        id: uid('c'), title, desc: '', labels: [], due: null, dueDone: false, members: [], checklist: [],
        comments: [], attachments: [], activity: [], fieldValues: {}, time: { estimate: 0, entries: [] },
        links: [], votes: [], reactions: {}, approvals: [], parentId: card.id, sprintId: card.sprintId || null,
        snoozedUntil: null, cover: null, createdAt: now, updatedAt: now,
      };
      list.cards.push(sub);
      logCard(card, `You added subcard “${title}”`, 'check-square');
      save('Subcard added');
      render();
      renderModal();
    });

    $$('[data-comment-edit]', root).forEach((area) =>
      area.addEventListener('input', () => {
        const key = `comment:${area.dataset.commentEdit}`;
        applyCrdtText(card, area.value, key);
        const comment = card.comments.find((c) => c.id === area.dataset.commentEdit);
        if (comment) comment.crdt = crdtSnapshot(card, key);
        card.updatedAt = Date.now();
        save();
        const doc = crdtDocs.get(crdtKey(card, key));
        if (doc && channel) {
          try {
            channel.postMessage({ type: 'crdt', cardId: card.id, docKey: key, update: crdtSnapshot(card, key) });
          } catch (err) { /* ignore */ }
        }
        postCrdt(card, key);
      })
    );

    const checkForm = $('[data-role="checklist-form"]', root);
    checkForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('[data-role="checklist-input"]', checkForm);
      const text = input.value.trim();
      if (!text) return;
      card.checklist.push({ id: uid('chk'), text, done: false });
      logCard(card, `You added “${text}” to the checklist`, 'check-square');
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
        const aliases = mentionAliases(board);
        const mentionIds = new Set();
        if (aliases.length) {
          const re = new RegExp(`@(${aliases.map((a) => escapeRegExp(a.alias)).join('|')})(?![\\w])`, 'gi');
          let hit;
          while ((hit = re.exec(text))) {
            const entry = aliases.find((a) => a.alias.toLowerCase() === hit[1].toLowerCase());
            if (entry) mentionIds.add(entry.id);
          }
        }
        const mentions = [...mentionIds];
        const comment = { id: uid('cm'), author: 'You', text, ts: Date.now(), mentions, parentId: ui.commentReply || null, resolved: false };
        card.comments.push(comment);
        applyCrdtText(card, text, `comment:${comment.id}`);
        comment.crdt = crdtSnapshot(card, `comment:${comment.id}`);
        ui.commentReply = null;
        card.updatedAt = Date.now();
        logCard(card, 'You added a comment', 'message');
        logActivity(board, `You commented on “${card.title}”`, 'message', '', card.id);
        mentions.forEach((id) => {
          const member = board.members.find((m) => m.id === id);
          const text = id === 'm_you' ? `You were mentioned in “${card.title}”` : `You mentioned ${member?.name || 'a member'} in “${card.title}”`;
          logActivity(board, text, 'at', id);
        });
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
      let lastTyping = 0;
      ta.addEventListener('input', () => {
        if (Date.now() - lastTyping > 1200) {
          lastTyping = Date.now();
          postCollab('typing', card.id);
        }
        const match = ta.value.slice(0, ta.selectionStart).match(/@([^\s@]*)$/);
        if (!match) {
          if (activePopover?.classList.contains('mention-pop')) closePopover();
          return;
        }
        const q = match[1].toLowerCase();
        const members = board.members.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 6);
        if (!members.length) {
          if (activePopover?.classList.contains('mention-pop')) closePopover();
          return;
        }
        openPopover(
          ta,
          `<div class="menu">${members
            .map((m) => `<button class="menu-item" data-mention="${esc(m.name)}">${avatar(m, 22)}<span>${esc(m.name)}</span></button>`)
            .join('')}</div>`,
          {
            className: 'mention-pop',
            onMount(pop) {
              $$('[data-mention]', pop).forEach((btn) =>
                btn.addEventListener('click', () => {
                  const name = btn.dataset.mention;
                  ta.value = ta.value.replace(/@([^\s@]*)$/, `@${name} `);
                  closePopover();
                  ta.focus();
                })
              );
            },
          }
        );
      });
    }
  }
