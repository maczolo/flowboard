// Example Supabase Edge Function for Flowboard calendar sync.
//
// Deploy:
//   supabase functions deploy calendar-sync --no-verify-jwt
//
// Optional secrets:
//   supabase secrets set CALENDAR_WEBHOOK_URL="https://example.com/hooks/calendar"
//
// GET  /functions/v1/calendar-sync?url=https://example.com/team.ics
//      Fetches an ICS feed server-side (no browser CORS limits) and returns it.
//
// POST /functions/v1/calendar-sync
//      Body: { token, board, events: [{ uid, title, start, end, done }] }
//      Forwards due dates to CALENDAR_WEBHOOK_URL when configured.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const url = new URL(req.url);

  if (req.method === 'GET') {
    const feed = url.searchParams.get('url');
    if (!feed || !/^https?:\/\//i.test(feed)) {
      return json({ error: 'Pass a valid ?url= ICS feed.' }, 400);
    }
    try {
      const res = await fetch(feed, {
        headers: { Accept: 'text/calendar, text/plain, */*', 'User-Agent': 'Flowboard/1.0' },
      });
      if (!res.ok) return json({ error: `Calendar returned HTTP ${res.status}.` }, 502);
      return new Response(await res.text(), {
        headers: {
          ...cors,
          'Content-Type': res.headers.get('content-type') || 'text/calendar; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        },
      });
    } catch (err) {
      return json({ error: `Could not fetch the calendar: ${(err as Error).message}` }, 502);
    }
  }

  if (req.method === 'POST') {
    const body = await req.json().catch(() => null);
    if (!body || !Array.isArray(body.events)) {
      return json({ error: 'Expected a JSON body with an events array.' }, 400);
    }
    const webhook = Deno.env.get('CALENDAR_WEBHOOK_URL');
    if (webhook) {
      const res = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: body.token || '',
          board: body.board || 'Flowboard',
          events: body.events,
        }),
      });
      if (!res.ok) return json({ error: `Webhook returned HTTP ${res.status}.` }, 502);
    }
    return json({ ok: true, forwarded: !!webhook, events: body.events.length });
  }

  return json({ error: 'Method not allowed.' }, 405);
});

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
