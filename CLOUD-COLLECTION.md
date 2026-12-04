# MUSEION shared workspace

The site uses the original separate login and signup pages, backed by Supabase. Sign in with a username and password; existing users may also sign in with their Supabase email. Signup collects a username and an email address for confirmation and recovery. The old demo passwords are not Supabase accounts. Self-service signup offers User/Researcher, Curator, and Collection Manager. New accounts start as Researchers; requests for Curator or Collection Manager are reviewed in the administrator Approval queue. The applicant can use Researcher access while waiting, once able to sign in. Approval requires a confirmed email. Supabase email confirmation may be required. An existing active Administrator may edit roles and statuses in People. Password reset uses Supabase Auth's configured email service and redirect allowlist.

## Shared data and realtime

- Collection objects live in `public.objects`; administrators can create/delete, active editors can update, and researchers have read-only access. Updates/deletes on objects check the last-seen `updated_at` to avoid overwriting concurrent edits.
- Equipment lives in `public.assets`; administrators manage it. The original clay-jar asset is marked `collection_legacy`, excluded from equipment display, and retained alongside its copied object record for review.
- Editors can request new collection objects; an administrator can review and atomically approve/create them. Other requests can be marked reviewed. People management is administrator-only.
- The restored dashboards listen to Supabase Realtime changes for objects, equipment, profiles, requests, reports, settings, locations and collection history (plus audit entries for admins). A visible indicator reports subscription or refresh failure; polling every 30 seconds and refresh on returning to the tab provide a fallback.
- SQL migrations in `supabase/migrations/` have already been applied to the museum-inventory project. Equipment/location/category/history policies now require an active profile to read and an Administrator to write. The client uses only the project's public publishable key, never the service-role key.

## Public collection homepage

The public homepage (`index.html`) shows only objects that an assigned holder has opted in. All existing and new objects are private by default. In the admin object inventory, use **Assign holder**, open the holder dropdown, and search inside it by name, username, email or role to choose an active linked account. Searching does not change the current selection; explicitly choose a user or **No holder assigned** before saving. Then that holder (even a read-only researcher, if assigned) uses **Public sharing** in their object inventory to review a public name and optional public description, choose visibility, and select only **In museum for viewing**, **In storage**, or **Not specified**. Do not include sensitive details in the public text. The holder can hide the item again; assigning a different holder hides it until that holder opts in. If an item's location or status changes, the public location resets to **Not specified** until its holder reviews it. Disabling or relinking the holder's account hides their items and requires fresh consent after reactivation.

The anonymous database endpoint returns only the reviewed public name, description, general location, a random public identifier, and whether an explicitly shared photo is available—not private locations, storage paths, internal descriptions, object IDs, or equipment. The public homepage polls every 15 seconds and on tab return; already downloaded information cannot be recalled. No items have been published automatically. Admin and holder actions are recorded in the audit log. Every signed-in dashboard, including the administrator dashboard, offers a Public homepage view.

## Optional item photos

An administrator assigns an item holder; the holder uses **Photo** in the object inventory to upload an optional JPEG, PNG or WebP image (up to 5 MB). The browser resizes and re-encodes uploads as JPEG to remove embedded metadata. Photos are private unless the holder deliberately enables photo sharing, and a photo appears publicly only while the item itself is public. Changing the holder or deactivating/relinking the holder revokes photo-sharing permission. The new holder must consent again. The private storage bucket is not generally readable; the holder and administrators can view the current attachment. Public image requests go through the `public-object-photo` Edge Function, which verifies current publication and photo consent and returns no storage path. Images already downloaded or saved by visitors cannot be recalled. Short-lived private preview links may remain usable until they expire. Replaced or failed uploads may leave private unused files in storage; a server-side retention/cleanup process is not yet configured.

## Bidding notices and presence

Administrators can add, edit, or cancel bidding notices from **Bidding notices**. Active signed-in members can view them; anonymous visitors cannot read the notices, and they do not appear on the public homepage. Notices do not accept bids or process transactions.

The administrator's **Recently online** count is an estimate of distinct active accounts with a dashboard heartbeat in the last two minutes, not a complete or exact count of authenticated sessions. Logging out from a tab removes that tab's heartbeat; other open tabs may still count the account. A closed, crashed or suspended tab can remain counted until its heartbeat expires; background throttling and connection failures can also cause undercounting. An unavailable count displays a dash.

## Dashboard limitations

- The screens retain the older navigation and context, but do not recreate demo-only data. Loan and conservation requests are shared requests; approval changes their status only and does not create a movement, loan or treatment. Editors can record movements and condition assessments separately; each operation updates the object and adds history atomically. The archived simplified cloud workspace can still edit object location or condition without creating history, so use the restored dashboard for history tracking.
- Report entries are shared metadata; CSV downloads reflect current objects, not a saved historical snapshot. Loan and conservation exports are filtered by object status. Unsupported older report types cannot be downloaded.
- The audit screen reads existing records and new database-generated events for changes to objects, equipment, profiles, requests, reports, settings, role requests, bidding notices, public sharing and collection history. These events do not record authentication attempts or capture a full before/after history. Existing records are preserved. Backup status and two-factor enforcement are not managed here.
- Role permissions are enforced by RLS. The profile's collection-access value is informational and does **not** restrict object visibility by collection. Do not use it to grant or limit sensitive data access.
- Inviting a user creates an invited profile but does not send email; the person must sign up using the invited email. The app does not clear existing records or browser storage.

## Browser-only demo and import

The original dashboard layouts have been restored in `admin.html` and `inventory.html`, backed by the shared Supabase data in `dashboard.mjs`. The archived browser-only reference remains under `legacy-demo/` and is not connected to the shared system. Existing local storage is not deleted. An administrator may review and import `museion_v2` collection objects from the same browser and origin, without overwriting existing IDs. The list may contain seeded demo items. The tool does **not** migrate browser-only accounts, passwords, requests, reports, equipment or settings; those need separate review and migration. From the admin object inventory, choose “Import browser records” to open the reviewed import flow. The browser source is retained.

## Testing and deployment

Run `npm ci` and `npm test`. The automated interface/realtime tests use a simulated Supabase client; the SQL role and approval checks can be run within rolled-back transactions. The photo Edge Function tests simulate its server-side lookup and storage responses. A real two-session end-to-end test, including browser photo upload and sharing, requires two actual Supabase user sessions and browser access to the project; no credentials should be placed in the repository. Serve via `python3 -m http.server 8000 --bind 0.0.0.0` for local preview.

The `username-login` Edge Function resolves usernames server-side and delegates password checking to Supabase Auth; it does not expose email addresses or service-role keys to browsers. A per-username throttle helps limit guessing. The environment must provide the standard Supabase Edge Function URL, anon key and service-role key secrets.

`vendor/supabase.js` is the MIT-licensed browser bundle of Supabase JS 2.120.0; the license is included alongside it. The separate, historical `app.js` and `legacy-demo` remain solely for local-demo data access and are not used by the shared workspace.
