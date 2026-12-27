# LUXEhome Business OS

ChatGPT → `https://luxehome.lk/api/mcp` → Edge Function `bathspace-os` → private schema `business_os` → approved items only → `lx_project*` tables → live website.

## Connect ChatGPT (once)

Use a computer browser, not the ChatGPT phone app, because the sign-in link must open in the same browser.

1. Open `https://chatgpt.com/plugins`, press **+**, then **Add custom MCP server**.
2. Name: `LUXEhome`. Address: `https://luxehome.lk/api/mcp`. Authentication: OAuth. Accept the risk notice.
3. Press Connect. Enter the owner email, open the emailed link in the same browser, then press **Allow ChatGPT**.
4. Open the LUXEhome Project, turn on LUXEhome for the chat, and say "Show my dashboard".

OpenAI documents custom servers for ChatGPT Business and Enterprise/Edu, added by a workspace owner or admin. It does not clearly confirm Plus or Pro. If **Add custom MCP server** is missing, the plan does not offer it. ChatGPT may ask for confirmation before it saves something.
Reference: https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt

## Photographs

- Attach photos in the chat and say which project, bathroom and stage they belong to. ChatGPT passes each file to `upload_photos`.
- Files are fetched only from ChatGPT's own domains, or from a signed, read-only link in an OpenAI regional storage account. A new region is accepted only if OpenAI's DNS lists it. Refusals are logged in `business_os.audit_log` with the host name.
- If ChatGPT cannot pass the file, ask for "an upload link". It opens a private page for 60 minutes where photos can be added from the phone.
- JPEG, PNG and WebP get web copies automatically. HEIC and AVIF originals are kept, but need a JPEG copy before publishing.
- Originals stay private. Published copies are WebP at three sizes with camera and location data removed.

## Videos

- Videos stay on YouTube. In ChatGPT say, for example: "Add this YouTube Short to Avissawella as the finished video for the ground-floor bathroom: [link]". `save_video` checks that the video exists and may play on other websites. It must be Public or Unlisted with "Allow embedding" on.
- Types: `finished`, `design` (always labelled as a concept), `progress`, `review`. Publishing needs the founder's yes: `publish_to_website` with item `video`. Removal uses `unpublish_from_website` and leaves the video on YouTube.
- Every project page has the same five tabs in the same order: **Overview, Progress, Photos, Videos, Details**. A tab without records says so plainly. Photos have small buttons for bathroom and stage; Videos for type; Details for size, tests, materials and warranty.
- **Progress is the daily diary.** Each published daily update appears there with its photos, newest first while the project is ongoing. The Overview shows the latest one. Name the bathroom in the update to give visitors a button for that bathroom.
- The YouTube title is visible in the player, so a title that names the client is refused.
- A project photo can be the cover (`cover_photo_id`). Visitors load YouTube's player only when they press play; without a cover photo the cover image itself comes from YouTube.

## Publishing

Nothing becomes public by itself. ChatGPT shows the exact text or photo, the founder says yes, `publish_to_website` runs, then `verify_publication` reads the live page. No deploy is needed. Every page, project pages included, follows within 60 seconds (`verify_publication` always reads the live record). A removed photo can remain in caches for up to five minutes.

## Links for social media

Put `https://luxehome.lk/start` in the YouTube, Facebook, Instagram and TikTok profiles. It offers WhatsApp, finished bathrooms, prices and a site visit on one phone screen, and its project pictures come from the live records. To see in reports which channel sent a visitor, add for example `?utm_source=youtube&utm_medium=social`. For one project's video or post, link to that project page: add `#videos` or `#photos` to open that tab. The YouTube channel address is `YOUTUBE_URL` in `src/lib/luxe-config.ts`; other profiles go in `SAME_AS` in `src/lib/seo.ts`.

A project without a finished photo uses its newest published site photo as its cover. After adding files to `public/archive/media`, run `python3 scripts/make-photo-sizes.py`.

