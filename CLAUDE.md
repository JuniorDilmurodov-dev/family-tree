@AGENTS.md

# Oila Daraxti (Family Tree): notes for Claude Code

A private family space: family tree with person cards, a moments calendar,
birthday and remembrance reminders, memorial pages, Ask Grandpa (weekly
questions answered by voice), family timeline and "On this day", gatherings,
and time capsules. Users are relatives of every age, mostly on phones, mostly
in Uzbekistan. Live at <https://family-tree-lac-seven.vercel.app>.

Read `SETUP.md` (hosting setup) and `docs/schema.md` (data model) before
changing anything that touches the database.

**This repository is public.** Never commit keys, tokens, passwords, emails or
any real family data. Site owners (who can see `/stats` for the whole site) are
kept only in the database table `private.site_owners`, never in the repo.

## Working with Junior

- **Ask Junior before every merge.** There is no standing merge approval. Open a
  PR, describe what changed and how it was tested, then wait for a yes.
- If a PR has a migration, Junior applies it to the hosted database **before**
  the merge (see "Migrations" below). Merge only after it is live.
- Junior prefers that Claude does the setup work itself and keeps dashboard
  steps for him short and exact (which page, which button, what to paste).
- Explain results in plain words. Screenshots at phone size help.

## Stack

| Part | What | Notes |
| --- | --- | --- |
| Framework | Next.js 16.5 (App Router), React 19.3 | Middleware is `src/proxy.ts` in this version. Read `node_modules/next/dist/docs/` before using an API you are unsure of (see AGENTS.md). |
| Styling | Tailwind CSS 4.3 via `@tailwindcss/turbopack` | Custom classes are `@utility` blocks in `src/app/globals.css`. |
| i18n | next-intl 4 | Locale is in the `NEXT_LOCALE` cookie, not in the URL. Default `uz`. |
| Auth + DB | Supabase (`@supabase/ssr`, `@supabase/supabase-js`) | Postgres + RLS, pg_cron, pg_net. Project in Frankfurt. |
| Files | Supabase Storage, private bucket `family-media` | Photos and voice. Cloudflare R2 is only planned for video later. |
| Tree drawing | `@xyflow/react` 13 | Own layout in `src/lib/tree/layout.ts`; lines via a ViewportPortal SVG. |
| Push | `web-push` 4 | ESM without types: shim in `src/types/web-push.d.ts`. |
| Hosting | Vercel, functions pinned to `fra1` (`vercel.json`) | Auto-deploys `main`. |

`cacheComponents` is off on purpose: almost every page depends on who is signed in.

## Folder layout

```
src/
  app/
    page.tsx, login/, welcome/, families/new/, join/[token]/   sign-in, name step, create/join a family
    auth/confirm/route.ts      email link and Google OAuth (PKCE) callback
    api/reminders/route.ts     push sender, called by pg_cron through pg_net
    f/[familyId]/              everything inside one family
      page.tsx                 family home (invite card, push card, install card)
      tree/ people/ p/[personId]/ me/      tree, people list, person card, "which one is me"
      moments/                 calendar, day view, quick capture, edit
      memorial/                memorial pages
      ask/                     Ask Grandpa
      history/ events/ capsules/           timeline, gatherings, time capsules
      stats/                   visitor statistics (admins)
      */actions.ts             server actions for each area
      */loading.tsx            every route has a loading screen
  components/                  shared UI (headers, pickers, voice player, push/install cards, ...)
  lib/
    auth.ts                    getCurrentUser / requireUser / safeNext
    supabase/{server,client,proxy}.ts
    tree/                      tree data, graph and layout
    *-data.ts, moments.ts, events.ts, ...   per-feature queries and helpers
    photo.ts, exif-date.ts     browser photo compression
    use-voice-recorder.ts      shared voice recorder (Ask Grandpa + capsules)
  i18n/                        locale config and next-intl request config
  messages/{uz,ru,en}.json     ALL user-facing text
  proxy.ts                     session refresh (Next 16 "middleware")
supabase/
  migrations/                  SQL, one file per change, timestamp-named
  templates/login-code.html    auth email template (pasted into the Supabase dashboard)
  config.jsonc                 local Supabase CLI config
public/sw.js, public/offline.html   service worker and offline page
scripts/make-app-images.mjs   icons + iOS splash screens
docs/schema.md                data model, functions, storage paths, push jobs
```

## Auth, families and security

- Login is a 6-digit email code (works inside the installed app), with a link
  fallback through `/auth/confirm`. "Sign in with Google" also returns through
  `/auth/confirm`; the button is hidden in in-app webviews.
