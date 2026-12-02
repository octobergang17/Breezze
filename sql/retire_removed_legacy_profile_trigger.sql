-- Retire the legacy V3 profile trigger only after the former table is absent.
-- V8 uses local profiles and owner-only cloud library snapshots.
do $migration$
begin
  if to_regclass('public.profiles') is not null then
    raise exception 'Legacy profiles still exists; review before retiring trigger';
  end if;
end $migration$;
drop trigger if exists on_breezze_auth_user_created on auth.users;
