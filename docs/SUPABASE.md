# Supabase sync (optional)

Flowboard can sync its whole workspace state to a Supabase table using plain `fetch` calls — no SDK and no build step. It works on `file://`, on Vercel/Netlify, and on localhost.

## Setup
1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor. It creates `public.flowboard_state`.
3. In Flowboard, open **Settings → Supabase sync**, enter the project URL (e.g. `https://abcd.supabase.co`) and the **anon** key, then click **Connect**.
4. Boards now sync: local saves push after a short debounce, and the client polls the row every 10 seconds and merges remote changes.

The top bar shows a purple dot while Supabase sync is configured.

## Data model
One row (`id = 'default'`) holds the entire app state as `jsonb`, with an `updated_at` timestamp used to skip echoing our own writes. Blobs (card attachments, covers, board backgrounds) are cached in IndexedDB and also uploaded to the public `flowboard-attachments` Storage bucket, so other devices can hydrate them when the local cache is empty.

## Security
The sample SQL uses permissive anon policies so the demo works without Supabase Auth. For production, scope the row to an authenticated user/workspace and replace the policies with `auth.uid()` checks. Never put a service-role key in the browser.

## Files
- `src/95-supabase.js` — fetch-based client, debounced push, 10-second poll, merge via the existing `applyExternalState()` path.
- `supabase/schema.sql` — table and policies.
