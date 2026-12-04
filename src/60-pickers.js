/* Flowboard — 60-pickers.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ card pickers ------------------------------ */
  function openLabelPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Labels</div>
       <div data-label-list>
         ${
           board.labels.length
             ? board.labels
                 .map(
                   (l) => `<label class="check-row"><input type="checkbox" data-pick-label="${l.id}" ${card.labels.includes(l.id) ? 'checked' : ''} /><span class="label-pill" style="${labelPillStyle(l.color)}">${esc(l.name)}</span></label>`
                 )
                 .join('')
             : '<div class="empty-note" style="padding:0 6px 6px">No labels yet — create one below.</div>'
         }
       </div>
       <div class="menu-sep"></div>
       <div class="popover-title">Create label</div>
       <div class="field"><input type="text" data-new-label placeholder="Label name" maxlength="24" autocomplete="off" /></div>
       <div class="swatches" data-new-label-colors>
         ${LABEL_COLORS.map((c, i) => `<button class="swatch ${i === 0 ? 'selected' : ''}" data-label-color="${c}" style="background:${c}" aria-label="Color ${i + 1}"></button>`).join('')}
       </div>
       <div class="popover-actions"><button class="btn primary sm" data-create-label>Create label</button></div>`,
      {
        onMount(pop) {
          let color = LABEL_COLORS[0];
          $$('[data-pick-label]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.pickLabel;
              card.labels = cb.checked ? [...new Set([...card.labels, id])] : card.labels.filter((x) => x !== id);
              logCard(card, `${cb.checked ? 'Added' : 'Removed'} a label`, 'tag');
              if (cb.checked) runRules(board, { type: 'label-added', card, label: board.labels.find((l) => l.id === id) });
              card.updatedAt = Date.now();
              save();
              render();
              const el = $('#modal-labels');
              if (el) el.innerHTML = `${labelChipsHtml(board, card)}<button class="chip-add" data-action="card-labels">${icon('plus')} Add</button>`;
            })
          );
          $$('[data-label-color]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              color = btn.dataset.labelColor;
              $$('[data-label-color]', pop).forEach((b) => b.classList.toggle('selected', b === btn));
            })
          );
          const nameInput = $('[data-new-label]', pop);
          const create = () => {
            const name = nameInput.value.trim();
            if (!name) {
              nameInput.focus();
              return;
            }
            const label = { id: uid('lb'), name, color };
            board.labels.push(label);
            card.labels.push(label.id);
            card.updatedAt = Date.now();
            logActivity(board, `You created label “${name}”`, 'tag');
            save();
            closePopover();
            render();
            renderModal();
            toast(`Label “${name}” created`);
          };
          $('[data-create-label]', pop).addEventListener('click', create);
          nameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') create();
          });
        },
      }
    );
  }

  function openMembersPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Members</div>
       ${
         board.members.length
           ? board.members
               .map(
                 (m) => `<label class="check-row"><input type="checkbox" data-pick-member="${m.id}" ${card.members.includes(m.id) ? 'checked' : ''} />${avatar(m, 24)}<span class="grow">${esc(m.name)}</span></label>`
               )
               .join('')
           : '<div class="empty-note" style="padding:0 6px 6px">No members yet.</div>'
       }
       <div class="popover-actions"><button class="btn ghost sm" data-manage-members>${icon('users')} Manage board members</button></div>`,
      {
        onMount(pop) {
          $$('[data-pick-member]', pop).forEach((cb) =>
            cb.addEventListener('change', () => {
              const id = cb.dataset.pickMember;
              card.members = cb.checked ? [...new Set([...card.members, id])] : card.members.filter((x) => x !== id);
              logCard(card, `${cb.checked ? 'Added' : 'Removed'} a member`, 'user');
              card.updatedAt = Date.now();
              save();
              render();
              const el = $('#modal-members');
              if (el) el.innerHTML = `${memberChipsHtml(board, card)}<button class="chip-add" data-action="card-members">${icon('plus')} Add</button>`;
            })
          );
          $('[data-manage-members]', pop).addEventListener('click', () => {
            closePopover();
            openMembersDialog();
          });
        },
      }
    );
  }

  function openLinkPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const all = [];
    state.boards.forEach((sourceBoard) => {
      sourceBoard.lists.forEach((list) => {
        list.cards.forEach((item) => {
          if (item.id !== card.id && !item.archived) all.push({ board: sourceBoard, list, card: item });
        });
      });
    });
    openPopover(
      anchor,
      `<div class="popover-title">Link a card</div>
       <div class="field"><label for="linkType">Relationship</label><select id="linkType" data-link-type>
         <option value="relates">relates to</option>
         <option value="blocks">blocks</option>
         <option value="blocked-by">is blocked by</option>
         <option value="duplicates">duplicates</option>
       </select></div>
       <div class="field"><input type="text" data-link-search placeholder="Search cards across boards…" /></div>
       <div class="menu" data-link-results></div>`,
      {
        className: 'link-pop',
        onMount(pop) {
          const results = $('[data-link-results]', pop);
          const search = $('[data-link-search]', pop);
          const paint = () => {
            const q = search.value.trim().toLowerCase();
            const filtered = all.filter(({ board: sourceBoard, card: item }) => !q || `${item.title} ${sourceBoard.title}`.toLowerCase().includes(q));
            results.innerHTML = filtered.length
              ? filtered
                  .slice(0, 100)
                  .map(
                    ({ board: sourceBoard, card: item }) =>
                      `<button class="menu-item" data-link-card="${item.id}">${icon('link')}<span>${esc(item.title)}<small class="link-board"> · ${esc(sourceBoard.title)}</small></span>${card.links?.includes(item.id) ? icon('check') : ''}</button>`
                  )
                  .join('')
              : '<div class="empty-note" style="padding:8px 12px">No matching cards.</div>';
          };
          search.addEventListener('input', paint);
          paint();
          results.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-link-card]');
            if (!btn) return;
            const id = btn.dataset.linkCard;
            const found = findCardById(state, id);
            if (!found) return;
            const linked = found.card;
            const has = card.links?.includes(id);
            const type = $('[data-link-type]', pop).value;
            const inverse = { relates: 'relates', blocks: 'blocked-by', 'blocked-by': 'blocks', duplicates: 'duplicates' }[type];
            if (has) {
              card.links = card.links.filter((x) => x !== id);
              linked.links = (linked.links || []).filter((x) => x !== card.id);
              if (card.linkTypes) delete card.linkTypes[id];
              if (linked.linkTypes) delete linked.linkTypes[card.id];
            } else {
              card.links = [...new Set([...(card.links || []), id])];
              linked.links = [...new Set([...(linked.links || []), card.id])];
              card.linkTypes ||= {};
              linked.linkTypes ||= {};
              card.linkTypes[id] = type;
              linked.linkTypes[card.id] = inverse;
            }
            logCard(card, `${has ? 'Unlinked' : `Linked as ${type}`} “${linked.title}”`, 'link');
            if (found.board.id !== board.id) {
              logActivity(found.board, `You linked “${linked.title}” to a card on ${board.title}`, 'link', '', linked.id);
            }
            closePopover();
            save();
            render();
            renderModal();
            toast(has ? 'Card unlinked' : 'Cards linked');
          });
        },
      }
    );
  }

  function openDuePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Due date</div>
       <div class="field"><input type="date" data-due-input value="${card.due ? toISODate(card.due) : ''}" /></div>
       <div class="field"><label for="dueTime">Time</label><input id="dueTime" type="time" data-due-time value="${card.due ? new Date(card.due).toTimeString().slice(0, 5) : '12:00'}" /></div>
       <div class="field"><label for="dueRepeat">Repeat</label>
         <select id="dueRepeat" data-due-repeat>
           <option value="" ${!card.dueRecurrence ? 'selected' : ''}>No repeat</option>
           <option value="daily" ${card.dueRecurrence === 'daily' ? 'selected' : ''}>Daily</option>
           <option value="weekly" ${card.dueRecurrence === 'weekly' ? 'selected' : ''}>Weekly</option>
           <option value="monthly" ${card.dueRecurrence === 'monthly' ? 'selected' : ''}>Monthly</option>
         </select>
       </div>
       <label class="check-row"><input type="checkbox" data-due-done ${card.dueDone ? 'checked' : ''} ${card.due ? '' : 'disabled'} /> Mark complete</label>
       <label class="check-row"><input type="checkbox" data-due-remind ${card.remind ? 'checked' : ''} /> Remind me before due</label>
       <div class="popover-actions">
         <button class="btn primary sm" data-due-save>Save</button>
         <button class="btn ghost sm" data-due-suggest>Suggest date</button>
         <button class="btn ghost sm" data-due-remove>Remove</button>
       </div>`,
      {
        onMount(pop) {
          const input = $('[data-due-input]', pop);
          const done = $('[data-due-done]', pop);
          input.addEventListener('change', () => {
            done.disabled = !input.value;
          });
          $('[data-due-suggest]', pop).addEventListener('click', async () => {
            toast('Predicting…');
            const ai = await aiComplete(`Card: ${card.title}\nBoard: ${board.title}\nCurrent due: ${card.due ? toISODate(card.due) : 'none'}\nSuggest a realistic due date (YYYY-MM-DD) based on typical cycles.`);
            const match = ai?.match(/\d{4}-\d{2}-\d{2}/);
            const stamp = match ? new Date(`${match[0]}T12:00:00`).getTime() : predictDue(board, card);
            input.value = toISODate(stamp);
            toast(`Suggested ${toISODate(stamp)}`);
          });
          $('[data-due-save]', pop).addEventListener('click', () => {
            if (!input.value) {
              toast('Pick a date first.');
              return;
            }
            const time = $('[data-due-time]', pop).value || '12:00';
            card.due = new Date(`${input.value}T${time}:00`).getTime();
            card.dueRecurrence = $('[data-due-repeat]', pop).value;
            card.dueDone = done.checked;
            card.remind = $('[data-due-remind]', pop).checked;
            board.lists.flatMap((l) => l.cards).forEach((other) => {
              if ((other.linkTypes || {})[card.id] === 'blocked-by' && other.due && other.due < card.due) {
                other.due = card.due;
                logCard(other, `Due date moved because “${card.title}” changed`, 'calendar');
              }
            });
            if (card.remind && typeof Notification !== 'undefined' && Notification.permission === 'default') {
              Notification.requestPermission().catch(() => {});
            }
            if (card.recurring && card.dueDone) {
              // Recurring cards stay completed; a fresh occurrence is generated.
              const list = board.lists.find((l) => l.cards.some((c) => c.id === card.id));
              const next = spawnRecurring(board, list, card);
              if (next) toast(`Next occurrence: ${fmtDue(next.due)}`);
            } else if (card.dueDone && card.dueRecurrence) {
              // A repeating due date rolls forward instead of clearing.
              card.due = nextRecurrence(card.due, card.dueRecurrence);
              card.dueDone = false;
              toast('Due date rolled forward');
            }
            card.updatedAt = Date.now();
            logCard(card, `You set the due date to ${fmtDue(card.due)}`, 'calendar');
            logActivity(board, `You set a due date on “${card.title}”`, 'calendar', '', card.id);
            save();
            closePopover();
            render();
            renderModal();
          });
          $('[data-due-remove]', pop).addEventListener('click', () => {
            card.due = null;
            card.dueDone = false;
            card.dueRecurrence = '';
            logCard(card, 'You removed the due date', 'calendar');
            card.updatedAt = Date.now();
            save();
            closePopover();
            render();
            renderModal();
          });
        },
      }
    );
  }

  function openSprintPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Sprint</div>
       <div class="menu">
         <button class="menu-item" data-sprint="">${icon('board')}<span>No sprint</span>${!card.sprintId ? icon('check') : ''}</button>
         ${(board.sprints || []).map((s) => `<button class="menu-item" data-sprint="${s.id}">${icon('activity')}<span>${esc(s.title)}</span>${card.sprintId === s.id ? icon('check') : ''}</button>`).join('') || '<div class="empty-note" style="padding:8px 12px">No sprints yet.</div>'}
       </div>`,
      {
        onMount(pop) {
          $$('[data-sprint]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              card.sprintId = btn.dataset.sprint || null;
              logCard(card, card.sprintId ? `You added this card to ${(board.sprints || []).find((s) => s.id === card.sprintId)?.title}` : 'You removed this card from its sprint', 'activity');
              closePopover();
              save('Sprint updated');
              render();
              renderModal();
            })
          );
        },
      }
    );
  }

  function openAssigneePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Assignee</div>
       <div class="menu">
         <button class="menu-item" data-assignee="">${icon('user')}<span>Unassigned</span>${!card.assignee ? icon('check') : ''}</button>
         ${board.members.map((m) => `<button class="menu-item" data-assignee="${m.id}">${avatar(m, 22)}<span>${esc(m.name)}</span>${card.assignee === m.id ? icon('check') : ''}</button>`).join('')}
       </div>`,
      {
        onMount(pop) {
          $$('[data-assignee]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              const id = btn.dataset.assignee || null;
              card.assignee = id;
              if (id && !card.members.includes(id)) card.members.push(id);
              logCard(card, id ? `You assigned this card to ${board.members.find((m) => m.id === id)?.name || 'a member'}` : 'You removed the assignee', 'user');
              closePopover();
              save('Assignee updated');
              render();
              renderModal();
            })
          );
        },
      }
    );
  }

  function openSnoozePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const tomorrow = new Date(Date.now() + DAY);
    const nextWeek = new Date(Date.now() + 7 * DAY);
    openPopover(
      anchor,
      `<div class="popover-title">Snooze until</div>
       <div class="field"><input type="date" data-snooze-input value="${card.snoozedUntil ? toISODate(card.snoozedUntil) : toISODate(tomorrow.getTime())}" /></div>
       <div class="popover-actions">
         <button class="btn sm" data-snooze-quick="1">Tomorrow</button>
         <button class="btn sm" data-snooze-quick="7">Next week</button>
         <button class="btn ghost sm" data-snooze-wake>Wake now</button>
       </div>
       <div class="popover-actions"><button class="btn primary sm" data-snooze-save>Snooze</button></div>`,
      {
        onMount(pop) {
          const input = $('[data-snooze-input]', pop);
          const setUntil = (days) => {
            const d = new Date(Date.now() + days * DAY);
            d.setHours(9, 0, 0, 0);
            card.snoozedUntil = d.getTime();
            logCard(card, `You snoozed this card until ${fmtDue(card.snoozedUntil)}`, 'clock');
            closePopover();
            save(`Card snoozed until ${fmtDue(card.snoozedUntil)}`);
            ui.modal = null;
            renderModal();
            render();
          };
          $$('[data-snooze-quick]', pop).forEach((b) => b.addEventListener('click', () => setUntil(Number(b.dataset.snoozeQuick))));
          $('[data-snooze-save]', pop).addEventListener('click', () => {
            if (!input.value) return toast('Pick a date first.');
            const d = new Date(`${input.value}T09:00:00`);
            setUntil(Math.round((d.getTime() - Date.now()) / DAY));
          });
          $('[data-snooze-wake]', pop).addEventListener('click', () => {
            delete card.snoozedUntil;
            closePopover();
            save('Card woke up');
            render();
            renderModal();
          });
        },
      }
    );
  }

  function openCoverPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const images = card.attachments.filter((a) => a.type.startsWith('image/'));
    openPopover(
      anchor,
      `<div class="popover-title">Cover</div>
       <div class="cover-options">
         ${COVER_COLORS.map((c) => `<button class="cover-option" data-cover-color="${c}" style="background:${c}" aria-label="Cover color"></button>`).join('')}
       </div>
       ${
         images.length
           ? `<div class="popover-title" style="padding-top:8px">From attachments</div>
              <div class="cover-options">
                ${images.map((a) => `<button class="cover-thumb" data-cover-att="${a.id}" ${a.data ? `style="background-image:url('${a.data}')"` : `data-blob-key="${esc(a.blobKey || a.id)}" data-blob-thumb="1" data-blob-role="bg"`} aria-label="${esc(a.name)}"></button>`).join('')}
              </div>`
           : ''
       }
       <div class="popover-actions"><button class="btn ghost sm" data-cover-remove>Remove cover</button></div>`,
      {
        onMount(pop) {
          $$('[data-cover-color]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              card.cover = { type: 'color', value: btn.dataset.coverColor };
              card.updatedAt = Date.now();
              save();
              closePopover();
              render();
              renderModal();
            })
          );
          $$('[data-cover-att]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              const att = card.attachments.find((a) => a.id === btn.dataset.coverAtt);
              if (!att) return;
              card.cover = { type: 'image', value: att.data || att.blobKey || att.id };
              card.updatedAt = Date.now();
              save();
              closePopover();
              render();
              renderModal();
            })
          );
          $('[data-cover-remove]', pop).addEventListener('click', () => {
            card.cover = null;
            card.updatedAt = Date.now();
            save();
            closePopover();
            render();
            renderModal();
          });
        },
      }
    );
  }

  function openMovePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card, list } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Move card</div>
       ${board.lists
         .map(
           (l) => `<button class="menu-item" data-move-to="${l.id}" ${l.id === list.id ? 'style="opacity:.55"' : ''}>${icon('board')}<span>${esc(l.title)}</span>${l.id === list.id ? '<span class="muted" style="margin-left:auto;font-size:11px">current</span>' : ''}</button>`
         )
         .join('')}`,
      {
        onMount(pop) {
          $$('[data-move-to]', pop).forEach((btn) =>
            btn.addEventListener('click', () => {
              const targetId = btn.dataset.moveTo;
              if (targetId === list.id) {
                closePopover();
                return;
              }
              const to = board.lists.find((l) => l.id === targetId);
              if (!to) return;
              list.cards = list.cards.filter((c) => c.id !== card.id);
              to.cards.push(card);
              card.updatedAt = Date.now();
              logActivity(board, `You moved “${card.title}” from ${list.title} to ${to.title}`, 'move', '', card.id);
              save();
              closePopover();
              render();
              renderModal();
              toast(`Moved to ${to.title}`);
            })
          );
        },
      }
    );
  }

  /* ------------------------------ new card pickers ------------------------------ */
  const STICKER_EMOJIS = ['⭐', '🔥', '💡', '🚀', '✅', '🎯', '📌', '🐛', '❤️', '👍', '🎉', '⚠️', '📝', '🧩', '🔒', '💎', '🌱', '☕'];

  function openStartPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Start date</div>
       <div class="field"><input type="date" data-start-input value="${card.start ? toISODate(card.start) : ''}" aria-label="Start date" /></div>
       <div class="popover-actions">
         <button class="btn primary sm" data-start-save>Save</button>
         <button class="btn ghost sm" data-start-remove>Remove</button>
       </div>`,
      {
        onMount(pop) {
          $('[data-start-save]', pop).addEventListener('click', () => {
            const value = $('[data-start-input]', pop).value;
            if (!value) return toast('Pick a date first.');
            card.start = new Date(`${value}T09:00:00`).getTime();
            card.updatedAt = Date.now();
            logCard(card, `You set the start date to ${fmtDue(card.start)}`, 'calendar');
            save();
            closePopover();
            render();
            renderModal();
          });
          $('[data-start-remove]', pop).addEventListener('click', () => {
            card.start = null;
            logCard(card, 'You removed the start date', 'calendar');
            card.updatedAt = Date.now();
            save();
            closePopover();
            render();
            renderModal();
          });
        },
      }
    );
  }

  function openStickerPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { card } = ctx;
    card.stickers ||= [];
    openPopover(
      anchor,
      `<div class="popover-title">Stickers</div>
       <div class="sticker-picker">${STICKER_EMOJIS.map((emoji) => `<button class="sticker-option ${card.stickers.includes(emoji) ? 'active' : ''}" data-sticker-emoji="${esc(emoji)}" aria-label="Toggle ${esc(emoji)} sticker">${esc(emoji)}</button>`).join('')}</div>
       <p class="empty-note">Click a sticker to add or remove it.</p>`,
      {
        onMount(pop) {
          $$('[data-sticker-emoji]', pop).forEach((btn) => btn.addEventListener('click', () => {
            const emoji = btn.dataset.stickerEmoji;
            const index = card.stickers.indexOf(emoji);
            if (index >= 0) card.stickers.splice(index, 1);
            else card.stickers.push(emoji);
            card.updatedAt = Date.now();
            logCard(card, `You ${index >= 0 ? 'removed' : 'added'} the ${emoji} sticker`, 'heart');
            save();
            closePopover();
            render();
            renderModal();
          }));
        },
      }
    );
  }

  function openLocationPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    openPopover(
      anchor,
      `<div class="popover-title">Card location</div>
       <div class="field"><label for="geoLabel">Label</label><input id="geoLabel" data-geo-label value="${esc(card.geo?.label || '')}" placeholder="e.g. Berlin" /></div>
       <div class="field"><label for="geoLat">Latitude</label><input id="geoLat" data-geo-lat type="number" step="any" min="-90" max="90" value="${card.geo?.lat ?? ''}" /></div>
       <div class="field"><label for="geoLng">Longitude</label><input id="geoLng" data-geo-lng type="number" step="any" min="-180" max="180" value="${card.geo?.lng ?? ''}" /></div>
       <div class="popover-actions">
         <button class="btn primary sm" data-geo-save>Save</button>
         <button class="btn ghost sm" data-geo-remove>Remove</button>
       </div>`,
      {
        onMount(pop) {
          $('[data-geo-save]', pop).addEventListener('click', () => {
            const lat = Number($('[data-geo-lat]', pop).value);
            const lng = Number($('[data-geo-lng]', pop).value);
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
              return toast('Enter a valid latitude and longitude.');
            }
            card.geo = { lat, lng, label: $('[data-geo-label]', pop).value.trim() || `${lat.toFixed(2)}, ${lng.toFixed(2)}` };
            card.updatedAt = Date.now();
            logCard(card, `You set the location to ${card.geo.label}`, 'pin');
            logActivity(board, `You located “${card.title}” at ${card.geo.label}`, 'pin');
            save();
            closePopover();
            render();
            renderModal();
          });
          $('[data-geo-remove]', pop).addEventListener('click', () => {
            card.geo = null;
            card.updatedAt = Date.now();
            save();
            closePopover();
            render();
            renderModal();
          });
        },
      }
    );
  }

  function openChecklistTemplatePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const templates = board.checklistTemplates || [];
    if (!templates.length) return toast('No checklist templates yet — add one in the board menu.');
    openPopover(
      anchor,
      `<div class="popover-title">Apply checklist template</div>
       <div class="template-list">${templates.map((t) => `<button class="menu-item" data-checklist-template="${esc(t.id)}">${icon('check-square')}<span>${esc(t.title)}</span><small>${(t.items || []).length} items</small></button>`).join('')}</div>`,
      {
        onMount(pop) {
          $$('[data-checklist-template]', pop).forEach((btn) => btn.addEventListener('click', () => {
            const template = templates.find((t) => t.id === btn.dataset.checklistTemplate);
            if (!template) return;
            (template.items || []).forEach((text) => card.checklist.push({ id: uid('chk'), text, done: false }));
            card.updatedAt = Date.now();
            logCard(card, `You applied the “${template.title}” checklist template`, 'check');
            save();
            closePopover();
            render();
            renderModal();
            toast(`Added ${(template.items || []).length} checklist items`);
          }));
        },
      }
    );
  }
