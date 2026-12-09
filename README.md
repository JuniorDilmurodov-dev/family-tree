# Oila daraxti · Family Tree

A private family space where younger relatives can see the whole family tree and
learn about the older generations, and where family memories stay in one place.
Works on phones and installs like an app. Uzbek, Russian and English.

**Live:** <https://family-tree-lac-seven.vercel.app> (Vercel, deploys from `main`; Supabase project in Frankfurt).

**First time? Follow [SETUP.md](SETUP.md).**

## What works now (step 1)

- Sign in with email: a 6-digit code or a link, no password
- Create a family space, invite relatives with one link (Share, Telegram, Copy)
- Relatives open the link, sign in, and join. Only members can see a family
- Language switch UZ / RU / EN (remembered per person)
- Installable PWA (manifest, icons, service worker ready for push)

## Stack

Next.js 16 (App Router) · Tailwind CSS 4 · next-intl · Supabase (Postgres, Auth, RLS) · Vercel.
Photos and voice notes are in a private Supabase Storage bucket; the database stores only their keys.

## Code map

| Path | What |
| --- | --- |
| `supabase/migrations/` | Database tables, privacy rules (RLS) and functions |
| `docs/schema.md` | How the data fits together and what comes next |
| `src/app/` | Pages: `/login`, `/welcome`, `/families/new`, `/f/[familyId]`, `/join/[token]` |
| `src/app/actions.ts` | Server actions (save name, create family, join, language) |
| `src/messages/{uz,ru,en}.json` | All text in three languages |
| `src/lib/supabase/` | Supabase clients for browser, server and proxy |
| `src/proxy.ts` | Keeps the login session fresh on every request |

## Roadmap

1. ✅ Accounts, family space, invite by link
2. Family tree with person cards (React Flow)
3. Moments calendar with quick photo capture
4. Birthdays, memorial pages and notifications
5. Ask Grandpa weekly Q&A with voice answers
6. Family timeline, On this day, events, time capsule