- `getCurrentUser()` uses `supabase.auth.getClaims()` (token checked locally
  with Supabase's public key, no extra network trip). Pages call
  `requireUser(here)`, which sends people to `/login` or `/welcome` and back.
- Every family table has `family_id`, and RLS uses `public.is_family_member(fid)`
  for reads and `public.is_family_admin(fid)` where only admins may act.
  Functions in schema `private` cannot be used inside RLS policies; put a helper
  in `public` (e.g. `public.tashkent_today()`).
- Joining a family happens only through `accept_invite(token)`. One reusable
  invite link per family; admins can reset it.
- Storage paths start with the family id (`<family_id>/...`); the storage
  policies read that first folder. Capsule files (`<fid>/capsule/<id>/`) have
  their own read policy that waits for the open date.
- Only use the **publishable** key in the app. Server-side jobs authenticate with
  one-time tokens from the database, not with a service key.

## Database migrations

- Add a **new** file in `supabase/migrations/` (`YYYYMMDDHHMMSS_name.sql`).
  Never edit a migration that is already applied.
- Write migrations to be idempotent (`create ... if not exists`,
  `create or replace`, `drop policy if exists` before `create policy`), because
  they are pasted by hand.
- Every new table: `family_id`, RLS enabled, policies with the helpers above.
- **How migrations reach the live database:** Junior opens Supabase
  **SQL Editor > New query**, pastes the new migration file and clicks **Run**.
  Give him the exact file to paste. Then check the result with a read-only
  query. Do this before merging the PR that needs it.
- Update `docs/schema.md` when tables or functions change.

## Reminders and background jobs

pg_cron runs hourly, calls `private.start_reminder_job()`, which POSTs a
one-time token to `<app_url>/api/reminders`. The route calls `reminder_job`,
`question_job` and `family_job` and sends web pushes. VAPID keys are created by
the route on its first run and stored in the database, so no Vercel env vars are
needed. Pushes go out 08:00 to 21:59 Tashkent time. If the site address changes,
update `private.push_config.app_url`. Details in `docs/schema.md`.

## Conventions

- **Languages:** every user-facing string goes in `src/messages/uz.json`,
  `ru.json` and `en.json`, with the same keys in all three. Uzbek uses Latin
  script and is the default. Ask Grandpa's weekly questions are `askBank` "1".."52"
  (if you add more, raise `private.bank_size()` too).
- **Phone first, 390px wide.** Check every screen at 390x844. Big tap targets
  (`btn-*`, `field`, `card` utilities in `globals.css`), plain words, readable for
  grandparents. The header holds only the logo and the language switch.
- **Speed:** each page does its data fetching in **one parallel batch**
  (`Promise.all`), and each route has a `loading.tsx`. Users are in Tashkent and
  the servers are in Frankfurt, so extra round trips are felt.
- **Photos:** compress in the browser before upload (`src/lib/photo.ts`); store
  only storage keys in the database; save a `_t` thumbnail.
- **Voice:** Opus, 12 kbit/s mono, max 5 minutes, under 1 MB.
- **Dates:** headless/old browsers may lack Uzbek `Intl` data. Format dates on the
  server, or as `dd.mm.yyyy` in client components. "Today" means Tashkent time.
- **Offline is read-only on purpose.** `public/sw.js` caches family pages and
  photos; bump its `VERSION` when `offline.html` changes. Do not turn on
  `experimental.useOffline`.
- Icons and splash screens: `NODE_PATH="$(npm root -g)" node scripts/make-app-images.mjs`.

## Running locally

```bash
npm install
cp .env.example .env.local   # Supabase URL + publishable key
npm run dev                  # http://localhost:3000
npm run lint
npx next build               # type check + build before opening a PR
```

Pointing `.env.local` at the live Supabase project works for UI work, but you
then act on real family data. For anything that writes data, prefer a local
Supabase (needs Docker):

```bash
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,realtime,postgres-meta
```

Keep `storage-api` running (photos and voice need it). It applies every file in
`supabase/migrations/`. Login emails appear at <http://127.0.0.1:54324> (Mailpit).
For scripted tests, sign in by creating a link with the admin API
(`generateLink`) and opening `/auth/confirm?token_hash=<hashed_token>&type=magiclink`.
Image pulls sometimes fail the first time; retry.

There is no unit test suite. Check changes in a browser at 390x844 (Playwright
works well), in at least Uzbek, and with an empty family as well as a full one.

## Deploy

- Vercel builds and deploys every push to `main` automatically.
- Env vars on Vercel: `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Junior manages the Vercel dashboard.
- Supabase settings that only exist in the dashboard (email templates, URL
  configuration, SMTP, Google provider) are changed by Junior; `SETUP.md` has the
  steps.
- Order for a PR with a migration: Junior pastes the SQL, Claude verifies it,
  Junior says yes, then merge.
