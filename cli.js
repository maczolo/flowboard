/* TypeScript source for the CLI. Build with `npm run build:ts`. */
const url = (process.env.FLOWBOARD_URL || 'http://localhost:3000').replace(/\/$/, '');
const token = process.env.FLOWBOARD_TOKEN || '';
const [command, ...args] = process.argv.slice(2);
const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const supabaseKey = process.env.SUPABASE_KEY || '';
function supabaseConfigured() {
    return !!supabaseUrl && !!supabaseKey;
}
async function supabaseRequest(path, method = 'GET', body) {
    return fetch(`${supabaseUrl}/rest/v1/${path}`, {
        method,
        headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            'Content-Type': 'application/json',
            ...(method === 'POST' ? { Prefer: 'resolution=merge-duplicates,return=minimal' } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}
async function supabasePull() {
    const res = await supabaseRequest('flowboard_state?id=eq.default&select=data');
    if (!res.ok)
        throw new Error(`Supabase pull failed: HTTP ${res.status} (run supabase/schema.sql first)`);
    const rows = await res.json();
    return rows[0]?.data || null;
}
async function supabasePush(nextState) {
    const res = await supabaseRequest('flowboard_state?on_conflict=id', 'POST', {
        id: 'default',
        data: nextState,
        updated_at: new Date().toISOString(),
    });
    if (!res.ok)
        throw new Error(`Supabase push failed: HTTP ${res.status} (run supabase/schema.sql first)`);
}
async function api(path, method = 'GET', body) {
    const target = `${url}${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
    const res = await fetch(target, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
        throw new Error(String(data.error || `HTTP ${res.status}`));
    return data;
}
(async () => {
    try {
        if (command === 'login') {
            const data = await api('/api/login', 'POST', { name: args[0] || 'CLI' });
            const user = data.user;
            console.log(`TOKEN=${String(data.token)}`);
            console.log(`ROLE=${user.role}`);
        }
        else if (command === 'boards') {
            const { state } = await api('/api/state');
            const boards = state.boards;
            boards.forEach((b) => console.log(`${b.id}\t${b.title}`));
        }
        else if (command === 'add-card') {
            const [boardId, listIndex, ...titleParts] = args;
            const { state } = await api('/api/state');
            const typed = state;
            const board = typed.boards.find((b) => b.id === boardId);
            const list = board?.lists[Number(listIndex || 0)];
            if (!board || !list)
                throw new Error('Board/list not found');
            const now = Date.now();
            list.cards.push({
                id: `c_${now.toString(36)}`, title: titleParts.join(' ') || 'New card', desc: '', labels: [], due: null,
                dueDone: false, members: [], checklist: [], comments: [], attachments: [], activity: [], fieldValues: {},
                time: { estimate: 0, entries: [] }, links: [], votes: [], reactions: {}, approvals: [], parentId: null,
                sprintId: null, snoozedUntil: null, cover: null, createdAt: now, updatedAt: now,
            });
            board.activity.unshift({ id: `a_${now.toString(36)}`, ts: now, icon: 'plus', text: `CLI added “${titleParts.join(' ')}”` });
            await api('/api/state', 'POST', { state: typed });
            console.log('Card added');
        }
        else if (command === 'templates') {
            const data = await api('/api/marketplace');
            data.templates.forEach((t) => console.log(`${t.title}\t★${t.rating}`));
        }
        else if (command === 'warehouse') {
            const data = await api('/api/warehouse/export');
            console.log(JSON.stringify(data.rows, null, 2));
        }
        else if (command === 'openapi') {
            const data = await api('/api/openapi.json');
            console.log(JSON.stringify(data, null, 2));
        }
        else if (command === 'sync') {
            const direction = args[0] || 'both';
            if (supabaseConfigured()) {
                if (direction === 'pull' || direction === 'both') {
                    const remote = await supabasePull();
                    if (!remote)
                        throw new Error('No Supabase workspace row yet — push first with: sync push');
                    await api('/api/state', 'POST', { state: remote });
                    console.log('Pulled Supabase state into the local server');
                }
                if (direction === 'push' || direction === 'both') {
                    const { state } = await api('/api/state');
                    await supabasePush(state);
                    console.log('Pushed local state to Supabase');
                }
            }
            else {
                const { state } = await api('/api/state');
                await api('/api/state', 'POST', { state });
                console.log('State synced');
            }
        }
        else {
            console.log('Commands: login <name> | boards | add-card <boardId> <listIndex> <title…> | templates | warehouse | openapi | sync [pull|push]');
        }
    }
    catch (err) {
        console.error(`Error: ${err.message}`);
        process.exitCode = 1;
    }
})();