## Rules enforced in the database

- Starting a test is `in_progress`. `passed` needs a completion date, a result and a responsible person. A retest after a failure is a new record.
- Client-receipt and site-visit allocations are plans. `record_allocation_transfer` records an actual transfer.
- Transactions are corrected with a reason, never deleted. Repeating the same request returns the first result.
- Text containing a private name listed on a project is refused for publication.

## Backup and recovery

The Supabase free plan has no automatic backups. `backup_20261226` and `backup_20261227` in the same database are snapshots from before each upgrade; they do not protect against losing the project itself. Keep a copy elsewhere:

    supabase db dump --linked -f schema.sql
    supabase db dump --linked --data-only -s public,business_os,private -f data.sql

These files contain customer and finance data. Store them privately, never in this public repository.

## Rollback

- Website: in Cloudflare, Workers → luxehome → Deployments → choose the previous version → Rollback. Or revert the commit on `main`.
- Stop ChatGPT access at once: `update business_os.oauth_grants set revoked_at=now() where revoked_at is null;`
- Database: the migrations only add columns, tables and functions, so the earlier website runs on the current database. Restore individual rows from `backup_20261226`.

## Errors

Failed tool calls return a short reference. Look it up in `business_os.audit_log` (action `error`), or in Supabase → Edge Functions → bathspace-os → Logs.

## Migrations

V2.0: `20261227030000` ledger, roles and settings; `040000` operations; `050000` reports and access; `060000` documents, imports and printing; `070000` admin app reads; `080000` editor site updates and a calendar filtered by role. Earlier: `20261226010000`, `20261226011000` (applied to production in five parts: `business_os_operations_1` to `_5`) , `20261226012000` and `20261226013000`. Checks: every file in `supabase/tests/`, on a scratch database only; each one rolls back.

## Admin app and enquiry alerts

- `/admin` installs as a phone app (`public/admin.webmanifest`, `public/admin-sw.js`, scope `/admin` only). It stores no pages or customer records on the phone; offline it shows a short note.
- `lx_site_inspections` stays the one record of enquiries. The admin home (`EnquiryPanel.astro`) lists the newest ones with Call and WhatsApp.
- A new row queues `business_os.enquiry_alerts` and calls the `enquiry-alert` Edge Function through `pg_net`. If alerts fail, the enquiry is still saved.
- The push has no content, so no customer detail reaches Google, Apple or a lock screen. The app shows a fixed sentence.
- Only accounts that pass `lx_admin_access()` can register a device. The signing key is generated by the function and kept in `business_os.push_keys`.
- An iPhone home-screen app does not share Safari's sign-in, so the sign-in page also accepts the link pasted from the email.

## Admin app

`/admin` shows 15 departments in five groups. Each account sees only what its role allows. See `docs/architecture.md` for the database and `docs/business-rules.md` for the rules.

- One door: every read and write goes through `public.lx_business(op, args)`, which checks the signed-in account's role in the database each time. Writes reuse the ChatGPT tools, so both follow the same rules. Entries made here have `source = 'admin_app'`.
- `src/pages/admin/desk/[module].astro` draws every list department from `src/lib/admin-modules.ts`. Calendar, marketing and settings are in `src/lib/admin-custom.ts`.
- `finance.astro`, `sites.astro` and `quote.astro` are their own pages. `src/lib/admin-pdf.ts` makes quotations, receipts and warranty certificates; it receives only customer-safe fields.
- `AdminTools.astro` is on every page: search, the Add menu, the home-screen shortcuts (`/admin?do=…`) and unsent drafts.
- Offline: records are never stored on the phone. A form that cannot be sent can be kept as a draft in that browser. It is marked "Not saved in the business records yet" until the database accepts it.
- Private photos and documents open through `/api/files`: the function asks the database as that person, then returns a link that lasts ten minutes.
