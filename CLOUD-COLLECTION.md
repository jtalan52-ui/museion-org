# MUSEION shared workspace

The default website routes now open `cloud.html`, a shared workspace backed by the museum-inventory Supabase project. Sign in with a Supabase email/password, not the old local demo username. New self-service accounts are Researchers; Supabase email confirmation may be required. An existing active Administrator may edit roles and statuses in People. Password reset uses Supabase Auth's configured email service and redirect allowlist.

## Shared data and realtime

- Collection objects live in `public.objects`; administrators can create/delete, active editors can update, and researchers have read-only access. Updates/deletes on objects check the last-seen `updated_at` to avoid overwriting concurrent edits.
- Equipment lives in `public.assets`; administrators manage it. The original clay-jar asset is marked `collection_legacy`, excluded from equipment display, and retained alongside its copied object record for review.
- Editors can request new collection objects; an administrator can review and atomically approve/create them. Other requests can be marked reviewed. People management is administrator-only.
- The app listens to Supabase Realtime changes for objects, equipment, profiles and requests and refetches under the user's RLS permissions. A visible indicator reports subscription failure; polling every 30 seconds and refresh on returning to the tab provide a fallback. Other newly published history tables are not currently displayed in this workspace.
- SQL migrations in `supabase/migrations/` have already been applied to the museum-inventory project. Equipment/location/category/history policies now require an active profile to read and an Administrator to write. The client uses only the project's public publishable key, never the service-role key.

## Browser-only demo and import

The previous dashboard is retained under `legacy-demo/` and explicitly labelled as an archived, browser-only demo; it is not connected to the shared system. Existing local storage is not deleted. An administrator may review and import `museion_v2` collection objects from the same browser and origin, without overwriting existing IDs. The list may contain seeded demo items. The tool does **not** migrate browser-only accounts, passwords, requests, reports, equipment, settings or all dashboard features. Those need separate review and migration; the new workspace is not yet a feature-for-feature replacement for reports, audit logs, loans, conservation screens or historical views in the archived demo.

## Testing and deployment

Run `npm ci` and `npm test`. The automated interface/realtime tests use a simulated Supabase client; the SQL role and approval checks can be run within rolled-back transactions. A real two-session end-to-end test requires two actual Supabase user sessions and browser access to the project; no credentials should be placed in the repository. Serve via `python3 -m http.server 8000 --bind 0.0.0.0` for local preview.

`vendor/supabase.js` is the MIT-licensed browser bundle of Supabase JS 2.120.0; the license is included alongside it. The separate, historical `app.js` and `legacy-demo` remain solely for local-demo data access and are not used by the shared workspace.
