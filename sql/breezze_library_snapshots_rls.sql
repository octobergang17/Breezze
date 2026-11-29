-- Breezze V8: opt-in cloud sync for local library METADATA ONLY.
-- Not a song database, media store, playlist stream, or shared service token.
-- Review on a staging project before running: current project is INACTIVE.
-- PostgreSQL/Supabase: auth.users ownership, default deny, no anonymous access.

create table if not exists public.breezze_library_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  document jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint breezze_library_document_object check (
    jsonb_typeof(document) = 'object'
    and document->>'version' = '2'
    and jsonb_typeof(document->'profiles') = 'array'
    and jsonb_array_length(document->'profiles') between 1 and 5
  ),
  constraint breezze_library_document_size check (
    octet_length(document::text) < 1500000
  )
);

alter table public.breezze_library_snapshots enable row level security;
alter table public.breezze_library_snapshots force row level security;

revoke all on public.breezze_library_snapshots from public, anon;
grant select, insert, update, delete
  on public.breezze_library_snapshots to authenticated;

drop policy if exists breezze_library_select_own on public.breezze_library_snapshots;
create policy breezze_library_select_own
  on public.breezze_library_snapshots for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists breezze_library_insert_own on public.breezze_library_snapshots;
create policy breezze_library_insert_own
  on public.breezze_library_snapshots for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists breezze_library_update_own on public.breezze_library_snapshots;
create policy breezze_library_update_own
  on public.breezze_library_snapshots for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists breezze_library_delete_own on public.breezze_library_snapshots;
create policy breezze_library_delete_own
  on public.breezze_library_snapshots for delete to authenticated
  using ((select auth.uid()) = user_id);
