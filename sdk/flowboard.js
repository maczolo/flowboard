/* Minimal typed-ish JS SDK for the optional Flowboard server. */
class FlowboardClient {
  constructor(baseUrl, token) {
    this.base = String(baseUrl || 'http://localhost:3000').replace(/\/$/, '');
    this.token = token;
  }

  async request(path, method = 'GET', body) {
    const res = await fetch(`${this.base}${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(this.token)}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  login(name) { return this.request('/api/login', 'POST', { name }); }
  state() { return this.request('/api/state'); }
  saveState(state) { return this.request('/api/state', 'POST', { state }); }
  graphql(query) { return this.request('/api/graphql', 'POST', { query }); }
  webhooks() { return this.request('/api/webhooks'); }
  addWebhook(url, events) { return this.request('/api/webhooks', 'POST', { url, events }); }
  eventLog() { return this.request('/api/events/log'); }

  async addCard(boardId, listIndex, title) {
    const { state } = await this.state();
    const board = state.boards.find((b) => b.id === boardId);
    if (!board) throw new Error('Board not found');
    const now = Date.now();
    board.lists[Number(listIndex) || 0].cards.push({
      id: `c_${now.toString(36)}`, title, desc: '', labels: [], due: null, dueDone: false, members: [],
      checklist: [], comments: [], attachments: [], activity: [], fieldValues: {}, time: { estimate: 0, entries: [] },
      links: [], votes: [], reactions: {}, approvals: [], parentId: null, sprintId: null,
      snoozedUntil: null, crdt: null, cover: null, createdAt: now, updatedAt: now,
    });
    await this.saveState(state);
    return title;
  }
}

module.exports = FlowboardClient;
