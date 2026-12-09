@AGENTS.md

# Project notes

- Read SETUP.md and docs/schema.md first.
- All user-facing text goes in `src/messages/{uz,ru,en}.json` (keep the three files in sync). Uzbek is Latin script and the default.
- Every new table needs `family_id` and RLS policies using `public.is_family_member()` / `public.is_family_admin()`. Add a new migration file; never edit an applied one.
- Media goes to Cloudflare R2; the database stores only keys. Compress photos in the browser before upload.
- UI is mobile-first and for all ages: big tap targets (`btn-*`, `field`, `card` utilities in `globals.css`), plain words.
- `cacheComponents` is off on purpose: pages depend on the signed-in user.
