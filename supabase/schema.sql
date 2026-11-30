-- Flowboard Supabase sync schema.
-- Run once in the Supabase SQL editor, then paste the project URL and anon key
-- into Flowboard Settings → Supabase sync.
--
-- NOTE: the policies below allow any client with the anon key to read/write the
-- shared state row. That is convenient for a personal demo. For production,
-- replace them with Supabase Auth policies scoped to a user or workspace id.

create table if not exists public.flowboard_state (
  id text primary key default 'default',
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.flowboard_state enable row level security;

drop policy if exists "flowboard read" on public.flowboard_state;
drop policy if exists "flowboard insert" on public.flowboard_state;
drop policy if exists "flowboard update" on public.flowboard_state;

create policy "flowboard read"
  on public.flowboard_state for select
  to anon, authenticated
  using (true);

create policy "flowboard insert"
  on public.flowboard_state for insert
  to anon, authenticated
  with check (true);

create policy "flowboard update"
  on public.flowboard_state for update
  to anon, authenticated
  using (true)
  with check (true);

-- Public bucket for attachment/background blobs synced from IndexedDB.
insert into storage.buckets (id, name, public)
values ('flowboard-attachments', 'flowboard-attachments', true)
on conflict (id) do update set public = true;

drop policy if exists "flowboard blobs read" on storage.objects;
drop policy if exists "flowboard blobs write" on storage.objects;

create policy "flowboard blobs read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'flowboard-attachments');

create policy "flowboard blobs write"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'flowboard-attachments');
