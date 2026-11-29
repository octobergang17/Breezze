# Breezze V8 — optional cloud accounts and manual library sync

**Status:** code implemented as a draft, not deployed; Supabase project is
currently INACTIVE. This document does not certify working live sign-in.

## Purpose

Breezze stays local-first, with distinct on-device profiles. Users can
optionally use a Breezze-specific Supabase account to back up the *metadata*
of those profiles, likes, following, recommendations settings, history and
playlist IDs/custom covers, then restore it to another device. No audio or
video files, streaming URLs, cookies, passwords, Google accounts, or DRM
keys are stored in cloud tables.

## Activation steps (not performed by this draft)

1. Restore/re-activate the *existing* Breezze Supabase project only after
   checking plan/billing impact; do not create an unapproved replacement.
2. Open SQL editor in the authorized project and apply
   `sql/breezze_library_snapshots_rls.sql` after a security review.
   Alternatively deploy through audited Supabase migrations.
3. Confirm `public.breezze_library_snapshots` is exposed to authenticated
   Data API calls, with RLS enabled and `anon` grant revoked. Verify
   cross-user access is denied and the current user can read/write/delete
   only their own row. Use the Supabase security advisors.
4. Enable Supabase Auth Email OTP or email magic links, configure allowed
   redirect destinations, production email sender and email templates. On
   mobile use OTP or a fully configured app deep-link callback; don't assume
   standard web redirects work in iOS WKWebView.
5. Set ONLY public browser variables in the build environment:
   `VITE_BREEZZE_SUPABASE_URL` and
   `VITE_BREEZZE_SUPABASE_PUBLISHABLE_KEY`.
   Never add an admin/service_role key or Google cookie.
6. Build and verify login, upload, restore, delete, sign-out on **two user
   accounts** and **two devices**. Test email throttling, network loss,
   RLS isolation, large library rejection, activity opt-out, and local
   restore confirmation.

## Implementation

- `src/cloud/cloudLibrary.ts`: official pinned Supabase client; only public
  keys; email Auth verified by `auth.getUser()` before cloud writes or reads.
  Upsert/select/delete restricted to matching `auth.users.id`.
- `src/cloud/CloudAccountPanel.tsx`: email sign-in request, optional code
  verification, explicit Upload, Restore, Delete and local Sign Out. No
  background upload and no automatic overwrite of local data.
- `src/domain/localLibrary.ts`: existing local v2 sanitizer; profile count,
  IDs, track IDs and saved metadata limits still apply.
- `sql/breezze_library_snapshots_rls.sql`: single private JSONB document per
  authenticated user with force RLS, separate owner SELECT/INSERT/UPDATE/
  DELETE and record size check.
- `src/domain/cloudLibrary.test.ts`: key validation, safe remote document
  rejection, mocked owner-authenticated upload/download, no anonymous writes.

## Conflict behavior

Upload intentionally replaces an existing remote snapshot; Restore intentionally
replaces all **local profiles** on this device. Both operations require
explicit confirmation. Cloud upload does not happen automatically, even after
sign-in, so an unknown device cannot silently upload local profile data.
A failed remote request does not delete or replace local data.

## Important non-goals

This does not grant YouTube Music/Spotify/Deezer audio rights, create a music
catalog, or implement media offline downloads. It also does not prove native
email deep links, background sync or production security acceptance.
The Supabase deployment and cross-user integration testing remain blocked
while the project is INACTIVE.

## References

- https://supabase.com/docs/reference/javascript/auth-signinwithotp
- https://supabase.com/docs/reference/javascript/auth-verifyotp
- https://supabase.com/docs/reference/javascript/auth-getuser
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/api/securing-your-api
