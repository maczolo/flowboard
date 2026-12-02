# Supabase sync (optional)

Flowboard can sync its whole workspace state to a Supabase project using plain `fetch` and `WebSocket` calls — no SDK and no build step. It works on `file://`, on Vercel/Netlify, and on localhost. The app remains fully offline-first: Supabase is optional, and every feature still works without a project.

## Setup
1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor. It creates:
   - `public.flowboard_state` (workspace state)
   - `public.flowboard_templates` (shared templates)
   - `public.flowboard_audit` (append-only audit log)
   - the private `flowboard-attachments` Storage bucket
3. In Flowboard, open **Settings → Supabase sync**, enter the project URL (e.g. `https://abcd.supabase.co`) and the **anon** key, then click **Connect**.
4. Boards now sync: local saves push after a short debounce, Realtime updates open tabs instantly, and a 30-second poll acts as a fallback.

The top bar shows a purple dot while Supabase sync is configured. A second dot turns green when the Realtime socket is live, and avatars show who else is present.

## Offline edits and edge sync

Saves made while offline are queued in `localStorage` under `flowboard.supabase.pending`. When the browser reports that it is back online, Flowboard pushes the queued state **before** pulling, so a stale remote row cannot overwrite local work. On supported browsers the app also registers a `flowboard-sync` Background Sync tag; the service worker wakes open clients to flush the queue. The 30-second poll and tab-visibility checks act as fallbacks, and the queued state is cleared only after a successful server response.

## Huddles

**Board menu → Huddle** starts an audio/video mesh. Peer offers, answers, and ICE candidates travel over the existing Supabase Realtime broadcast channel, so no extra signaling server is required. The local Node server remains supported as an alternative transport. Camera and microphone permissions are requested only after you click **Join huddle**.

## Sync modes
- **Shared** (default) — one workspace row (`id = 'default'`) for everyone using the project. No sign-in required. Good for a personal demo or a trusted team.
- **Per-user** — sign in from **Settings → Supabase sync → Account & MFA**. Flowboard switches to a row keyed by `owner = auth.uid()` and the SQL policies enforce row-level security. Signing out returns to shared mode.

## What syncs
| Feature | Transport |
| --- | --- |
| Board/card state | `flowboard_state` REST push + Realtime postgres changes |
| Presence and live cursors | Supabase Realtime presence + broadcast |
| Attachments, covers, board backgrounds | Private Storage bucket + short-lived signed URLs |
| Thumbnails | `.thumb` objects generated in the browser and cached in IndexedDB |
| Cloud templates | `flowboard_templates` table |
| Audit trail | `flowboard_audit` table, batched every ~1 second |
| Auth | Supabase Auth password, magic link and TOTP MFA endpoints |

Blobs are cached in IndexedDB first, so the app still renders attachments offline. When the local cache is empty, Flowboard requests a signed URL and downloads the file.

## Calendar sync
**Board menu → Calendar sync…** subscribes to an `.ics` feed and can push due dates to a Supabase Edge Function.

- The browser fetches the feed directly when CORS allows it.
- Otherwise set **CORS proxy** to your deployed function:
  `https://<project>.supabase.co/functions/v1/calendar-sync`
- Deploy the included example: `supabase functions deploy calendar-sync --no-verify-jwt`
- Optional: `supabase secrets set CALENDAR_WEBHOOK_URL="https://…"` to forward pushed due dates to Google Calendar, Outlook, Zapier, or your own service.

## Security
The sample SQL keeps the shared row writable by the anon key so the demo works without Auth. For production:
- Delete the three `flowboard read/insert/update` policies (the `owner is null` ones) to force per-user rows.
- Keep the `flowboard user *` policies, which use `auth.uid()`.
- Keep the Storage bucket private; Flowboard only reads files through signed URLs.
- Never put a service-role key in the browser.

## CLI sync
The CLI can move state between the local server and Supabase:

```bash
SUPABASE_URL="https://abcd.supabase.co" SUPABASE_KEY="<anon-key>" node cli.js sync pull
SUPABASE_URL="https://abcd.supabase.co" SUPABASE_KEY="<anon-key>" node cli.js sync push
```

Without those variables, `node cli.js sync` keeps its original local-server behaviour.

## Files
- `src/95-supabase.js` — fetch/WebSocket client: state sync, Realtime presence/cursors, Auth + MFA, private Storage, templates and audit.
- `supabase/schema.sql` — tables, RLS policies, Realtime publication and Storage bucket.
- `supabase/functions/calendar-sync/index.ts` — example CORS proxy / due-date webhook.
