-- Flowboard Supabase schema.
-- Run once in the Supabase SQL editor, then paste the project URL and anon key
-- into Flowboard Settings → Supabase sync.
--
-- Two sync modes are supported:
--   • shared  – one workspace row keyed by id = 'default' (no sign-in required)
--   • per-user – one row per Supabase Auth user (owner column + RLS)
-- Flowboard connects in shared mode until you sign in from
-- Settings → Supabase sync → Account & MFA.

create table if not exists public.flowboard_state (
  id text primary key default 'default',
  owner uuid,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Added later by earlier versions of this schema; keep upgrades idempotent.
alter table public.flowboard_state add column if not exists owner uuid;
create unique index if not exists flowboard_state_owner_key
  on public.flowboard_state (owner);

alter table public.flowboard_state enable row level security;

drop policy if exists "flowboard read" on public.flowboard_state;
drop policy if exists "flowboard insert" on public.flowboard_state;
drop policy if exists "flowboard update" on public.flowboard_state;
drop policy if exists "flowboard user read" on public.flowboard_state;
drop policy if exists "flowboard user insert" on public.flowboard_state;
drop policy if exists "flowboard user update" on public.flowboard_state;

-- Shared workspace row. Delete these three policies if you want to force
-- every client to sign in and use the per-user policies below.
create policy "flowboard read"
  on public.flowboard_state for select
  to anon, authenticated
  using (owner is null);

create policy "flowboard insert"
  on public.flowboard_state for insert
  to anon, authenticated
  with check (owner is null);

create policy "flowboard update"
  on public.flowboard_state for update
  to anon, authenticated
  using (owner is null)
  with check (owner is null);

-- Per-user rows: a signed-in user can only touch their own workspace.
create policy "flowboard user read"
  on public.flowboard_state for select
  to authenticated
  using (owner = auth.uid());

create policy "flowboard user insert"
  on public.flowboard_state for insert
  to authenticated
  with check (owner = auth.uid());

create policy "flowboard user update"
  on public.flowboard_state for update
  to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());

-- Realtime: publish row changes so open tabs update instantly.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'flowboard_state'
  ) then
    alter publication supabase_realtime add table public.flowboard_state;
  end if;
end $$;

-- Shared templates published from any board.
create table if not exists public.flowboard_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  bg text default 'slate',
  lists jsonb not null default '[]'::jsonb,
  author text default 'Guest',
  installs integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.flowboard_templates enable row level security;

drop policy if exists "flowboard templates read" on public.flowboard_templates;
drop policy if exists "flowboard templates write" on public.flowboard_templates;
drop policy if exists "flowboard templates update" on public.flowboard_templates;

create policy "flowboard templates read"
  on public.flowboard_templates for select
  to anon, authenticated
  using (true);

create policy "flowboard templates write"
  on public.flowboard_templates for insert
  to anon, authenticated
  with check (true);

create policy "flowboard templates update"
  on public.flowboard_templates for update
  to anon, authenticated
  using (true)
  with check (true);

-- Append-only audit trail. Inserts are queued by the app and flushed in batches.
create table if not exists public.flowboard_audit (
  id bigint generated always as identity primary key,
  action text not null,
  detail text default '',
  board_id text,
  actor text default 'Guest',
  created_at timestamptz not null default now()
);

alter table public.flowboard_audit enable row level security;

drop policy if exists "flowboard audit read" on public.flowboard_audit;
drop policy if exists "flowboard audit write" on public.flowboard_audit;

create policy "flowboard audit read"
  on public.flowboard_audit for select
  to anon, authenticated
  using (true);

create policy "flowboard audit write"
  on public.flowboard_audit for insert
  to anon, authenticated
  with check (true);

-- Private bucket for attachment/background blobs synced from IndexedDB.
-- Files are served through short-lived signed URLs, never a public URL.
insert into storage.buckets (id, name, public)
values ('flowboard-attachments', 'flowboard-attachments', false)
on conflict (id) do update set public = false;

drop policy if exists "flowboard blobs read" on storage.objects;
drop policy if exists "flowboard blobs write" on storage.objects;
drop policy if exists "flowboard blobs update" on storage.objects;
drop policy if exists "flowboard blobs delete" on storage.objects;

create policy "flowboard blobs read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'flowboard-attachments');

create policy "flowboard blobs write"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'flowboard-attachments');

create policy "flowboard blobs update"
  on storage.objects for update
  to anon, authenticated
  using (bucket_id = 'flowboard-attachments')
  with check (bucket_id = 'flowboard-attachments');

create policy "flowboard blobs delete"
  on storage.objects for delete
  to anon, authenticated
  using (bucket_id = 'flowboard-attachments');
