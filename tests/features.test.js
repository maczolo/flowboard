/* Pure-logic tests for the power-feature module (src/85-features.js). */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

function loadFeatures() {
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
  const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8');
  const source = `${read('00-core.js')}\n${read('85-features.js')}`;
  const names = [
    'DAY', 'startOfDay', 'todayStart', 'toISODate', 'normalizeState',
    'parseICS', 'icsDate', 'listWipLimit', 'wipBlocksMove', 'sprintBurndown',
    'cardDoneAt', 'dependencyData', 'activityByDay',
  ];
  vm.runInContext(`${source}\n;globalThis.__api = { ${names.join(', ')} };`, ctx);
  return sandbox.__api;
}

const api = loadFeatures();

function card(overrides = {}) {
  return {
    id: 'c1', title: 'Card', desc: '', labels: [], due: null, dueDone: false,
    members: [], checklist: [], comments: [], attachments: [], activity: [],
    fieldValues: {}, createdAt: 0, updatedAt: 0, archived: false, links: [],
    linkTypes: {}, sprintId: null, ...overrides,
  };
}

function board(lists) {
  return { id: 'b1', title: 'Board', lists, activity: [] };
}

test('parseICS unfolds lines and reads timed, all-day and escaped fields', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:evt-1',
    'SUMMARY:Design\\, build & ship',
    'DTSTART:20260115T090000Z',
    'DTEND:20260115T100000Z',
    'LOCATION:Room 4',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:evt-2',
    'SUMMARY:All day',
    'DTSTART;VALUE=DATE:20260116',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const events = api.parseICS(ics);
  assert.equal(events.length, 2);
  assert.equal(events[0].title, 'Design, build & ship');
  assert.equal(events[0].start, Date.UTC(2026, 0, 15, 9, 0, 0));
  assert.equal(events[0].end, Date.UTC(2026, 0, 15, 10, 0, 0));
  assert.equal(events[0].location, 'Room 4');
  assert.equal(events[1].allDay, true);
  assert.equal(new Date(events[1].start).getHours(), 12);
});

test('WIP limits block new cards but allow reordering inside the list', () => {
  const existing = card({ id: 'c1' });
  const incoming = card({ id: 'c2' });
  const list = { id: 'l1', title: 'In progress', wipLimit: 1, cards: [existing] };
  const b = board([list]);
  assert.equal(api.listWipLimit(list), 1);
  assert.match(api.wipBlocksMove(b, incoming, list), /WIP limit/);
  assert.equal(api.wipBlocksMove(b, existing, list), '');
  list.wipLimit = 0;
  assert.equal(api.wipBlocksMove(b, incoming, list), '');
});

test('sprint burndown counts remaining cards and reaches zero when done', () => {
  const start = Date.UTC(2026, 0, 1);
  const end = Date.UTC(2026, 0, 5);
  const sprint = { id: 's1', title: 'Sprint 1', start, end };
  const doneCard = card({
    id: 'c1', title: 'Done', sprintId: 's1', doneAt: Date.UTC(2026, 0, 3),
  });
  const openCard = card({ id: 'c2', title: 'Open', sprintId: 's1' });
  const b = board([
    { id: 'l1', title: 'To do', cards: [openCard] },
    { id: 'l2', title: 'Done', cards: [doneCard] },
  ]);
  const result = api.sprintBurndown(b, sprint);
  assert.equal(result.total, 2);
  assert.equal(result.points.length, 5);
  assert.equal(result.points[0].remaining, 2);
  assert.equal(result.points[result.points.length - 1].remaining, 1);
  assert.equal(api.cardDoneAt(b, doneCard), doneCard.doneAt);
  assert.equal(api.cardDoneAt(b, openCard), null);
});

test('dependencyData turns blocked-by links into directed edges', () => {
  const blocker = card({ id: 'c1', title: 'Blocker' });
  const blocked = card({
    id: 'c2', title: 'Blocked', links: ['c1'], linkTypes: { c1: 'blocked-by' },
  });
  const b = board([{ id: 'l1', title: 'To do', cards: [blocker, blocked] }]);
  const data = api.dependencyData(b);
  assert.equal(data.edges.length, 1);
  assert.equal(data.edges[0].from, 'c1');
  assert.equal(data.edges[0].to, 'c2');
  assert.equal(data.edges[0].type, 'blocks');
  assert.deepEqual([...data.cards.map((c) => c.id)].sort(), ['c1', 'c2']);
});

test('activityByDay returns one bucket per day with counts', () => {
  const today = api.todayStart();
  const b = board([{ id: 'l1', title: 'To do', cards: [card({ activity: [{ id: 'a1', ts: today }] })] }]);
  b.activity = [{ id: 'a2', ts: today - api.DAY }];
  const days = api.activityByDay([b], 3);
  assert.equal(days.length, 3);
  assert.equal(days[0].count, 0);
  assert.equal(days[1].count, 1);
  assert.equal(days[2].count, 1);
});
