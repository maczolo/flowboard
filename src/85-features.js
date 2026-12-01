/* Flowboard — 85-features.js
   Optional power features layered on the classic core: card types & priority,
   WIP limits, dependency graphs, sprint flow charts, activity heatmap,
   external calendar sync, cloud templates/audit and list virtualization.
   Loaded before 90-events.js so render helpers are available. */
'use strict';

  /* ------------------------------ card type & priority ------------------------------ */
  const CARD_TYPE_META = {
    task: { label: 'Task', icon: 'check-square' },
    bug: { label: 'Bug', icon: 'alert' },
    feature: { label: 'Feature', icon: 'sparkle' },
    epic: { label: 'Epic', icon: 'layers' },
  };
  const CARD_PRIORITY_META = {
    low: { label: 'Low', rank: 1 },
    medium: { label: 'Medium', rank: 2 },
    high: { label: 'High', rank: 3 },
    urgent: { label: 'Urgent', rank: 4 },
  };

  function cardType(card) {
    return card?.type && CARD_TYPE_META[card.type] ? card.type : '';
  }

  function cardPriority(card) {
    return card?.priority && CARD_PRIORITY_META[card.priority] ? card.priority : '';
  }

  function priorityRank(card) {
    return CARD_PRIORITY_META[cardPriority(card)]?.rank || 0;
  }

  function cardTypeBadge(card) {
    const type = cardType(card);
    if (!type) return '';
    const meta = CARD_TYPE_META[type];
    return `<span class="badge type-badge type-${type}" title="Type: ${meta.label}">${icon(meta.icon)}${meta.label}</span>`;
  }

  function priorityBadge(card) {
    const priority = cardPriority(card);
    if (!priority) return '';
    const meta = CARD_PRIORITY_META[priority];
    return `<span class="badge priority-badge priority-${priority}" title="Priority: ${meta.label}">${icon('flag')}${meta.label}</span>`;
  }

  function blockedBadge(board, card) {
    if (typeof isCardBlocked !== 'function') return '';
    const blockers = isCardBlocked(board, card);
    if (!blockers.length) return '';
    return `<span class="badge due-overdue" title="Blocked by ${esc(blockers.map((b) => b.title).join(', '))}">${icon('lock')}Blocked</span>`;
  }

  function openCardTypePicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { card } = ctx;
    openMenu(anchor, [
      { label: 'No type', icon: 'x', onSelect: () => setCardType(card, '') },
      ...Object.entries(CARD_TYPE_META).map(([id, meta]) => ({
        label: meta.label,
        icon: meta.icon,
        onSelect: () => setCardType(card, id),
      })),
    ]);
  }

  function setCardType(card, type) {
    card.type = type;
    card.updatedAt = Date.now();
    logCard(card, type ? `You set the card type to ${CARD_TYPE_META[type].label}` : 'You cleared the card type', 'layers');
    save();
    render();
    renderModal();
  }

  function openCardPriorityPicker(anchor) {
    const ctx = modalContext();
    if (!ctx) return;
    const { card } = ctx;
    openMenu(anchor, [
      { label: 'No priority', icon: 'x', onSelect: () => setCardPriority(card, '') },
      ...Object.entries(CARD_PRIORITY_META).map(([id, meta]) => ({
        label: meta.label,
        icon: 'flag',
        onSelect: () => setCardPriority(card, id),
      })),
    ]);
  }

  function setCardPriority(card, priority) {
    card.priority = priority;
    card.updatedAt = Date.now();
    logCard(card, priority ? `You set the priority to ${CARD_PRIORITY_META[priority].label}` : 'You cleared the priority', 'flag');
    save();
    render();
    renderModal();
  }

  /* ------------------------------ WIP limits ------------------------------ */
  function listWipLimit(list) {
    return Math.max(0, Number(list?.wipLimit) || 0);
  }

  function listActiveCount(list) {
    return (list?.cards || []).filter((card) => !card.archived).length;
  }

  function wipBadge(list) {
    const limit = listWipLimit(list);
    if (!limit) return '';
    const count = listActiveCount(list);
    const tone = count > limit ? 'over' : count === limit ? 'full' : '';
    return `<span class="wip-badge ${tone}" title="Work in progress: ${count} of ${limit}">${count}/${limit}</span>`;
  }

  function wipBlocksMove(board, card, targetList) {
    const limit = listWipLimit(targetList);
    if (!limit) return '';
    const already = targetList.cards.some((c) => c.id === card.id);
    if (already) return '';
    const count = listActiveCount(targetList);
    if (count >= limit) return `“${targetList.title}” is at its WIP limit (${count}/${limit}). Finish something first.`;
    return '';
  }

  function openWipDialog(listId) {
    const board = activeBoard();
    const list = board?.lists.find((l) => l.id === listId);
    if (!list) return;
    openDialog(
      `<h2>WIP limit</h2>
       <p>Cap how many cards can sit in <strong>${esc(list.title)}</strong> at once.</p>
       <div class="field"><label for="wipLimit">Maximum cards (0 = no limit)</label><input id="wipLimit" data-wip-input type="number" min="0" max="999" value="${listWipLimit(list)}" /></div>
       <p class="empty-note">Drops into this list are blocked once the limit is reached.</p>
       <div class="dialog-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" data-wip-save>Save limit</button></div>`,
      {
        onMount(dialog, close) {
          $('[data-wip-save]', dialog).addEventListener('click', () => {
            list.wipLimit = Math.max(0, Number($('[data-wip-input]', dialog).value) || 0);
            logActivity(board, `You set a WIP limit of ${list.wipLimit || 'none'} on “${list.title}”`, 'filter');
            save('WIP limit saved');
            render();
            close();
          });
        },
      }
    );
  }

  /* ------------------------------ dependency graph ------------------------------ */
  function dependencyData(board) {
    const cards = board.lists.flatMap((list) => list.cards.filter((card) => !card.archived));
    const byId = new Map(cards.map((card) => [card.id, card]));
    const edges = [];
    const seen = new Set();
    const addEdge = (from, to, type) => {
      if (!byId.has(from) || !byId.has(to) || from === to) return;
      const key = `${from}>${to}>${type}`;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push({ from, to, type });
    };
    cards.forEach((card) => {
      (card.links || []).forEach((id) => {
        const type = card.linkTypes?.[id] || 'relates';
        if (type === 'blocked-by') addEdge(id, card.id, 'blocks');
        else if (type === 'blocks') addEdge(card.id, id, 'blocks');
        else if (type === 'relates') addEdge(card.id, id, 'relates');
      });
    });
    const involved = new Set();
    edges.forEach((edge) => {
      involved.add(edge.from);
      involved.add(edge.to);
    });
    return { cards: cards.filter((card) => involved.has(card.id)), edges, byId };
  }

  function dependencyNodeLabel(card) {
    const text = String(card.title || 'Untitled');
    return text.length > 22 ? `${text.slice(0, 21)}…` : text;
  }

  function dependencyNodeTone(card) {
    if (cardPriority(card) === 'urgent' || cardPriority(card) === 'high') return 'high';
    if (card.due && dueState(card) === 'overdue') return 'overdue';
    return 'normal';
  }

  function openDependencyDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const data = dependencyData(board);
    if (!data.edges.length) {
      openDialog(
        `<h2>Dependencies</h2>
         <p>Link cards with “blocked by” or “blocks” to see the dependency graph.</p>
         <div class="empty-note">No dependencies yet. Open a card → Linked cards → Link a card.</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
      );
      return;
    }
    const levels = new Map();
    const listIndex = new Map(board.lists.map((list, index) => [list.id, index]));
    data.cards.forEach((card) => {
      const list = board.lists.find((l) => l.cards.includes(card));
      const level = listIndex.get(list?.id) ?? 0;
      if (!levels.has(level)) levels.set(level, []);
      levels.get(level).push(card);
    });
    const colWidth = 196;
    const rowHeight = 66;
    const nodeW = 156;
    const nodeH = 42;
    const maxLevel = Math.max(...levels.keys(), 0);
    const maxRows = Math.max(...[...levels.values()].map((rows) => rows.length), 1);
    const width = Math.max(720, (maxLevel + 1) * colWidth + 70);
    const height = Math.max(260, maxRows * rowHeight + 80);
    const pos = new Map();
    [...levels.keys()].sort((a, b) => a - b).forEach((level) => {
      levels.get(level).sort((a, b) => priorityRank(b) - priorityRank(a));
      levels.get(level).forEach((card, row) => {
        pos.set(card.id, { x: 35 + level * colWidth, y: 46 + row * rowHeight });
      });
    });
    const edges = data.edges
      .map((edge) => {
        const a = pos.get(edge.from);
        const b = pos.get(edge.to);
        if (!a || !b) return '';
        const x1 = a.x + nodeW;
        const y1 = a.y + nodeH / 2;
        const x2 = b.x;
        const y2 = b.y + nodeH / 2;
        const mid = (x1 + x2) / 2;
        return `<path class="dep-edge ${edge.type}" d="M${x1} ${y1} C${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}" marker-end="url(#dep-arrow)" />`;
      })
      .join('');
    const nodes = data.cards
      .map((card) => {
        const p = pos.get(card.id);
        if (!p) return '';
        const tone = dependencyNodeTone(card);
        const badge = cardType(card) ? CARD_TYPE_META[cardType(card)].label : '';
        return `<g class="dep-node ${tone}" data-dep-card="${card.id}" tabindex="0" role="button" aria-label="Open ${esc(card.title)}">
          <rect x="${p.x}" y="${p.y}" width="${nodeW}" height="${nodeH}" rx="9" />
          <text x="${p.x + 10}" y="${p.y + 18}" class="dep-title">${esc(dependencyNodeLabel(card))}</text>
          <text x="${p.x + 10}" y="${p.y + 33}" class="dep-meta">${esc(badge || 'Card')}${card.due ? ` · ${esc(fmtDue(card.due))}` : ''}</text>
        </g>`;
      })
      .join('');
    const blocked = data.cards.filter((card) => isCardBlocked(board, card).length);
    openDialog(
      `<h2>Dependencies</h2>
       <p>${data.edges.length} link${data.edges.length === 1 ? '' : 's'} across ${data.cards.length} card${data.cards.length === 1 ? '' : 's'}. Select a card to open it.</p>
       <div class="dep-legend"><span><i class="dep-dot blocks"></i> blocks</span><span><i class="dep-dot relates"></i> relates</span><span><i class="dep-dot overdue"></i> blocked / at risk</span></div>
       <div class="dep-canvas"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Dependency graph for ${esc(board.title)}">
         <defs><marker id="dep-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>
         ${edges}${nodes}
       </svg></div>
       ${blocked.length ? `<p class="empty-note">Blocked now: ${blocked.map((c) => esc(c.title)).join(', ')}</p>` : ''}
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        className: 'dependency-dialog',
        onMount(dialog, close) {
          const open = (id) => {
            close();
            openCard(id);
          };
          $$('[data-dep-card]', dialog).forEach((node) => {
            node.addEventListener('click', () => open(node.dataset.depCard));
            node.addEventListener('keydown', (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open(node.dataset.depCard);
              }
            });
          });
        },
      }
    );
  }

  /* ------------------------------ sprint flow charts ------------------------------ */
  function cardDoneAt(board, card) {
    const doneLists = board.lists.filter((list) => /done|complete|published|shipped/i.test(list.title));
    const current = board.lists.find((list) => list.cards.includes(card));
    if (current && !doneLists.includes(current)) return null;
    if (card.doneAt) return card.doneAt;
    const names = doneLists.map((list) => list.title);
    const doneEntry = (card.activity || []).find((entry) =>
      names.some((name) => String(entry.text || '').toLowerCase().endsWith(`to ${name.toLowerCase()}`))
    );
    if (doneEntry?.ts) return doneEntry.ts;
    if (current) return card.updatedAt || Date.now();
    return null;
  }

  function sprintBurndown(board, sprint) {
    const cards = board.lists.flatMap((list) => list.cards).filter((card) => card.sprintId === sprint.id && !card.archived);
    const start = startOfDay(sprint.start || Date.now());
    const end = startOfDay(sprint.end || Date.now() + 14 * DAY);
    const total = cards.length;
    const days = Math.max(2, Math.min(60, Math.round((end - start) / DAY) + 1));
    const points = [];
    for (let i = 0; i < days; i++) {
      const dayStart = start + i * DAY;
      const dayEnd = dayStart + DAY;
      const remaining = cards.filter((card) => {
        const done = cardDoneAt(board, card);
        return !done || done >= dayEnd;
      }).length;
      points.push({
        date: dayStart,
        label: toISODate(dayStart),
        remaining,
        ideal: Math.max(0, total * (1 - i / (days - 1))),
      });
    }
    return { total, points };
  }

  function cumulativeFlow(board, days = 28) {
    const lists = board.lists.filter((list) => !list.archived);
    const counts = lists.map((list) => list.cards.filter((card) => !card.archived).length);
    const titleIndex = new Map(lists.map((list, index) => [list.title.toLowerCase(), index]));
    const events = board.lists
      .flatMap((list) => list.cards)
      .flatMap((card) => (card.activity || []).map((entry) => ({ ...entry, card })))
      .filter((entry) => /moved this card from (.+) to (.+)/i.test(entry.text || ''))
      .map((entry) => {
        const match = entry.text.match(/moved this card from (.+) to (.+)/i);
        return { ts: entry.ts, from: match?.[1]?.toLowerCase(), to: match?.[2]?.toLowerCase() };
      })
      .sort((a, b) => a.ts - b.ts);
    const today = todayStart();
    const snapshots = [];
    for (let offset = 0; offset < days; offset++) {
      const dayStart = today - offset * DAY;
      const dayEnd = dayStart + DAY;
      snapshots.push({ date: dayStart, values: [...counts] });
      events
        .filter((event) => event.ts >= dayStart && event.ts < dayEnd)
        .reverse()
        .forEach((event) => {
          const from = titleIndex.get(event.from);
          const to = titleIndex.get(event.to);
          if (from == null || to == null) return;
          counts[to] = Math.max(0, counts[to] - 1);
          counts[from] += 1;
        });
    }
    snapshots.reverse();
    return {
      labels: snapshots.map((snapshot) => toISODate(snapshot.date)),
      series: lists.map((list, index) => ({
        name: list.title,
        values: snapshots.map((snapshot) => snapshot.values[index]),
      })),
    };
  }

  const CHART_COLORS = ['#5b5bd6', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#ec4899'];

  function svgLineChart(series, labels, options = {}) {
    const width = 680;
    const height = 240;
    const pad = { left: 38, right: 16, top: 16, bottom: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const max = Math.max(1, ...series.flatMap((line) => line.values));
    const step = labels.length > 1 ? plotW / (labels.length - 1) : 0;
    const x = (index) => pad.left + index * step;
    const y = (value) => pad.top + plotH - (value / max) * plotH;
    const grid = [0, 0.25, 0.5, 0.75, 1]
      .map((fraction) => {
        const gy = pad.top + plotH - fraction * plotH;
        return `<line class="chart-grid" x1="${pad.left}" y1="${gy}" x2="${width - pad.right}" y2="${gy}" /><text class="chart-axis" x="${pad.left - 7}" y="${gy + 4}" text-anchor="end">${Math.round(max * fraction)}</text>`;
      })
      .join('');
    const lines = series
      .map((line, index) => {
        const color = line.color || CHART_COLORS[index % CHART_COLORS.length];
        const path = line.values.map((value, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
        const area = `${path} L${x(line.values.length - 1)} ${pad.top + plotH} L${x(0)} ${pad.top + plotH} Z`;
        return `${options.area ? `<path d="${area}" fill="${color}" opacity="0.12" />` : ''}<path d="${path}" fill="none" stroke="${color}" stroke-width="${line.dashed ? 2 : 2.5}" stroke-dasharray="${line.dashed ? '6 5' : ''}" stroke-linecap="round" stroke-linejoin="round" />`;
      })
      .join('');
    const xLabels = [0, Math.floor((labels.length - 1) / 2), labels.length - 1]
      .filter((value, index, array) => value >= 0 && array.indexOf(value) === index)
      .map((index) => `<text class="chart-axis" x="${x(index)}" y="${height - 8}" text-anchor="${index === 0 ? 'start' : index === labels.length - 1 ? 'end' : 'middle'}">${esc(labels[index])}</text>`)
      .join('');
    const legend = series
      .map((line, index) => `<span class="chart-legend-item"><i style="background:${line.color || CHART_COLORS[index % CHART_COLORS.length]}"></i>${esc(line.name)}</span>`)
      .join('');
    return `<div class="chart-wrap"><div class="chart-legend">${legend}</div><svg class="flow-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(options.label || 'Chart')}">${grid}${lines}${xLabels}</svg></div>`;
  }

  function downloadBlobFile(filename, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportChartPng(svg, filename) {
    if (!svg) return;
    const clone = svg.cloneNode(true);
    const viewBox = (clone.getAttribute('viewBox') || '0 0 680 240').split(/\s+/).map(Number);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', viewBox[2] || 680);
    clone.setAttribute('height', viewBox[3] || 240);
    clone.style.background = '#ffffff';
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.chart-grid{stroke:#e4e7ec;stroke-width:1}.chart-axis{fill:#667085;font-size:10px;font-family:system-ui,sans-serif}';
    clone.insertBefore(style, clone.firstChild);
    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = (viewBox[2] || 680) * 2;
      canvas.height = (viewBox[3] || 240) * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((png) => png && downloadBlobFile(filename, png), 'image/png');
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
  }

  function downloadCSV(filename, rows) {
    const csv = rows
      .map((row) => row.map((value) => {
        const text = String(value ?? '');
        return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
      }).join(','))
      .join('\n');
    downloadText(filename, csv, 'text/csv;charset=utf-8');
  }

  function openFlowDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    const sprint = (board.sprints || []).find((item) => item.active) || (board.sprints || [])[board.sprints?.length - 1];
    const burndown = sprint ? sprintBurndown(board, sprint) : null;
    const flow = cumulativeFlow(board, 28);
    const burndownSvg = burndown
      ? svgLineChart(
          [
            { name: 'Remaining', values: burndown.points.map((point) => point.remaining), color: '#5b5bd6', area: true },
            { name: 'Ideal', values: burndown.points.map((point) => point.ideal), color: '#94a3b8', dashed: true },
          ],
          burndown.points.map((point) => point.label),
          { area: true, label: 'Sprint burndown' }
        )
      : '';
    const flowSvg = svgLineChart(
      flow.series.map((line, index) => ({ ...line, color: CHART_COLORS[index % CHART_COLORS.length] })),
      flow.labels,
      { area: true, label: 'Cumulative flow' }
    );
    openDialog(
      `<h2>Sprint burndown &amp; flow</h2>
       <p>${sprint ? `Sprint <strong>${esc(sprint.title)}</strong> · ${esc(toISODate(sprint.start))} → ${esc(toISODate(sprint.end))}` : 'Create a sprint to see a burndown.'}</p>
       ${burndownSvg || '<div class="empty-note">No sprint yet. Add one from the board menu → Sprints.</div>'}
       <div class="dialog-actions" style="justify-content:flex-start">
         ${burndownSvg ? `<button class="btn ghost sm" data-export-burndown>${icon('download')} Burndown PNG</button><button class="btn ghost sm" data-export-burndown-csv>${icon('download')} Burndown CSV</button>` : ''}
       </div>
       <div class="popover-title" style="padding:12px 0 6px">Cumulative flow · last 28 days</div>
       ${flowSvg}
       <div class="dialog-actions" style="justify-content:flex-start">
         <button class="btn ghost sm" data-export-flow>${icon('download')} Flow PNG</button>
         <button class="btn ghost sm" data-export-flow-csv>${icon('download')} Flow CSV</button>
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        className: 'flow-dialog',
        onMount(dialog) {
          $('[data-export-burndown]', dialog)?.addEventListener('click', () => exportChartPng($('.flow-chart', dialog), 'flowboard-burndown.png'));
          $('[data-export-flow]', dialog)?.addEventListener('click', () => {
            const charts = $$('.flow-chart', dialog);
            exportChartPng(charts[charts.length - 1], 'flowboard-cumulative-flow.png');
          });
          $('[data-export-burndown-csv]', dialog)?.addEventListener('click', () => {
            if (!burndown) return;
            downloadCSV('flowboard-burndown.csv', [
              ['date', 'remaining', 'ideal'],
              ...burndown.points.map((point) => [point.label, point.remaining, point.ideal.toFixed(2)]),
            ]);
          });
          $('[data-export-flow-csv]', dialog)?.addEventListener('click', () => {
            downloadCSV('flowboard-cumulative-flow.csv', [
              ['date', ...flow.series.map((line) => line.name)],
              ...flow.labels.map((label, index) => [label, ...flow.series.map((line) => line.values[index])]),
            ]);
          });
        },
      }
    );
  }

  /* ------------------------------ activity heatmap ------------------------------ */
  function activityByDay(boards, days = 364) {
    const counts = new Map();
    const bump = (ts) => {
      if (!ts) return;
      const key = toISODate(ts);
      counts.set(key, (counts.get(key) || 0) + 1);
    };
    boards.forEach((board) => {
      (board.activity || []).forEach((entry) => bump(entry.ts));
      board.lists.forEach((list) => list.cards.forEach((card) => (card.activity || []).forEach((entry) => bump(entry.ts))));
    });
    const end = todayStart();
    const start = end - (days - 1) * DAY;
    return Array.from({ length: days }, (_, index) => {
      const date = start + index * DAY;
      return { date, key: toISODate(date), count: counts.get(toISODate(date)) || 0 };
    });
  }

  function heatmapHtml(boards) {
    const days = activityByDay(boards, 364);
    const max = Math.max(1, ...days.map((day) => day.count));
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const activeDays = days.filter((day) => day.count).length;
    const leading = new Date(days[0].date).getDay();
    const cells = [];
    for (let i = 0; i < leading; i++) cells.push('<span class="heat-cell blank"></span>');
    days.forEach((day) => {
      const level = day.count ? Math.min(4, Math.ceil((day.count / max) * 4)) : 0;
      cells.push(`<span class="heat-cell level-${level}" title="${esc(day.key)} · ${day.count} event${day.count === 1 ? '' : 's'}" aria-label="${esc(day.key)}: ${day.count} events"></span>`);
    });
    return `<section class="home-heatmap" aria-label="Activity heatmap">
      <header class="home-heatmap-head">
        <div><span class="widget-icon">${icon('bar-chart')}</span><h2>Activity</h2></div>
        <span class="home-heatmap-meta">${total} event${total === 1 ? '' : 's'} · ${activeDays} active day${activeDays === 1 ? '' : 's'}</span>
      </header>
      <div class="heatmap-grid" role="img" aria-label="Contribution heatmap for the last 52 weeks">${cells.join('')}</div>
      <div class="heatmap-legend"><span>Less</span><i class="level-0"></i><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><span>More</span></div>
    </section>`;
  }

  /* ------------------------------ external calendar sync ------------------------------ */
  function icsDate(value) {
    if (!value) return null;
    const raw = String(value).trim();
    const utc = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
    if (utc) return Date.UTC(+utc[1], +utc[2] - 1, +utc[3], +utc[4], +utc[5], +utc[6]);
    const local = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
    if (local) return new Date(+local[1], +local[2] - 1, +local[3], +local[4], +local[5], +local[6]).getTime();
    const day = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (day) return new Date(+day[1], +day[2] - 1, +day[3], 12, 0, 0).getTime();
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function icsUnescape(value) {
    return String(value || '')
      .replace(/\\n/gi, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\')
      .trim();
  }

  function parseICS(text) {
    if (!text) return [];
    const unfolded = String(text).replace(/\r?\n[ \t]/g, '');
    const blocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
    return blocks
      .map((block) => {
        const body = block.split(/END:VEVENT/i)[0];
        const field = (name) => {
          const match = body.match(new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'im'));
          return match ? icsUnescape(match[1]) : '';
        };
        const start = icsDate(field('DTSTART'));
        if (!start) return null;
        const end = icsDate(field('DTEND')) || start + 3600000;
        return {
          id: field('UID') || uid('ics'),
          title: field('SUMMARY') || 'Calendar event',
          start,
          end,
          allDay: /^\d{8}$/.test(field('DTSTART').trim()),
          location: field('LOCATION'),
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.start - b.start);
  }

  function externalEventsForDay(board, dayStart) {
    const events = [];
    (board.externalCalendars || []).forEach((calendar) => {
      (calendar.events || []).forEach((event) => {
        if (startOfDay(event.start) === dayStart) events.push({ ...event, calendar: calendar.name });
      });
    });
    return events.sort((a, b) => a.start - b.start);
  }

  async function syncExternalCalendar(board, calendar) {
    const target = calendar.proxy
      ? `${calendar.proxy}${calendar.proxy.includes('?') ? '&' : '?'}url=${encodeURIComponent(calendar.url)}`
      : calendar.url;
    const res = await fetch(target, { headers: { Accept: 'text/calendar, text/plain, */*' } });
    if (!res.ok) throw new Error(`Calendar returned HTTP ${res.status}.`);
    const text = await res.text();
    const events = parseICS(text);
    calendar.events = events.slice(0, 1000);
    calendar.lastSync = Date.now();
    calendar.error = '';
    return events.length;
  }

  function openCalendarSyncDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    if (!Array.isArray(board.externalCalendars)) board.externalCalendars = [];
    const paint = (dialog) => {
      const host = $('[data-calendar-list]', dialog);
      if (!host) return;
      host.innerHTML = board.externalCalendars.length
        ? board.externalCalendars.map((calendar) => `<div class="template-row">${icon('calendar')}<span class="grow"><strong>${esc(calendar.name || 'Calendar')}</strong><small>${calendar.events?.length || 0} events · ${calendar.lastSync ? `synced ${timeAgo(calendar.lastSync)}` : 'not synced'}${calendar.error ? ` · ${esc(calendar.error)}` : ''}</small></span>
          <button class="btn sm" data-sync-calendar="${calendar.id}">Sync</button>
          <button class="btn danger sm" data-remove-calendar="${calendar.id}" aria-label="Remove ${esc(calendar.name || 'calendar')}">${icon('trash')}</button></div>`).join('')
        : '<p class="empty-note">No external calendars yet.</p>';
    };
    openDialog(
      `<h2>Calendar sync</h2>
       <p>Subscribe to an external <code>.ics</code> feed and push due dates back through a Supabase Edge Function.</p>
       <div class="template-list" data-calendar-list></div>
       <div class="popover-title" style="padding:10px 0 6px">Add a feed</div>
       <div class="field"><label for="calName">Name</label><input id="calName" data-cal-name placeholder="Team calendar" /></div>
       <div class="field"><label for="calUrl">ICS URL</label><input id="calUrl" data-cal-url placeholder="https://example.com/calendar.ics" /></div>
       <div class="field"><label for="calProxy">CORS proxy (optional)</label><input id="calProxy" data-cal-proxy placeholder="https://your-project.supabase.co/functions/v1/calendar-sync" /></div>
       <div class="dialog-actions" style="justify-content:flex-start"><button class="btn ghost sm" data-add-calendar>${icon('plus')} Add &amp; sync</button></div>
       <div class="popover-title" style="padding:10px 0 6px">Push due dates</div>
       <div class="field"><label for="calPushUrl">Edge Function URL</label><input id="calPushUrl" data-cal-push-url value="${esc(board.calendarPushUrl || '')}" placeholder="https://your-project.supabase.co/functions/v1/calendar-sync" /></div>
       <div class="field"><label for="calPushToken">Shared token (optional)</label><input id="calPushToken" type="password" data-cal-push-token value="${esc(board.calendarPushToken || '')}" /></div>
       <div class="dialog-actions" style="justify-content:flex-start"><button class="btn ghost sm" data-push-calendar>${icon('upload')} Push board due dates</button></div>
       <p class="empty-note">Browsers block many calendar feeds with CORS. Point the proxy field at the included Supabase Edge Function to fetch and push safely.</p>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          paint(dialog);
          dialog.addEventListener('click', async (e) => {
            const sync = e.target.closest('[data-sync-calendar]');
            const remove = e.target.closest('[data-remove-calendar]');
            if (sync) {
              const calendar = board.externalCalendars.find((item) => item.id === sync.dataset.syncCalendar);
              if (!calendar) return;
              sync.disabled = true;
              sync.textContent = 'Syncing…';
              try {
                const count = await syncExternalCalendar(board, calendar);
                save(`Synced ${count} calendar events`);
                render();
                paint(dialog);
                toast(`${count} events imported`);
              } catch (err) {
                calendar.error = err.message || 'Sync failed';
                save();
                paint(dialog);
                toast(calendar.error);
              }
            } else if (remove) {
              board.externalCalendars = board.externalCalendars.filter((item) => item.id !== remove.dataset.removeCalendar);
              save('Calendar removed');
              render();
              paint(dialog);
            }
          });
          $('[data-add-calendar]', dialog).addEventListener('click', async () => {
            const url = $('[data-cal-url]', dialog).value.trim();
            if (!/^https?:\/\//i.test(url)) return toast('Enter a valid http(s) ICS URL.');
            const calendar = {
              id: uid('cal'),
              name: $('[data-cal-name]', dialog).value.trim() || 'External calendar',
              url,
              proxy: $('[data-cal-proxy]', dialog).value.trim(),
              events: [],
              lastSync: 0,
              error: '',
            };
            board.externalCalendars.push(calendar);
            try {
              const count = await syncExternalCalendar(board, calendar);
              toast(`${count} events imported`);
            } catch (err) {
              calendar.error = err.message || 'Sync failed';
              toast(calendar.error);
            }
            save('Calendar added');
            render();
            paint(dialog);
          });
          $('[data-push-calendar]', dialog).addEventListener('click', async () => {
            board.calendarPushUrl = $('[data-cal-push-url]', dialog).value.trim();
            board.calendarPushToken = $('[data-cal-push-token]', dialog).value.trim();
            if (!board.calendarPushUrl) return toast('Add an Edge Function URL first.');
            const events = board.lists.flatMap((list) => list.cards)
              .filter((card) => card.due && !card.archived)
              .map((card) => ({
                uid: card.id,
                title: card.title,
                start: card.due,
                end: card.due + 3600000,
                done: !!card.dueDone,
              }));
            try {
              const res = await fetch(board.calendarPushUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: board.calendarPushToken, board: board.title, events }),
              });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              save('Due dates pushed to calendar');
              toast(`${events.length} due dates pushed`);
            } catch (err) {
              toast('Calendar push failed — check the Edge Function URL.');
            }
          });
        },
      }
    );
  }

  /* ------------------------------ cloud templates & audit ------------------------------ */
  function cloudReady() {
    return typeof supabaseConfig === 'function' && !!supabaseConfig();
  }

  function openPublishTemplateDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return;
    if (!cloudReady()) return toast('Connect Supabase in Settings first.');
    openDialog(
      `<h2>Publish as template</h2>
       <p>Share the list structure and card titles from <strong>${esc(board.title)}</strong> with your workspace.</p>
       <div class="field"><label for="tplTitle">Title</label><input id="tplTitle" data-tpl-title value="${esc(board.title)}" maxlength="80" /></div>
       <div class="field"><label for="tplDesc">Description</label><input id="tplDesc" data-tpl-desc placeholder="What is this template for?" maxlength="160" /></div>
       <p class="empty-note">Attachments, comments and member data are not published.</p>
       <div class="dialog-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" data-tpl-publish>Publish</button></div>`,
      {
        onMount(dialog, close) {
          $('[data-tpl-publish]', dialog).addEventListener('click', async () => {
            const lists = board.lists.filter((list) => !list.archived).map((list) => ({
              title: list.title,
              cards: list.cards.filter((card) => !card.archived).map((card) => card.title),
            }));
            try {
              await supabasePublishTemplate({
                title: $('[data-tpl-title]', dialog).value.trim() || board.title,
                description: $('[data-tpl-desc]', dialog).value.trim(),
                bg: board.bg || 'slate',
                lists,
              });
              close();
              toast('Template published');
            } catch (err) {
              toast(err.message || 'Could not publish the template.');
            }
          });
        },
      }
    );
  }

  async function openCloudTemplates() {
    if (!cloudReady()) return toast('Connect Supabase in Settings first.');
    try {
      const templates = await supabaseTemplates();
      openDialog(
        `<h2>Cloud templates</h2>
         <p>Boards published by this Supabase project.</p>
         <div class="template-list">${templates.length ? templates.map((template) => `<div class="template-row"><span class="starter-swatch bg-${esc(template.bg || 'slate')}"></span><span class="grow"><strong>${esc(template.title)}</strong><small>${esc(template.description || 'No description')} · ${template.lists?.length || 0} lists · ${template.installs || 0} installs</small></span><button class="btn primary sm" data-install-cloud="${esc(template.id)}">Install</button></div>`).join('') : '<p class="empty-note">No cloud templates yet. Publish one from a board menu.</p>'}</div>
         <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
        {
          onMount(dialog, close) {
            $$('[data-install-cloud]', dialog).forEach((button) => button.addEventListener('click', async () => {
              if (ui.publicShare || (ui.server.connected && ui.server.user?.role === 'viewer')) return toast('Viewers cannot install templates.');
              const template = templates.find((item) => String(item.id) === button.dataset.installCloud);
              if (!template) return;
              const board = makeBoardFromStarter({
                title: template.title,
                bg: template.bg || 'slate',
                lists: (template.lists || []).map((list) => ({ title: list.title, cards: list.cards || [] })),
              });
              state.boards.unshift(board);
              ui.view = 'board';
              ui.boardId = board.id;
              ui.q = '';
              ui.selection.clear();
              resetFilters();
              save(`Board “${board.title}” installed from the cloud`);
              render();
              close();
              toast(`Installed “${board.title}”`);
              supabaseBumpTemplate(template.id, template.installs || 0).catch(() => {});
            }));
          },
        }
      );
    } catch (err) {
      toast(err.message || 'Could not load cloud templates.');
    }
  }

  async function openCloudAuditDialog() {
    const board = activeBoard();
    if (cloudReady()) {
      try {
        const entries = await supabaseAuditLog(120);
        openDialog(
          `<h2>Cloud audit log</h2>
           <p>The latest ${entries.length} events recorded in Supabase.</p>
           <div class="template-list">${entries.length ? entries.map((entry) => `<div class="template-row">${icon(entry.action || 'activity')}<span class="grow"><strong>${esc(entry.action || 'event')}</strong><small>${esc(entry.actor || 'Someone')} · ${esc(entry.detail || '')} · ${timeAgo(Date.parse(entry.created_at) || 0)}</small></span></div>`).join('') : '<p class="empty-note">No cloud audit events yet.</p>'}</div>
           <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
        );
        return;
      } catch (err) {
        toast('Could not load the cloud audit log — showing local activity.');
      }
    }
    const entries = (board?.activity || []).slice(0, 80);
    openDialog(
      `<h2>Audit log</h2>
       <p>Local board activity. Connect Supabase to keep a shared audit trail.</p>
       <div class="template-list">${entries.length ? entries.map((entry) => `<div class="template-row">${icon(entry.icon || 'activity')}<span class="grow"><strong>${esc(entry.text)}</strong><small>${timeAgo(entry.ts)}</small></span></div>`).join('') : '<p class="empty-note">No activity yet.</p>'}</div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`
    );
  }

  /* ------------------------------ thumbnails ------------------------------ */
  async function makeThumbBlob(blob, max = 480) {
    if (!blob || typeof document === 'undefined') return null;
    try {
      let source;
      let width;
      let height;
      if (typeof createImageBitmap === 'function') {
        source = await createImageBitmap(blob);
        width = source.width;
        height = source.height;
      } else {
        source = await new Promise((resolve, reject) => {
          const image = new Image();
          const url = URL.createObjectURL(blob);
          image.onload = () => {
            URL.revokeObjectURL(url);
            resolve(image);
          };
          image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('image load failed'));
          };
          image.src = url;
        });
        width = source.naturalWidth;
        height = source.naturalHeight;
      }
      if (!width || !height) return null;
      const scale = Math.min(1, max / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
    } catch (err) {
      return null;
    }
  }

  /* ------------------------------ keyboard & list autoload ------------------------------ */
  function focusBoardTile(delta) {
    const tiles = $$('.board-grid .board-tile:not(.new)');
    if (!tiles.length) return;
    const current = tiles.indexOf(document.activeElement?.closest?.('.board-tile') || document.activeElement);
    const next = clamp((current < 0 ? 0 : current) + delta, 0, tiles.length - 1);
    tiles[next].focus();
  }

  let listAutoloadObserver = null;
  function setupListAutoload() {
    if (typeof IntersectionObserver === 'undefined') return;
    listAutoloadObserver?.disconnect();
    listAutoloadObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.click();
      });
    }, { rootMargin: '500px' });
    $$('.load-sentinel').forEach((sentinel) => listAutoloadObserver.observe(sentinel));
  }

  /* ------------------------------ forecasting & cycle time ------------------------------ */
  function doneCards(board) {
    return board.lists
      .filter((list) => /done|complete|published|shipped/i.test(list.title))
      .flatMap((list) => list.cards.filter((card) => !card.archived));
  }

  function cycleDays(card) {
    const start = card.createdAt || card.updatedAt || Date.now();
    const end = card.doneAt || card.updatedAt || start;
    return Math.max(0, (end - start) / DAY);
  }

  function weeklyThroughput(board, weeks = 8) {
    const now = todayStart();
    const buckets = Array.from({ length: weeks }, () => 0);
    doneCards(board).forEach((card) => {
      const end = card.doneAt || card.updatedAt || now;
      const ageWeeks = Math.floor((now - end) / (7 * DAY));
      if (ageWeeks >= 0 && ageWeeks < weeks) buckets[ageWeeks] += Number(card.points) || 1;
    });
    return buckets.reverse();
  }

  function monteCarloForecast(board, runs = 1000) {
    const buckets = weeklyThroughput(board, 8).filter((value) => value > 0);
    if (!buckets.length) return null;
    const remaining = board.lists
      .filter((list) => !/done|complete|published|shipped/i.test(list.title))
      .flatMap((list) => list.cards.filter((card) => !card.archived))
      .reduce((sum, card) => sum + (Number(card.points) || 1), 0);
    if (!remaining) return { remaining: 0, percentiles: { 50: 0, 85: 0, 95: 0 } };
    const results = [];
    for (let run = 0; run < runs; run++) {
      let left = remaining;
      let weeks = 0;
      while (left > 0 && weeks < 52) {
        const sample = buckets[Math.floor(Math.random() * buckets.length)];
        left -= sample || 1;
        weeks++;
      }
      results.push(weeks);
    }
    results.sort((a, b) => a - b);
    const percentile = (p) => results[Math.min(results.length - 1, Math.floor((p / 100) * results.length))];
    return { remaining, percentiles: { 50: percentile(50), 85: percentile(85), 95: percentile(95) } };
  }

  function memberCapacity(board, days = 14) {
    const horizon = todayStart() + days * DAY;
    const byMember = new Map(board.members.map((member) => [member.id, { member, points: 0, cards: 0 }]));
    board.lists
      .filter((list) => !/done|complete|published|shipped/i.test(list.title))
      .flatMap((list) => list.cards.filter((card) => !card.archived && card.due && card.due <= horizon))
      .forEach((card) => {
        const ids = card.members?.length ? card.members : [card.assignee].filter(Boolean);
        ids.forEach((id) => {
          if (!byMember.has(id)) byMember.set(id, { member: { id, name: id, color: '#6366f1' }, points: 0, cards: 0 });
          const entry = byMember.get(id);
          entry.points += Number(card.points) || 1;
          entry.cards += 1;
        });
      });
    return [...byMember.values()].sort((a, b) => b.points - a.points);
  }

  function openForecastDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    const done = doneCards(board);
    const cycles = done.map(cycleDays).filter((value) => value > 0).sort((a, b) => a - b);
    const average = cycles.length ? cycles.reduce((sum, value) => sum + value, 0) / cycles.length : 0;
    const median = cycles.length ? cycles[Math.floor(cycles.length / 2)] : 0;
    const forecast = monteCarloForecast(board);
    const capacity = memberCapacity(board, 14);
    const maxCapacity = Math.max(1, ...capacity.map((entry) => entry.points));
    const cycleHistogram = cycles.length
      ? svgLineChart(
          [{ name: 'Cycle time (days)', values: cycles.slice(-20), color: '#5b5bd6', area: true }],
          cycles.slice(-20).map((_, index) => String(index + 1)),
          { area: true, label: 'Cycle time trend' }
        )
      : '';
    openDialog(
      `<h2>Forecast & cycle time</h2>
       <p>${done.length} completed card${done.length === 1 ? '' : 's'} · ${board.lists.filter((l) => !/done|complete|published|shipped/i.test(l.title)).flatMap((l) => l.cards.filter((c) => !c.archived)).length} open.</p>
       <div class="popover-title" style="padding:8px 0 6px">Cycle time</div>
       <p class="empty-note">Average ${average.toFixed(1)} days · median ${median.toFixed(1)} days · ${cycles.length} sample${cycles.length === 1 ? '' : 's'}.</p>
       ${cycleHistogram}
       <div class="popover-title" style="padding:12px 0 6px">Lead-time control chart</div>
       ${leadTimeControlChart(board)}
       <div class="popover-title" style="padding:12px 0 6px">Monte Carlo forecast (1,000 runs)</div>
       ${forecast ? (forecast.remaining === 0
         ? '<p class="empty-note">No open work — you’re done!</p>'
         : `<p class="empty-note">${forecast.remaining} points remaining. 50% by ${forecast.percentiles[50]} week${forecast.percentiles[50] === 1 ? '' : 's'}, 85% by ${forecast.percentiles[85]}, 95% by ${forecast.percentiles[95]}.</p>`) : '<p class="empty-note">Need at least one completed card with points to forecast.</p>'}
       <div class="popover-title" style="padding:12px 0 6px">Capacity · next 14 days</div>
       <div class="chart">
         ${capacity.length ? capacity.map((entry) => `<div class="chart-row"><span>${esc(entry.member.name || entry.member.id)}</span><div class="chart-bars"><i class="created" style="width:${(entry.points / maxCapacity) * 100}%"></i></div><span class="chart-nums">${entry.points}pt · ${entry.cards}</span></div>`).join('') : '<p class="empty-note">No members assigned to upcoming cards.</p>'}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      { className: 'analytics-dialog' }
    );
  }

  /* ------------------------------ lead-time control chart ------------------------------ */
  function leadTimeControlChart(board) {
    const cycles = doneCards(board).map(cycleDays).filter((value) => value > 0);
    if (cycles.length < 3) return '';
    const mean = cycles.reduce((sum, value) => sum + value, 0) / cycles.length;
    const variance = cycles.reduce((sum, value) => sum + (value - mean) ** 2, 0) / cycles.length;
    const std = Math.sqrt(variance) || 1;
    const ucl = mean + 2 * std;
    const lcl = Math.max(0, mean - 2 * std);
    const width = 520;
    const height = 180;
    const pad = { left: 36, right: 12, top: 12, bottom: 24 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const max = Math.max(ucl, ...cycles) * 1.1;
    const x = (index) => pad.left + (index / Math.max(1, cycles.length - 1)) * plotW;
    const y = (value) => pad.top + plotH - (value / max) * plotH;
    const dots = cycles.map((value, index) => `<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="3.5" fill="var(--accent)" opacity="0.85" />`).join('');
    const line = (value, color, dash = '') => `<line x1="${pad.left}" y1="${y(value).toFixed(1)}" x2="${width - pad.right}" y2="${y(value).toFixed(1)}" stroke="${color}" stroke-width="1.5" stroke-dasharray="${dash}" />`;
    const labels = `<text x="${pad.left - 6}" y="${y(mean) + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${mean.toFixed(1)}</text>
      <text x="${width - pad.right + 4}" y="${y(ucl) + 4}" font-size="9" fill="var(--muted)">UCL</text>
      <text x="${width - pad.right + 4}" y="${y(lcl) + 4}" font-size="9" fill="var(--muted)">LCL</text>`;
    return `<div class="chart-wrap"><div class="chart-legend"><span class="chart-legend-item"><i style="background:var(--accent)"></i>Cycle time</span><span class="chart-legend-item"><i style="background:#94a3b8"></i>Mean / ±2σ</span></div>
      <svg class="flow-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Lead time control chart">
        ${line(mean, '#94a3b8')}
        ${line(ucl, '#ef4444', '4 3')}
        ${line(lcl, '#ef4444', '4 3')}
        ${dots}
        ${labels}
      </svg></div>`;
  }

  /* ------------------------------ risk radar ------------------------------ */
  function openRiskRadarDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    const openCards = board.lists
      .filter((list) => !/done|complete|published|shipped/i.test(list.title))
      .flatMap((list) => list.cards.filter((card) => !card.archived).map((card) => ({ card, list })));
    const ranked = openCards
      .map((entry) => ({ ...entry, risk: cardRisk(board, entry.card) }))
      .sort((a, b) => b.risk.score - a.risk.score)
      .slice(0, 12);
    const suggest = (reasons) => {
      const tips = [];
      if (reasons.includes('blocked')) tips.push('Resolve blocker cards first.');
      if (reasons.includes('overdue')) tips.push('Renegotiate or extend the due date.');
      if (reasons.includes('stale')) tips.push('Add an update or move it forward.');
      if (reasons.includes('no due date')) tips.push('Set a due date.');
      if (reasons.includes('unapproved')) tips.push('Request approval.');
      if (reasons.includes('open checklist')) tips.push('Close remaining checklist items.');
      return tips.join(' ') || 'Review and reprioritize.';
    };
    openDialog(
      `<h2>Risk radar</h2>
       <p>${openCards.length} open card${openCards.length === 1 ? '' : 's'} · sorted by risk score.</p>
       <div class="template-list">
         ${ranked.length ? ranked.map((entry) => `<div class="template-row">
           <span class="badge due-overdue">${entry.risk.score}</span>
           <span class="grow">
             <strong>${esc(entry.card.title)}</strong>
             <small>${esc(entry.list.title)} · ${entry.risk.reasons.join(', ') || 'low risk'} · ${esc(suggest(entry.risk.reasons))}</small>
           </span>
           <button class="btn sm" data-risk-open="${entry.card.id}">Open</button>
         </div>`).join('') : '<p class="empty-note">No open cards.</p>'}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog, close) {
          $$('[data-risk-open]', dialog).forEach((btn) => btn.addEventListener('click', () => {
            close();
            openCard(btn.dataset.riskOpen);
          }));
        },
      }
    );
  }

  /* ------------------------------ ask the board (NL queries) ------------------------------ */
  function parseBoardQuery(board, text) {
    const q = String(text || '').toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const priority = ['urgent', 'high', 'medium', 'low'].find((value) => terms.includes(value));
    const type = ['bug', 'feature', 'epic', 'task'].find((value) => terms.includes(value));
    const label = board.labels.find((item) => terms.some((term) => item.name.toLowerCase().includes(term)));
    const member = board.members.find((item) => terms.some((term) => item.name.toLowerCase().includes(term)));
    const dueFilter = /overdue/.test(q) ? 'overdue' : /this week|week/.test(q) ? 'week' : '';
    const blockedOnly = /blocked/.test(q);
    const openOnly = /open|todo|in progress/.test(q);
    return { priority, type, label, member, dueFilter, blockedOnly, openOnly };
  }

  function askBoard(board, text) {
    const parsed = parseBoardQuery(board, text);
    const doneLists = board.lists.filter((list) => /done|complete|published|shipped/i.test(list.title));
    return board.lists
      .filter((list) => !parsed.openOnly || !doneLists.includes(list))
      .flatMap((list) => list.cards.filter((card) => !card.archived).map((card) => ({ card, list })))
      .filter((entry) => {
        const { card } = entry;
        if (parsed.priority && card.priority !== parsed.priority) return false;
        if (parsed.type && card.type !== parsed.type) return false;
        if (parsed.label && !card.labels.includes(parsed.label.id)) return false;
        if (parsed.member && !card.members.includes(parsed.member.id) && card.assignee !== parsed.member.id) return false;
        if (parsed.blockedOnly && !isCardBlocked(board, card).length) return false;
        if (parsed.dueFilter === 'overdue' && !(card.due && dueState(card) === 'overdue')) return false;
        if (parsed.dueFilter === 'week' && !(card.due && ['overdue', 'today', 'soon'].includes(dueState(card)))) return false;
        return true;
      });
  }

  function openAskBoardDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    const saved = (() => { try { return JSON.parse(localStorage.getItem('flowboard.savedQueries') || '[]'); } catch (err) { return []; } })();
    openDialog(
      `<h2>Ask the board</h2>
       <p>Try “urgent blocked cards”, “high priority bugs due this week”, or a member/label name.</p>
       <div class="field"><input data-ask-input placeholder="urgent blocked cards due this week" /></div>
       <div class="goal-cards" data-saved-queries>${saved.length ? saved.map((query) => `<button class="btn ghost sm" data-saved-query="${esc(query)}">${esc(query)}</button>`).join('') : ''}</div>
       <div class="template-list" data-ask-results></div>
       <div class="dialog-actions">
         <button class="btn ghost sm" data-save-query>Save query</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          const input = $('[data-ask-input]', dialog);
          const results = $('[data-ask-results]', dialog);
          const renderResults = () => {
            const matches = askBoard(board, input.value);
            results.innerHTML = matches.length
              ? matches.map((entry) => `<div class="template-row">${icon('search')}<span class="grow"><strong>${esc(entry.card.title)}</strong><small>${esc(entry.list.title)}${entry.card.priority ? ` · ${esc(entry.card.priority)}` : ''}${entry.card.due ? ` · ${esc(fmtDue(entry.card.due))}` : ''}</small></span><button class="btn sm" data-ask-open="${entry.card.id}">Open</button></div>`).join('')
              : '<p class="empty-note">No matching cards.</p>';
            $$('[data-ask-open]', results).forEach((btn) => btn.addEventListener('click', () => { openCard(btn.dataset.askOpen); dialog.closest('.modal-backdrop')?.remove(); }));
          };
          input.addEventListener('input', renderResults);
          renderResults();
          $('[data-save-query]', dialog).addEventListener('click', () => {
            const value = input.value.trim();
            if (!value) return;
            const list = (() => { try { return JSON.parse(localStorage.getItem('flowboard.savedQueries') || '[]'); } catch (err) { return []; } })();
            if (!list.includes(value)) list.unshift(value);
            localStorage.setItem('flowboard.savedQueries', JSON.stringify(list.slice(0, 8)));
            toast('Query saved');
          });
          $$('[data-saved-query]', dialog).forEach((btn) => btn.addEventListener('click', () => {
            input.value = btn.dataset.savedQuery;
            renderResults();
          }));
        },
      }
    );
  }

  /* ------------------------------ board as code ------------------------------ */
  function boardAsCode(board) {
    return JSON.stringify({
      title: board.title,
      bg: board.bg,
      bgImageKey: board.bgImageKey || null,
      starred: !!board.starred,
      labels: board.labels || [],
      members: board.members || [],
      fields: board.fields || [],
      lists: (board.lists || []).map((list) => ({
        title: list.title,
        archived: !!list.archived,
        wipLimit: list.wipLimit || 0,
        cards: list.cards.map((card) => ({
          title: card.title,
          desc: card.desc || '',
          type: card.type || '',
          priority: card.priority || '',
          due: card.due || null,
          points: card.points || 0,
          labels: card.labels || [],
          members: card.members || [],
          checklist: card.checklist || [],
        })),
      })),
    }, null, 2);
  }

  function openBoardAsCodeDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    openDialog(
      `<h2>Board as code</h2>
       <p>Edit the JSON below and apply to update this board. Unknown fields are ignored.</p>
       <div class="field"><textarea data-bac-code rows="18" spellcheck="false">${esc(boardAsCode(board))}</textarea></div>
       <p class="empty-note" data-bac-status>Valid JSON required.</p>
       <div class="dialog-actions">
         <button class="btn ghost sm" data-bac-copy>Copy</button>
         <button class="btn primary" data-bac-apply>Apply</button>
         <button class="btn ghost" data-close>Cancel</button>
       </div>`,
      {
        onMount(dialog, close) {
          const code = $('[data-bac-code]', dialog);
          const status = $('[data-bac-status]', dialog);
          $('[data-bac-copy]', dialog).addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(code.value); toast('Copied'); } catch (err) { toast('Copy failed'); }
          });
          $('[data-bac-apply]', dialog).addEventListener('click', () => {
            let parsed;
            try { parsed = JSON.parse(code.value); } catch (err) { status.textContent = 'Invalid JSON — check syntax.'; return; }
            if (!parsed || !Array.isArray(parsed.lists)) { status.textContent = 'Missing lists array.'; return; }
            board.title = parsed.title ?? board.title;
            board.bg = parsed.bg ?? board.bg;
            board.starred = !!parsed.starred;
            board.labels = Array.isArray(parsed.labels) ? parsed.labels : board.labels;
            board.members = Array.isArray(parsed.members) ? parsed.members : board.members;
            board.fields = Array.isArray(parsed.fields) ? parsed.fields : board.fields;
            board.lists = parsed.lists.map((list, index) => {
              const existing = board.lists[index];
              const cards = (list.cards || []).map((card, cardIndex) => {
                const base = existing?.cards?.[cardIndex] || {};
                return {
                  ...base,
                  title: card.title ?? base.title ?? 'Untitled',
                  desc: card.desc ?? base.desc ?? '',
                  type: card.type ?? base.type ?? '',
                  priority: card.priority ?? base.priority ?? '',
                  due: card.due ?? base.due ?? null,
                  points: card.points ?? base.points ?? 0,
                  labels: Array.isArray(card.labels) ? card.labels : base.labels || [],
                  members: Array.isArray(card.members) ? card.members : base.members || [],
                  checklist: Array.isArray(card.checklist) ? card.checklist : base.checklist || [],
                  updatedAt: Date.now(),
                };
              });
              return {
                id: existing?.id || uid('list'),
                title: list.title ?? existing?.title ?? 'List',
                archived: !!list.archived,
                wipLimit: Number(list.wipLimit) || 0,
                cards,
              };
            });
            save('Board updated from code');
            render();
            close();
            toast('Board updated from code');
          });
        },
      }
    );
  }


  /* ------------------------------ auto-triage & self-healing ------------------------------ */
  function triageCard(board, card) {
    const text = `${card.title || ''} ${card.desc || ''}`.toLowerCase();
    const rules = [
      { keys: ['bug', 'error', 'crash', 'fix', 'broken'], type: 'bug', priority: 'high', labels: ['Bug'] },
      { keys: ['feature', 'add', 'new', 'implement'], type: 'feature', priority: 'medium' },
      { keys: ['urgent', 'asap', 'critical', 'blocker'], priority: 'urgent' },
      { keys: ['design', 'ui', 'ux', 'style'], labels: ['Design'] },
      { keys: ['docs', 'documentation', 'readme'], labels: ['Docs'] },
    ];
    const priorityRank = { low: 1, medium: 2, high: 3, urgent: 4 };
    rules.forEach((rule) => {
      if (!rule.keys.some((key) => text.includes(key))) return;
      if (rule.type && !card.type) card.type = rule.type;
      if (rule.priority && (!card.priority || priorityRank[rule.priority] > priorityRank[card.priority])) card.priority = rule.priority;
      (rule.labels || []).forEach((name) => {
        const label = (board.labels || []).find((item) => String(item.name || '').toLowerCase() === name.toLowerCase());
        if (label && !(card.labels || []).includes(label.id)) {
          card.labels = card.labels || [];
          card.labels.push(label.id);
        }
      });
    });
  }

  function selfHealBoard(board) {
    const staleCutoff = Date.now() - 30 * DAY;
    const archived = [];
    board.lists.forEach((list) => {
      list.cards.forEach((card) => {
        if (card.archived) return;
        const last = card.activity?.[0]?.ts || card.updatedAt || card.createdAt || 0;
        if (last && last < staleCutoff) {
          card.archived = true;
          archived.push(card.title);
          logCard(card, 'Self-heal archived this stale card', 'archive');
        }
      });
    });
    board.lists.forEach((list) => { list.cards = list.cards.filter((card) => !card.archived || true); });
    return archived;
  }

  function openSelfHealDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    const stale = board.lists.flatMap((list) => list.cards.filter((card) => {
      if (card.archived) return false;
      const last = card.activity?.[0]?.ts || card.updatedAt || card.createdAt || 0;
      return last && last < Date.now() - 30 * DAY;
    }));
    openDialog(
      `<h2>Self-heal board</h2>
       <p>${stale.length} card${stale.length === 1 ? '' : 's'} have had no activity for 30 days.</p>
       <div class="template-list">${stale.length ? stale.map((card) => `<div class="template-row">${icon('archive')}<span class="grow"><strong>${esc(card.title)}</strong><small>last touched ${timeAgo(card.activity?.[0]?.ts || card.updatedAt || card.createdAt)}</small></span></div>`).join('') : '<p class="empty-note">Nothing to clean up.</p>'}</div>
       <div class="dialog-actions">
         <button class="btn danger" data-self-heal ${stale.length ? '' : 'disabled'}>Archive stale cards</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog, close) {
          $('[data-self-heal]', dialog)?.addEventListener('click', () => {
            const archived = selfHealBoard(board);
            save(`Self-healed ${archived.length} cards`);
            render();
            close();
            toast(`Archived ${archived.length} stale card${archived.length === 1 ? '' : 's'}`);
          });
        },
      }
    );
  }

  /* ------------------------------ portfolio forecast ------------------------------ */
  function portfolioThroughput(boards, weeks = 8) {
    const now = todayStart();
    const buckets = Array.from({ length: weeks }, () => 0);
    boards.forEach((board) => {
      doneCards(board).forEach((card) => {
        const end = card.doneAt || card.updatedAt || now;
        const ageWeeks = Math.floor((now - end) / (7 * DAY));
        if (ageWeeks >= 0 && ageWeeks < weeks) buckets[ageWeeks] += Number(card.points) || 1;
      });
    });
    return buckets.reverse();
  }

  function portfolioForecast(boards, runs = 1000) {
    const buckets = portfolioThroughput(boards, 8).filter((value) => value > 0);
    if (!buckets.length) return null;
    const remaining = boards.reduce((sum, board) => sum + board.lists
      .filter((list) => !/done|complete|published|shipped/i.test(list.title))
      .flatMap((list) => list.cards.filter((card) => !card.archived))
      .reduce((inner, card) => inner + (Number(card.points) || 1), 0), 0);
    if (!remaining) return { remaining: 0, percentiles: { 50: 0, 85: 0, 95: 0 } };
    const results = [];
    for (let run = 0; run < runs; run++) {
      let left = remaining;
      let weeks = 0;
      while (left > 0 && weeks < 52) {
        const sample = buckets[Math.floor(Math.random() * buckets.length)];
        left -= sample || 1;
        weeks++;
      }
      results.push(weeks);
    }
    results.sort((a, b) => a - b);
    const percentile = (p) => results[Math.min(results.length - 1, Math.floor((p / 100) * results.length))];
    return { remaining, percentiles: { 50: percentile(50), 85: percentile(85), 95: percentile(95) } };
  }

  function openPortfolioForecastDialog() {
    const boards = visibleBoards();
    const forecast = portfolioForecast(boards);
    const atRisk = boards.flatMap((board) => board.lists
      .filter((list) => !/done|complete|published|shipped/i.test(list.title))
      .flatMap((list) => list.cards.filter((card) => !card.archived).map((card) => ({ board, list, card, risk: cardRisk(board, card) }))))
      .sort((a, b) => b.risk.score - a.risk.score)
      .slice(0, 10);
    openDialog(
      `<h2>Portfolio forecast</h2>
       <p>${boards.length} board${boards.length === 1 ? '' : 's'} · ${forecast ? forecast.remaining : 0} points remaining.</p>
       <div class="popover-title" style="padding:8px 0 6px">Monte Carlo (1,000 runs)</div>
       ${forecast ? (forecast.remaining === 0
         ? '<p class="empty-note">All work is done.</p>'
         : `<p class="empty-note">50% by ${forecast.percentiles[50]} week${forecast.percentiles[50] === 1 ? '' : 's'}, 85% by ${forecast.percentiles[85]}, 95% by ${forecast.percentiles[95]}.</p>`) : '<p class="empty-note">Need completed cards with points to forecast.</p>'}
       <div class="popover-title" style="padding:12px 0 6px">Top risks across boards</div>
       <div class="template-list">
         ${atRisk.length ? atRisk.map((entry) => `<div class="template-row"><span class="badge due-overdue">${entry.risk.score}</span><span class="grow"><strong>${esc(entry.card.title)}</strong><small>${esc(entry.board.title)} · ${esc(entry.list.title)} · ${entry.risk.reasons.join(', ') || 'low risk'}</small></span><button class="btn sm" data-pf-open="${entry.card.id}" data-pf-board="${entry.board.id}">Open</button></div>`).join('') : '<p class="empty-note">No open risks.</p>'}
       </div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog, close) {
          $$('[data-pf-open]', dialog).forEach((btn) => btn.addEventListener('click', () => {
            const board = state.boards.find((item) => item.id === btn.dataset.pfBoard);
            if (board) { ui.view = 'board'; ui.boardId = board.id; ui.q = ''; resetFilters(); render(); }
            close();
            setTimeout(() => openCard(btn.dataset.pfOpen), 50);
          }));
        },
      }
    );
  }

  /* ------------------------------ auto-sprint planning ------------------------------ */
  function proposeSprintScope(board, capacity = 20) {
    const open = board.lists
      .filter((list) => !/done|complete|published|shipped/i.test(list.title))
      .flatMap((list) => list.cards.filter((card) => !card.archived && !card.sprintId))
      .map((card) => ({ card, risk: cardRisk(board, card) }))
      .sort((a, b) => b.risk.score - a.risk.score || (b.card.priority === 'urgent') - (a.card.priority === 'urgent'));
    const chosen = [];
    let total = 0;
    open.forEach((entry) => {
      const points = Number(entry.card.points) || 1;
      if (total + points <= capacity) {
        chosen.push(entry);
        total += points;
      }
    });
    return { chosen, total, capacity };
  }

  function openAutoSprintDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    const { chosen, total, capacity } = proposeSprintScope(board, 20);
    openDialog(
      `<h2>Auto-plan sprint</h2>
       <p>Proposed scope: ${chosen.length} card${chosen.length === 1 ? '' : 's'} · ${total}/${capacity} points. Sorted by risk and priority.</p>
       <div class="template-list">
         ${chosen.length ? chosen.map((entry) => `<div class="template-row">${icon('check-square')}<span class="grow"><strong>${esc(entry.card.title)}</strong><small>${entry.card.points || 1}pt · risk ${entry.risk.score}${entry.card.priority ? ` · ${esc(entry.card.priority)}` : ''}</small></span></div>`).join('') : '<p class="empty-note">No open cards available.</p>'}
       </div>
       <div class="field"><label for="autoSprintTitle">Sprint title</label><input id="autoSprintTitle" value="Auto sprint" maxlength="50" /></div>
       <div class="dialog-actions">
         <button class="btn primary" data-auto-sprint-create ${chosen.length ? '' : 'disabled'}>Create sprint</button>
         <button class="btn ghost" data-close>Cancel</button>
       </div>`,
      {
        onMount(dialog, close) {
          $('[data-auto-sprint-create]', dialog)?.addEventListener('click', () => {
            const title = $('[data-autoSprintTitle]', dialog).value.trim() || 'Auto sprint';
            const sprint = { id: uid('sprint'), title, start: Date.now(), end: Date.now() + 14 * DAY, goal: 'Auto-planned scope', active: true };
            board.sprints = board.sprints || [];
            board.sprints.forEach((item) => (item.active = false));
            board.sprints.push(sprint);
            chosen.forEach((entry) => (entry.card.sprintId = sprint.id));
            save(`Created ${title} with ${chosen.length} cards`);
            render();
            close();
            toast(`Created ${title}`);
          });
        },
      }
    );
  }

  /* ------------------------------ immutable audit chain ------------------------------ */
  function verifyAuditChain(board) {
    if (!board?.auditChain?.length) return { ok: true, checked: 0 };
    let prev = 'GENESIS';
    let checked = 0;
    for (const entry of board.auditChain) {
      if (entry.prevHash !== prev) return { ok: false, checked, brokenAt: entry.ts };
      const expected = auditHash ? auditHash(`${entry.prevHash}|${entry.ts}|${entry.action}|${entry.detail}`) : entry.hash;
      if (expected !== entry.hash) return { ok: false, checked, brokenAt: entry.ts };
      prev = entry.hash;
      checked++;
    }
    return { ok: true, checked };
  }

  function openAuditChainDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    const result = verifyAuditChain(board);
    const entries = (board.auditChain || []).slice(-40).reverse();
    openDialog(
      `<h2>Immutable audit chain</h2>
       <p>${board.auditChain?.length || 0} entries · ${result.ok ? 'chain intact' : 'chain broken'}.</p>
       <div class="template-list">
         ${entries.length ? entries.map((entry) => `<div class="template-row">${icon(entry.action || 'activity')}<span class="grow"><strong>${esc(entry.detail)}</strong><small>${timeAgo(entry.ts)} · ${esc(entry.hash)}</small></span></div>`).join('') : '<p class="empty-note">No audit entries yet.</p>'}
       </div>
       <div class="dialog-actions">
         <button class="btn ghost sm" data-verify-audit>Verify chain</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          $('[data-verify-audit]', dialog)?.addEventListener('click', () => {
            const next = verifyAuditChain(board);
            toast(next.ok ? `Chain intact · ${next.checked} entries` : 'Chain broken — tampering detected');
          });
        },
      }
    );
  }

  /* ------------------------------ offline AI standup ------------------------------ */
  function boardStandup(board) {
    const openCards = board.lists.flatMap((list) => list.cards.filter((card) => !card.archived && !/done|complete|published|shipped/i.test(list.title)));
    const doneCardsList = board.lists.filter((list) => /done|complete|published|shipped/i.test(list.title)).flatMap((list) => list.cards.filter((card) => !card.archived));
    const overdue = openCards.filter((card) => card.due && dueState(card) === 'overdue');
    const blocked = openCards.filter((card) => isCardBlocked(board, card).length);
    const urgent = openCards.filter((card) => card.priority === 'urgent' || card.priority === 'high');
    const unassigned = openCards.filter((card) => !(card.members || []).length && !card.assignee);
    const top = [...openCards].sort((a, b) => cardRisk(board, b).score - cardRisk(board, a).score).slice(0, 5);
    const lines = [];
    lines.push(`Standup for ${board.title}: ${openCards.length} open, ${doneCardsList.length} done.`);
    if (overdue.length) lines.push(`Overdue: ${overdue.length} (${overdue.map((card) => card.title).slice(0, 3).join(', ')}).`);
    if (blocked.length) lines.push(`Blocked: ${blocked.length}.`);
    if (urgent.length) lines.push(`High/urgent priority: ${urgent.length}.`);
    if (unassigned.length) lines.push(`Unassigned: ${unassigned.length}.`);
    lines.push('Top focus:');
    top.forEach((card, index) => lines.push(`${index + 1}. ${card.title} (risk ${cardRisk(board, card).score})`));
    if (!top.length) lines.push('No open work — great job!');
    return lines.join('\n');
  }

  function openStandupDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    const text = boardStandup(board);
    openDialog(
      `<h2>AI standup (offline)</h2>
       <p>Generated locally from board activity — no network needed.</p>
       <div class="field"><textarea data-standup readonly rows="14">${esc(text)}</textarea></div>
       <div class="dialog-actions">
         <button class="btn ghost sm" data-copy-standup>Copy</button>
         <button class="btn primary" data-close>Done</button>
       </div>`,
      {
        onMount(dialog) {
          $('[data-copy-standup]', dialog)?.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText($('[data-standup]', dialog).value); toast('Copied'); } catch (err) { toast('Copy failed'); }
          });
        },
      }
    );
  }

  /* ------------------------------ encrypted backups (E2E) ------------------------------ */
  async function deriveKey(passphrase, salt) {
    const encoder = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptBackup(text, passphrase) {
    const encoder = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(passphrase, salt);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(text));
    const bundle = {
      v: 1,
      salt: Array.from(salt),
      iv: Array.from(iv),
      data: Array.from(new Uint8Array(ciphertext)),
    };
    return JSON.stringify(bundle);
  }

  async function decryptBackup(bundleText, passphrase) {
    const bundle = JSON.parse(bundleText);
    const salt = new Uint8Array(bundle.salt);
    const iv = new Uint8Array(bundle.iv);
    const data = new Uint8Array(bundle.data);
    const key = await deriveKey(passphrase, salt);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return new TextDecoder().decode(plaintext);
  }

  function openEncryptedBackupDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    openDialog(
      `<h2>Encrypted backup</h2>
       <p>Export this board (or all boards) as an AES-GCM encrypted file. The passphrase never leaves your browser.</p>
       <div class="field"><label for="encPass">Passphrase</label><input id="encPass" type="password" data-enc-pass placeholder="Strong passphrase" /></div>
       <div class="field"><label for="encScope">Scope</label><select id="encScope" data-enc-scope><option value="board">This board</option><option value="all">All boards</option></select></div>
       <div class="dialog-actions" style="justify-content:flex-start">
         <button class="btn primary sm" data-enc-export>Export encrypted</button>
       </div>
       <div class="popover-title" style="padding:12px 0 6px">Import</div>
       <div class="field"><label for="encFile">Encrypted file</label><input id="encFile" type="file" accept=".enc,.json" data-enc-file /></div>
       <div class="field"><label for="encPassImport">Passphrase</label><input id="encPassImport" type="password" data-enc-pass-import placeholder="Passphrase used to encrypt" /></div>
       <div class="dialog-actions" style="justify-content:flex-start">
         <button class="btn ghost sm" data-enc-import>Import & replace</button>
       </div>
       <p class="empty-note" data-enc-status></p>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const status = $('[data-enc-status]', dialog);
          $('[data-enc-export]', dialog).addEventListener('click', async () => {
            const pass = $('[data-enc-pass]', dialog).value;
            if (!pass) return toast('Enter a passphrase.');
            const scope = $('[data-enc-scope]', dialog).value;
            const payload = scope === 'all' ? JSON.stringify(state) : JSON.stringify(board);
            status.textContent = 'Encrypting…';
            try {
              const encrypted = await encryptBackup(payload, pass);
              const blob = new Blob([encrypted], { type: 'application/json' });
              downloadBlobFile(`${scope === 'all' ? 'flowboard-all' : board.title}.enc`, blob);
              status.textContent = 'Encrypted backup downloaded.';
            } catch (err) {
              status.textContent = 'Encryption failed.';
            }
          });
          $('[data-enc-import]', dialog).addEventListener('click', async () => {
            const file = $('[data-enc-file]', dialog).files?.[0];
            const pass = $('[data-enc-pass-import]', dialog).value;
            if (!file || !pass) return toast('Choose a file and enter the passphrase.');
            status.textContent = 'Decrypting…';
            try {
              const text = await file.text();
              const json = await decryptBackup(text, pass);
              const parsed = JSON.parse(json);
              if (parsed.boards) {
                state = normalizeState(parsed) || parsed;
                persistNow(JSON.stringify(state));
              } else {
                const target = activeBoard();
                if (!target) throw new Error('Open a board first.');
                target.title = parsed.title ?? target.title;
                target.lists = parsed.lists || target.lists;
              }
              render();
              status.textContent = 'Imported successfully.';
              toast('Encrypted backup imported');
            } catch (err) {
              status.textContent = 'Decryption failed — wrong passphrase or file.';
            }
          });
        },
      }
    );
  }

  /* ------------------------------ offline smart search (TF-IDF) ------------------------------ */
  function tokenize(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((word) => word.length > 2);
  }

  function tfidfSearch(board, query) {
    const cards = board.lists.flatMap((list) => list.cards.filter((card) => !card.archived).map((card) => ({ card, list, text: `${card.title} ${card.desc || ''} ${(card.labels || []).map((id) => board.labels.find((l) => l.id === id)?.name || '').join(' ')}` })));
    const queryTerms = tokenize(query);
    if (!queryTerms.length) return [];
    const docs = cards.map((entry) => tokenize(entry.text));
    const df = new Map();
    docs.forEach((terms) => new Set(terms).forEach((term) => df.set(term, (df.get(term) || 0) + 1)));
    const n = docs.length || 1;
    const idf = (term) => Math.log((n + 1) / ((df.get(term) || 0) + 1)) + 1;
    const vector = (terms) => {
      const counts = new Map();
      terms.forEach((term) => counts.set(term, (counts.get(term) || 0) + 1));
      const vec = new Map();
      counts.forEach((count, term) => { vec.set(term, count * idf(term)); });
      return vec;
    };
    const queryVec = vector(queryTerms);
    const queryNorm = Math.sqrt([...queryVec.values()].reduce((sum, value) => sum + value * value, 0)) || 1;
    return cards.map((entry, index) => {
      const docVec = vector(docs[index]);
      const docNorm = Math.sqrt([...docVec.values()].reduce((sum, value) => sum + value * value, 0)) || 1;
      let dot = 0;
      queryVec.forEach((value, term) => { dot += value * (docVec.get(term) || 0); });
      return { ...entry, score: dot / (queryNorm * docNorm) };
    }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 12);
  }

  function openSmartSearchDialog(targetBoard) {
    const board = targetBoard || activeBoard();
    if (!board) return toast('Open a board first.');
    openDialog(
      `<h2>Smart search (offline)</h2>
       <p>Rank cards by semantic similarity — no network, no embeddings model.</p>
       <div class="field"><input data-smart-input placeholder="e.g. login crash urgent" /></div>
       <div class="template-list" data-smart-results></div>
       <div class="dialog-actions"><button class="btn primary" data-close>Done</button></div>`,
      {
        onMount(dialog) {
          const input = $('[data-smart-input]', dialog);
          const results = $('[data-smart-results]', dialog);
          const renderResults = () => {
            const matches = tfidfSearch(board, input.value);
            results.innerHTML = matches.length
              ? matches.map((entry) => `<div class="template-row">${icon('search')}<span class="grow"><strong>${esc(entry.card.title)}</strong><small>${esc(entry.list.title)} · score ${entry.score.toFixed(2)}</small></span><button class="btn sm" data-smart-open="${entry.card.id}">Open</button></div>`).join('')
              : '<p class="empty-note">Type a query to rank cards.</p>';
            $$('[data-smart-open]', results).forEach((btn) => btn.addEventListener('click', () => { openCard(btn.dataset.smartOpen); dialog.closest('.modal-backdrop')?.remove(); }));
          };
          input.addEventListener('input', renderResults);
          renderResults();
          input.focus();
        },
      }
    );
  }
