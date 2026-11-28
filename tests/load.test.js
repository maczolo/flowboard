/* Lightweight load checks for large boards (no browser required). */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

function loadCore() {
  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false }),
    BroadcastChannel: class { postMessage() {} },
    setTimeout, clearTimeout,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', '00-core.js'), 'utf8');
  const names = ['normalizeState', 'cardMatches', 'visibleCards', 'cardRisk', 'boardHealth', 'rebuildSearchIndex', 'ui'];
  vm.runInContext(`${source}\n;globalThis.__api = { ${names.join(', ')}, __setState: (data) => { state = normalizeState(data); } };`, ctx);
  return sandbox.__api;
}

test('a 10,000-card board normalizes and filters in reasonable time', () => {
  const api = loadCore();
  const cards = Array.from({ length: 10000 }, (_, i) => ({
    id: `c${i}`, title: `Card ${i}`, desc: i % 3 ? 'description' : '', labels: i % 5 === 0 ? ['l1'] : [],
    due: null, done: false, members: [], checklist: [], comments: [], attachments: [], activity: [],
    fieldValues: {}, time: { estimate: 0, entries: [] }, links: [], votes: [], reactions: {}, approvals: [],
    updatedAt: Date.now(), createdAt: Date.now(),
  }));
  const raw = {
    version: 2,
    workspaces: [{ id: 'ws', title: 'WS' }],
    boards: [{
      id: 'b', title: 'Big', workspaceId: 'ws', labels: [{ id: 'l1', name: 'Design', color: '#a855f7' }],
      members: [], lists: [{ id: 'l', title: 'To do', cards }], activity: [], chat: [], sprints: [], goals: [],
      history: [], webhooks: [], savedFilters: [], savedViews: [], macros: [], trash: [], fields: [], rules: [],
    }],
  };
  const start = Date.now();
  api.__setState(raw);
  const board = api.state?.boards?.[0] || raw.boards[0];
  api.ui.q = 'card 999';
  api.rebuildSearchIndex();
  const matches = board.lists[0].cards.filter((c) => api.cardMatches(board, c)).length;
  const elapsed = Date.now() - start;
  assert.equal(matches, 11);
  assert.ok(elapsed < 5000, `normalize + filter took ${elapsed}ms`);
});

test('risk and health calculations handle a large board', () => {
  const api = loadCore();
  const cards = Array.from({ length: 3000 }, (_, i) => ({
    id: `c${i}`, title: `Card ${i}`, desc: '', labels: [], due: null, dueDone: false, members: [],
    checklist: [], comments: [], attachments: [], activity: [], fieldValues: {}, time: { estimate: 0, entries: [] },
    links: [], votes: [], reactions: {}, approvals: [],
  }));
  const board = {
    id: 'b', labels: [], members: [], lists: [{ id: 'l', title: 'To do', cards }], approvalRequired: false,
  };
  const start = Date.now();
  const risky = cards.filter((c) => api.cardRisk(board, c).score >= 40).length;
  const health = api.boardHealth(board);
  assert.equal(risky, 0);
  assert.ok(health >= 80);
  assert.ok(Date.now() - start < 5000);
});
