-- Breezze optional Supabase schema. METADATA ONLY. No audio, video, blobs, or storage buckets.
-- Apply only after the Breezze Supabase project is activated and database access is verified.
-- Rows are private to the authenticated owner via RLS. No anonymous CRUD permissions.

create table if not exists public.breezze_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('radio-browser', 'jamendo')),
  provider_item_id text not null,
  title text not null,
  artist text,
  artwork_url text,
  media_kind text not null check (media_kind in ('track','live-radio','video')),
  saved_at timestamptz not null default now(),
  primary key (user_id, provider, provider_item_id)
);

create table if not exists public.breezze_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('radio-browser', 'jamendo')),
  provider_item_id text not null,
  title text not null,
  artist text,
  media_kind text not null check (media_kind in ('track','live-radio','video')),
  played_at timestamptz not null default now()
);

create index if not exists breezze_history_user_time on public.breezze_history (user_id, played_at desc);

create table if not exists public.breezze_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'dark' check (theme in ('dark','light')),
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
  provider text not null check (provider in ('radio-browser','jamendo')),
  provider_item_id text not null,
  title text not null,
  artist text,
  position integer not null check (position >= 0),
  primary key (playlist_id, provider, provider_item_id)
);

alter table public.breezze_favorites enable row level security;
alter table public.breezze_history enable row level security;
alter table public.breezze_preferences enable row level security;
alter table public.breezze_playlists enable row level security;
alter table public.breezze_playlist_items enable row level security;

revoke all on public.breezze_favorites, public.breezze_history, public.breezze_preferences,
  public.breezze_playlists, public.breezze_playlist_items from anon;
grant select, insert, update, delete on public.breezze_favorites, public.breezze_history,
  public.breezze_preferences, public.breezze_playlists, public.breezze_playlist_items to authenticated;
grant usage, select on sequence public.breezze_history_id_seq to authenticated;

create policy "owner favorites" on public.breezze_favorites for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner history" on public.breezze_history for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner preferences" on public.breezze_preferences for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner playlists" on public.breezze_playlists for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner playlist items" on public.breezze_playlist_items for all to authenticated
  using (
    (select auth.uid()) = user_id and
    exists (select 1 from public.breezze_playlists p where p.id = playlist_id and p.user_id = (select auth.uid()))
  )
  with check (
    (select auth.uid()) = user_id and
    exists (select 1 from public.breezze_playlists p where p.id = playlist_id and p.user_id = (select auth.uid()))
  );
