const $ = (id) => document.getElementById(id);
['server', 'token', 'board'].forEach((key) => {
  const saved = localStorage.getItem(`flowboard.${key}`);
  if (saved) $(key).value = saved;
});
$('add').addEventListener('click', async () => {
  const url = $('server').value.trim().replace(/\/$/, '');
  const token = $('token').value.trim();
  const boardId = $('board').value.trim();
  const title = $('title').value.trim();
  if (!url || !token || !boardId || !title) return ($('status').textContent = 'Fill in every field.');
  try {
    const stateRes = await fetch(`${url}/api/state?token=${encodeURIComponent(token)}`);
    const { state } = await stateRes.json();
    const board = state.boards.find((b) => b.id === boardId);
    if (!board) throw new Error('Board not found');
    const now = Date.now();
    board.lists[0].cards.push({
      id: `c_${now.toString(36)}`, title, desc: '', labels: [], due: null, dueDone: false, members: [],
      checklist: [], comments: [], attachments: [], activity: [], fieldValues: {},
      time: { estimate: 0, entries: [] }, links: [], votes: [], reactions: {}, approvals: [],
      parentId: null, sprintId: null, snoozedUntil: null, cover: null, createdAt: now, updatedAt: now,
    });
    board.activity.unshift({ id: `a_${now.toString(36)}`, ts: now, icon: 'plus', text: `Extension added “${title}”` });
    await fetch(`${url}/api/state?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
    });
    localStorage.setItem('flowboard.server', url);
    localStorage.setItem('flowboard.token', token);
    localStorage.setItem('flowboard.board', boardId);
    $('title').value = '';
    $('status').textContent = 'Card added.';
  } catch (err) {
    $('status').textContent = err.message || 'Could not add card.';
  }
});
