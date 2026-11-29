-- REVIEW-ONLY optional migration for legacy Supabase installations.
-- Do NOT execute automatically. Existing records using discontinued provider
-- codes must be archived or mapped to valid ytmusicapi IDs by the owner before
-- validating constraints. Do not falsify provider IDs.
-- Take a database backup and review all application/database consumers first.
begin;
alter table if exists public.breezze_favorites
  drop constraint if exists breezze_favorites_provider_check;
alter table if exists public.breezze_history
  drop constraint if exists breezze_history_provider_check;
alter table if exists public.breezze_playlist_items
  drop constraint if exists breezze_playlist_items_provider_check;
-- NOT VALID preserves historical rows during review, but only permits
-- ytmusicapi for future inserts/updates.
alter table if exists public.breezze_favorites
  add constraint breezze_favorites_provider_check
  check (provider = 'ytmusicapi') not valid;
alter table if exists public.breezze_history
  add constraint breezze_history_provider_check
  check (provider = 'ytmusicapi') not valid;
alter table if exists public.breezze_playlist_items
  add constraint breezze_playlist_items_provider_check
  check (provider = 'ytmusicapi') not valid;
commit;
-- After explicitly reconciling historical records, validate each constraint
-- in a separate, reviewed maintenance transaction. No audio/media data stored.
