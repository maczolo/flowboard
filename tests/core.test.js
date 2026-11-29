/* Pure-logic tests for Flowboard's core module.
   Run with: node --test tests/core.test.js
   The app itself needs no Node.js; these tests only exercise the classic
   script in src/00-core.js inside a small VM sandbox. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

function loadCore() {
  const store = new Map();
  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    matchMedia: () => ({ matches: false }),
    BroadcastChannel: class { postMessage() {} },
    setTimeout,
    clearTimeout,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', '00-core.js'), 'utf8');
  const names = [
    'DAY', 'startOfDay', 'todayStart', 'fmtDue', 'dueState', 'nextRecurrence',
    'markdownToHtml', 'highlightMentions', 'mentionAliases', 'cardMatches',
    'runRules', 'visibleLists', 'visibleCards', 'boardCardCount', 'normalizeState', 'mergeStates',
    'uid', 'esc', 'toISODate', 'readableColor', 'inkFor', 'retargetCard', 'groupWorkCards', 'portfolioSummary',
  ];
  vm.runInContext(`${source}\n;globalThis.__api = { ${names.join(', ')} };`, ctx);
  return { api: sandbox.__api, store, ctx };
}

const { api } = loadCore();

function makeCard(overrides = {}) {
  return {
    id: 'c1', title: 'Test card', desc: '', labels: [], due: null, dueDone: false,
    members: [], checklist: [], comments: [], attachments: [], activity: [],
    fieldValues: {}, createdAt: Date.now(), updatedAt: Date.now(), ...overrides,
  };
}

function makeBoard(cards = []) {
  return {
    id: 'b1', title: 'Board', bg: 'aurora', starred: false, createdAt: 0, labels: [],
    members: [], lists: [{ id: 'l1', title: 'To do', cards }], activity: [], templates: [],
    fields: [], rules: [],
  };
}

test('dueState classifies dates correctly', () => {
  const now = Date.now();
  assert.equal(api.dueState(makeCard()), '');
  assert.equal(api.dueState(makeCard({ due: now - api.DAY })), 'overdue');
  assert.equal(api.dueState(makeCard({ due: now })), 'today');
  assert.equal(api.dueState(makeCard({ due: now + api.DAY })), 'soon');
  assert.equal(api.dueState(makeCard({ due: now + 10 * api.DAY })), 'later');
  assert.equal(api.dueState(makeCard({ due: now - api.DAY, dueDone: true })), 'done');
});

test('fmtDue uses human labels for nearby days', () => {
  const now = Date.now();
  assert.equal(api.fmtDue(now), 'Today');
  assert.equal(api.fmtDue(now + api.DAY), 'Tomorrow');
  assert.equal(api.fmtDue(now - api.DAY), 'Yesterday');
});

test('nextRecurrence advances by the chosen rule', () => {
  const d = new Date(2026, 0, 15, 12).getTime();
  assert.equal(api.toISODate(api.nextRecurrence(d, 'daily')), '2026-01-16');
  assert.equal(api.toISODate(api.nextRecurrence(d, 'weekly')), '2026-01-22');
  assert.equal(api.toISODate(api.nextRecurrence(d, 'monthly')), '2026-02-15');
  assert.equal(api.nextRecurrence(d, ''), d);
});

test('label colours are darkened until white text is AA-contrast', () => {
  for (const color of ['#a855f7', '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#14b8a6']) {
    const rgb = [1, 3, 5].map((i) => parseInt(api.readableColor(color).slice(i, i + 2), 16) / 255);
    const linear = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    assert.ok(1.05 / (luminance + 0.05) >= 4.5, `${color} should pass contrast`);
  }
});

test('markdown is sanitized and supports common formatting', () => {
  const html = api.markdownToHtml('<script>alert(1)</script> **bold** `code`\n- one\n- two', null);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('<strong>bold</strong>'));
  assert.ok(html.includes('<code>code</code>'));
  assert.ok(html.includes('<li>one</li><li>two</li>'));
});

test('markdown renders tables and task lists', () => {
  const html = api.markdownToHtml('- [x] done item\n- [ ] open item\n\n| A | B |\n| --- | --- |\n| 1 | 2 |', null);
  assert.ok(html.includes('class="task-list"'));
  assert.ok(html.includes('checked'));
  assert.ok(html.includes('<table class="md-table">'));
  assert.ok(html.includes('<th>A</th>'));
  assert.ok(html.includes('<td>1</td>'));
});

test('markdown keeps only safe link protocols', () => {
  const safe = api.markdownToHtml('[site](https://example.com)', null);
  const unsafe = api.markdownToHtml('[bad](javascript:alert(1))', null);
  assert.ok(safe.includes('href="https://example.com"'));
  assert.ok(!unsafe.includes('<a '));
});

test('mentions resolve full names and first names', () => {
  const board = makeBoard();
  board.members = [{ id: 'm_ava', name: 'Ava Chen' }, { id: 'm_you', name: 'You' }];
  const aliases = api.mentionAliases(board);
  assert.equal(JSON.stringify(aliases.map((a) => a.alias).sort()), JSON.stringify(['Ava', 'Ava Chen', 'You', 'me'].sort()));
  const html = api.highlightMentions(api.esc('@Ava and @Ava Chen'), board);
  assert.equal((html.match(/class="mention"/g) || []).length, 2);
});

test('cardMatches respects labels, members, due and custom fields', () => {
  const { api: localApi, ctx } = loadCore();
  const board = makeBoard();
  board.labels = [{ id: 'l1', name: 'Design', color: '#fff' }];
  board.members = [{ id: 'm1', name: 'Ava' }];
  const card = makeCard({ labels: ['l1'], members: ['m1'], due: Date.now(), fieldValues: { f1: 'High' } });

  assert.equal(localApi.cardMatches(board, card), true);
  assert.equal(localApi.cardMatches(board, { ...card, archived: true }), false);

  vm.runInContext('ui.filters.labels.push("l2")', ctx);
  assert.equal(localApi.cardMatches(board, card), false);
  vm.runInContext('ui.filters.labels.length = 0; ui.filters.members.push("m2")', ctx);
  assert.equal(localApi.cardMatches(board, card), false);
  vm.runInContext('ui.filters.members.length = 0; ui.filters.fields.f1 = "High"', ctx);
  assert.equal(localApi.cardMatches(board, card), true);
  vm.runInContext('ui.filters.fields.f1 = "Low"', ctx);
  assert.equal(localApi.cardMatches(board, card), false);
});

test('runRules applies label, move, due, archive and offset actions', () => {
  const board = makeBoard([makeCard({ id: 'c1', labels: [], title: 'Card' })]);
  board.lists.push({ id: 'l2', title: 'Done', cards: [] });
  board.labels = [{ id: 'lab1', name: 'Urgent', color: '#f00' }];
  const card = board.lists[0].cards[0];

  board.rules = [{ trigger: 'created', targetId: 'l1', action: 'label', actionId: 'lab1' }];
  api.runRules(board, { type: 'card-created', card, list: board.lists[0] });
  assert.deepEqual(card.labels, ['lab1']);

  board.rules = [{ trigger: 'moved', targetId: 'l2', action: 'due-done' }];
  api.runRules(board, { type: 'card-moved', card, to: board.lists[1] });
  assert.equal(card.dueDone, true);

  board.rules = [{ trigger: 'moved', targetId: 'l2', action: 'move', actionId: 'l2' }];
  api.runRules(board, { type: 'card-moved', card, to: board.lists[1] });
  assert.equal(board.lists[0].cards.length, 0);
  assert.equal(board.lists[1].cards.length, 1);

  board.rules = [{ trigger: 'label', targetId: 'lab1', action: 'due-offset', value: 5 }];
  const before = card.due;
  api.runRules(board, { type: 'label-added', card, label: board.labels[0] });
  assert.ok(card.due > before);

  board.rules = [{ trigger: 'created', targetId: 'l1', action: 'archive' }];
  api.runRules(board, { type: 'card-created', card, list: board.lists[0] });
  assert.equal(card.archived, true);
});

test('normalizeState fills missing fields and marks the version', () => {
  const raw = { boards: [{ id: 'b1', lists: [{ id: 'l1', cards: [{ id: 'c1' }] }] }] };
  const state = api.normalizeState(raw);
  assert.equal(state.version, 2);
  const board = state.boards[0];
  for (const key of ['labels', 'members', 'lists', 'activity', 'templates', 'fields', 'rules']) {
    assert.ok(Array.isArray(board[key]), `${key} should be an array`);
  }
  const card = board.lists[0].cards[0];
  for (const key of ['labels', 'members', 'checklist', 'comments', 'attachments', 'activity']) {
    assert.ok(Array.isArray(card[key]), `card.${key} should be an array`);
  }
  assert.equal(JSON.stringify(card.fieldValues), '{}');
});

test('mergeStates merges cards by last update instead of replacing the board', () => {
  const local = {
    version: 2,
    boards: [makeBoard([makeCard({ id: 'a', title: 'Local edit', updatedAt: 200 }), makeCard({ id: 'b', title: 'Only local', updatedAt: 100 })])],
  };
  const remote = {
    version: 2,
    boards: [{ ...makeBoard([makeCard({ id: 'a', title: 'Older remote', updatedAt: 100 }), makeCard({ id: 'c', title: 'Remote new', updatedAt: 150 })]), lastSeen: 1 }],
  };
  const merged = api.mergeStates(local, remote);
  const cards = merged.boards[0].lists[0].cards;
  assert.equal(JSON.stringify(cards.map((c) => c.id).sort()), JSON.stringify(['a', 'b', 'c']));
  assert.equal(cards.find((c) => c.id === 'a').title, 'Local edit');
  assert.equal(cards.find((c) => c.id === 'c').title, 'Remote new');
});

test('visible lists and cards skip archived items', () => {
  const board = makeBoard([makeCard({ id: 'c1' }), makeCard({ id: 'c2', archived: true })]);
  board.lists.push({ id: 'l2', title: 'Archived', cards: [], archived: true });
  assert.equal(api.visibleLists(board).length, 1);
  assert.equal(api.visibleCards(board.lists[0]).length, 1);
  assert.equal(api.boardCardCount(board), 1);
});

test('retargetCard remaps board-scoped data when sending a card to another board', () => {
  const source = makeBoard([]);
  source.labels = [{ id: 'lab1', name: 'Urgent', color: '#f00' }];
  source.members = [{ id: 'm1', name: 'Ava' }];
  const target = makeBoard([]);
  target.id = 'b2';
  target.labels = [{ id: 'lab9', name: 'urgent', color: '#00f' }];
  target.members = [{ id: 'm9', name: 'Ava' }];
  const card = makeCard({
    labels: ['lab1'], members: ['m1'], assignee: 'm1', links: ['c2'], parentId: 'p1',
    checklist: [{ id: 'chk1', text: 'Step', done: false }],
  });

  const copy = api.retargetCard(card, source, target);
  assert.notEqual(copy.id, card.id);
  assert.equal(JSON.stringify(copy.labels), JSON.stringify(['lab9']));
  assert.equal(JSON.stringify(copy.members), JSON.stringify(['m9']));
  assert.equal(copy.assignee, 'm9');
  assert.equal(JSON.stringify(copy.links), '[]');
  assert.equal(copy.parentId, null);
  assert.notEqual(copy.checklist[0].id, 'chk1');

  source.labels.push({ id: 'lab2', name: 'Design', color: '#0f0' });
  card.labels = ['lab2'];
  const copy2 = api.retargetCard(card, source, target);
  const created = target.labels.find((l) => l.name === 'Design');
  assert.ok(created, 'missing label should be created on the destination board');
  assert.equal(JSON.stringify(copy2.labels), JSON.stringify([created.id]));

  const moved = api.retargetCard(card, source, target, { keepIds: true });
  assert.equal(moved.id, card.id);
  assert.equal(moved.checklist[0].id, 'chk1');
});

test('scheduled rules run only the rule that is due', () => {
  const board = makeBoard([]);
  board.rules = [
    { id: 'r1', trigger: 'schedule', targetId: 'monday', action: 'create-card', actionId: 'l1', value: 'Weekly review' },
    { id: 'r2', trigger: 'schedule', targetId: 'tuesday', action: 'create-card', actionId: 'l1', value: 'Other' },
  ];
  api.runRules(board, { type: 'scheduled', ruleId: 'r1' });
  assert.equal(board.lists[0].cards.length, 1);
  assert.equal(board.lists[0].cards[0].title, 'Weekly review');

  board.rules = [{ id: 'r3', trigger: 'schedule', targetId: 'monday', action: 'archive' }];
  api.runRules(board, { type: 'scheduled', ruleId: 'r3' });
  assert.equal(board.lists[0].cards.length, 1, 'card actions are skipped without a card');
});

test('groupWorkCards buckets my work by urgency and sorts by due date', () => {
  const now = new Date('2026-11-29T12:00:00').getTime();
  const day = api.DAY;
  const cards = [
    makeCard({ id: 'late1', due: now - 2 * day }),
    makeCard({ id: 'late2', due: now - day }),
    makeCard({ id: 'today', due: now }),
    makeCard({ id: 'soon', due: now + 2 * day }),
    makeCard({ id: 'later', due: now + 14 * day }),
    makeCard({ id: 'none' }),
    makeCard({ id: 'done', due: now - day, dueDone: true }),
  ];
  const groups = api.groupWorkCards(cards, now);
  assert.equal(JSON.stringify(Object.keys(groups)), JSON.stringify(['overdue', 'today', 'week', 'later', 'noDate', 'done']));
  assert.equal(JSON.stringify(groups.overdue.map((c) => c.id)), JSON.stringify(['late1', 'late2']));
  assert.equal(JSON.stringify(groups.today.map((c) => c.id)), JSON.stringify(['today']));
  assert.equal(JSON.stringify(groups.week.map((c) => c.id)), JSON.stringify(['soon']));
  assert.equal(JSON.stringify(groups.later.map((c) => c.id)), JSON.stringify(['later']));
  assert.equal(JSON.stringify(groups.noDate.map((c) => c.id)), JSON.stringify(['none']));
  assert.equal(JSON.stringify(groups.done.map((c) => c.id)), JSON.stringify(['done']));
});

test('portfolioSummary rolls up boards, points, goals and due work', () => {
  const board = makeBoard([makeCard({ points: 3, due: Date.now() + api.DAY }), makeCard({ points: 2, dueDone: true })]);
  board.goals = [{ id: 'g1' }, { id: 'g2' }];
  board.sprints = [{ id: 's1', active: true }, { id: 's2', active: false }];
  const summary = api.portfolioSummary([board]);
  assert.equal(summary.boards, 1);
  assert.equal(summary.cards, 2);
  assert.equal(summary.done, 1);
  assert.equal(summary.points, 5);
  assert.equal(summary.goals, 2);
  assert.equal(summary.sprints, 1);
  assert.equal(summary.due, 1);
  assert.equal(summary.pct, 50);
});

test('normalizeState defaults new card and board fields', () => {
  const board = makeBoard([{ id: 'c-new', title: 'New' }]);
  const data = { version: 1, workspaces: [{ id: 'w1', title: 'Workspace' }], boards: [board], starters: [], dock: [] };
  const normalized = api.normalizeState(data);
  const card = normalized.boards[0].lists[0].cards[0];
  assert.equal(card.start, null);
  assert.equal(JSON.stringify(card.stickers), JSON.stringify([]));
  assert.equal(card.geo, null);
  assert.equal(JSON.stringify(normalized.boards[0].checklistTemplates), JSON.stringify([]));
  assert.equal(normalized.boards[0].bgImageKey, null);
});
