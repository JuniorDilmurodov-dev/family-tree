# Oila Daraxti · Family Tree

**Oilamiz va xotiralarimiz bir joyda.** Our family and our memories in one place.

A private family space where younger relatives can see the whole family tree,
learn who their grandparents and great-grandparents were, and keep family
memories together. Works on any phone, installs like an app, and speaks
Uzbek, Russian and English.

**Try it:** <https://family-tree-lac-seven.vercel.app>

## Promo video

<p align="center">
  <a href="docs/readme/promo-uz.mp4">
    <img src="docs/readme/promo-preview.gif" width="270" alt="Oila Daraxti promo video (40 seconds, Uzbek)">
  </a>
  <br>
  <sub>40 seconds, in Uzbek. The preview is silent: open <a href="docs/readme/promo-uz.mp4">promo-uz.mp4</a> for the version with music.</sub>
</p>

## What it does

- **Family tree.** Add parents, children and spouses; every person has a card
  with photo, birth date, where they lived and worked, and their story.
- **Moments calendar.** One "Add a moment" button: a title, a few words and
  photos (optional). See the family's days on a calendar.
- **Birthdays for everyone.** Push reminders on the day, so nobody forgets a
  cousin's birthday.
- **Memorial pages.** A quiet page for those who passed away, where the family
  writes memories and is reminded on remembrance days.
- **Ask Grandpa.** A new question every week for the elders ("Where were you
  born?"). They answer by pressing one button and speaking; the voice is kept
  for the grandchildren.
- **Family history.** A timeline of the family's big moments and an
  "On this day" view.
- **Gatherings.** Plan a family event, see who is coming.
- **Time capsules.** Write a letter, photo or voice message that opens on a
  chosen date in the future.
- **Invite by link.** Share one link in Telegram. Only family members can see
  the family.
- **Statistics.** Family admins see who visits and which parts they open.
- **For all ages.** Big buttons, plain words, email sign-in with a 6-digit
  code, no passwords.

## Screenshots

<p align="center">
  <img src="docs/readme/landing.png" width="200" alt="Start page">
  <img src="docs/readme/tree.png" width="200" alt="Family tree">
  <img src="docs/readme/moments.png" width="200" alt="A day in the moments calendar">
  <img src="docs/readme/memorial.png" width="200" alt="Memorial page">
</p>
<p align="center">
  <img src="docs/readme/ask-grandpa.png" width="200" alt="Ask Grandpa voice answer">
  <img src="docs/readme/capsules.png" width="200" alt="Time capsules">
  <img src="docs/readme/gathering.png" width="200" alt="Family gathering">
</p>

## Stack

| Part | What we use |
| --- | --- |
| App | Next.js 16 (App Router), React 19, installable PWA |
| Styling | Tailwind CSS 4, mobile-first |
| Languages | next-intl: Uzbek (Latin, default), Russian, English |
| Tree view | React Flow (`@xyflow/react`) |
| Database and sign-in | Supabase: Postgres, Auth, row-level security, pg_cron |
| Photos and voice | Private Supabase Storage bucket. Photos are compressed in the browser, voice is recorded as small Opus files |
| Notifications | Web Push (`web-push`), sent hourly by a pg_cron job |
| Hosting | Vercel (Frankfurt region), deploys from `main` |

Everything runs on free plans.

## Run it yourself

Follow [SETUP.md](SETUP.md): a free Supabase project, the SQL files in
[`supabase/migrations/`](supabase/migrations/), and a Vercel project with two
environment variables. Locally:

```bash
npm install
npm run dev   # http://localhost:3000
```

## Code map

| Path | What |
| --- | --- |
| `supabase/migrations/` | Tables, privacy rules (RLS), functions and the reminder job |
| `docs/schema.md` | How the data fits together |
| `src/app/` | Pages. Everything for one family lives under `/f/[familyId]` (tree, people, moments, memorial, ask, history, events, capsules) |
| `src/app/api/reminders/` | Sends birthday and memorial push reminders |
| `src/lib/` | Data helpers for each feature, photo compression, voice recorder |
| `src/messages/{uz,ru,en}.json` | All text in three languages |
| `public/sw.js` | Service worker for install and push |

## Roadmap

1. ✅ Accounts, family space, invite by link
2. ✅ Family tree with person cards
3. ✅ Moments calendar with quick photo capture
4. ✅ Birthdays, memorial pages and notifications
5. ✅ Ask Grandpa weekly questions with voice answers
6. ✅ Family timeline, On this day, gatherings, time capsules
7. Next: Telegram notifications, video moments
