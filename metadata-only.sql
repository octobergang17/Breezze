-- Breezze V8: OPTIONAL fresh-install metadata-only Supabase schema.
-- Do NOT run this file on an existing database that already has Breezze
-- tables; CREATE TABLE IF NOT EXISTS does not replace old provider CHECKs.
-- Review sql/ytmusicapi_provider_migration.sql for an existing installation.
-- No audio, video, stream URL, DRM key, cached song or catalog storage.

create table if not exists public.breezze_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'ytmusicapi' check (provider = 'ytmusicapi'),
  provider_item_id text not null check (provider_item_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  artist text,
  artwork_url text,
  media_kind text not null default 'track' check (media_kind in ('track','video','podcast')),
  saved_at timestamptz not null default now(),
  primary key (user_id, provider, provider_item_id)
);
create table if not exists public.breezze_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'ytmusicapi' check (provider = 'ytmusicapi'),
  provider_item_id text not null check (provider_item_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  artist text,
  media_kind text not null default 'track' check (media_kind in ('track','video','podcast')),
  played_at timestamptz not null default now()
);
create index if not exists breezze_history_user_time
  on public.breezze_history(user_id, played_at desc);
create table if not exists public.breezze_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  oled_black boolean not null default true,
  silent_white boolean not null default true,
  history_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create table if not exists public.breezze_playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);
create table if not exists public.breezze_playlist_items (
  playlist_id uuid not null references public.breezze_playlists(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'ytmusicapi' check (provider = 'ytmusicapi'),
  provider_item_id text not null check (provider_item_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  artist text,
  position integer not null check (position >= 0),
  primary key (playlist_id, provider, provider_item_id)
);
create index if not exists breezze_playlist_items_order
  on public.breezze_playlist_items(playlist_id, position);

alter table public.breezze_favorites enable row level security;
alter table public.breezze_history enable row level security;
alter table public.breezze_preferences enable row level security;
alter table public.breezze_playlists enable row level security;
alter table public.breezze_playlist_items enable row level security;

revoke all on public.breezze_favorites, public.breezze_history,
  public.breezze_preferences, public.breezze_playlists,
  public.breezze_playlist_items from anon;
grant select, insert, update, delete on public.breezze_favorites,
  public.breezze_history, public.breezze_preferences,
  public.breezze_playlists, public.breezze_playlist_items to authenticated;
grant usage, select on sequence public.breezze_history_id_seq to authenticated;

drop policy if exists "owner favorites" on public.breezze_favorites;
create policy "owner favorites" on public.breezze_favorites for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "owner history" on public.breezze_history;
create policy "owner history" on public.breezze_history for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "owner preferences" on public.breezze_preferences;
create policy "owner preferences" on public.breezze_preferences for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "owner playlists" on public.breezze_playlists;
create policy "owner playlists" on public.breezze_playlists for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "owner playlist items" on public.breezze_playlist_items;
create policy "owner playlist items" on public.breezze_playlist_items for all to authenticated
  using ((select auth.uid()) = user_id and exists (
    select 1 from public.breezze_playlists p
    where p.id = playlist_id and p.user_id = (select auth.uid())
  )) with check ((select auth.uid()) = user_id and exists (
    select 1 from public.breezze_playlists p
    where p.id = playlist_id and p.user_id = (select auth.uid())
  ));
