# Data model

Every family-owned row has a `family_id`. Row-level security allows a signed-in
user to see or change a row only if they are in `family_members` for that family.
Nobody can add themselves to a family directly: joining happens only through
`accept_invite(token)`.

## Tables now

| Table | Purpose |
| --- | --- |
| `profiles` | One per account: display name, language. Created automatically on sign-up. |
| `families` | A family space. |
| `family_members` | Who is in which family, with role `owner` / `admin` / `member`, and which `persons` row is them. |
| `family_invites` | Invite links (`token`), can expire, be limited, or be revoked. |
| `persons` | People in the tree, living or deceased, with or without an account. Dates have a precision (`day`/`month`/`year`) because for older relatives often only the year is known. |
| `relationships` | `parent` (a is parent of b) and `spouse` (a and b married). Enough to draw any tree. Composite foreign keys keep both people in the same family. |
| `media` | Photos, voice, video. Only the storage key and size/dimensions live in the database. |
| `moments` | Calendar entries: a day (`happened_on`), an optional title and description (`note`), who added it. Only the author or an admin can change it. |
| `moment_photos` | Photos of a moment, in order (`media` rows, kind `photo`). |
| `moment_people` | Who was there (persons from the tree). |
| `memories` | Memories relatives write on the page of someone who passed away. The author edits; the author or an admin deletes. |
| `questions` | Ask Grandpa: a question for one person. Either a bank question (`bank_id`, weekly, with `week` = its Monday) or one a relative wrote (`body`, `asked_by`). "Another question" sets `skipped_at`. |
| `answers` | One per question: text and/or a voice note (`voice_media_id`, `media` kind `voice`). The recorder, the person asked or an admin can delete it (its voice `media` row goes with it). |
| `push_subscriptions` | One row per phone/computer that turned reminders on. Belongs to a user, not a family (one phone gets the reminders of all the user's families), so RLS is "own rows only" instead of family membership. |

## Functions the app calls

| Function | Who | What |
| --- | --- | --- |
| `create_family(name)` | signed in | Creates the family, makes you owner, adds you as the first person. |
| `get_or_create_invite(family)` | member | Returns the family's current invite token. |
| `reset_invite(family)` | admin | Turns off old links, returns a new one. |
| `get_invite(token)` | anyone | Family name, inviter, member count, whether valid. Nothing else. |
| `accept_invite(token)` | signed in | Joins the family. Safe to call twice. |
| `claim_person(family, person)` | member | "Which one is me": links your account to a person (null unlinks). A person linked to someone else can't be taken. |
| `drop_moment_photos(moment, media[])` | author/admin | Removes photos from a moment and returns their storage keys so the app deletes the files. |
| `delete_moment(moment)` | author/admin | Deletes a moment and its photos; returns the storage keys. |
| `save_push_subscription(endpoint, p256dh, auth)` | signed in | Saves this device for reminders and sends it a "reminders are on" test message. |
| `push_public_key()` | anyone | The public push (VAPID) key browsers need to subscribe. |
| `request_push_setup()` | signed in | Before the very first reminder run there are no push keys: asks the app to make them. |
| `reminder_job(key)`, `save_vapid_keys(key, …)`, `drop_push_subscriptions(key, …)` | the reminder job | Work only with the one-time key the database just sent to `/api/reminders`. |
| `ensure_weekly_questions(family)` | member | Gives this week's question to every older relative who has none open (the hourly job does it too). |
| `skip_question(question)` | member | Puts an unanswered weekly question aside and returns the next bank question. |
| `question_job(key)` | the reminder job | Ask Grandpa pushes due now (same one-time key as `reminder_job`). |
| `drop_unused_photo(media)` | member | Deletes a photo's `media` row once no person uses it; returns the storage key so the app deletes the files. |

## Rules the database enforces

- A person has at most two parents, and nobody can become their own ancestor (trigger `relationships_check`).
- A married couple is stored once (no reverse duplicate).

## Photos

For now photos are in **Supabase Storage**, private bucket `family-media` (max 1 MB per file; WebP or JPEG photos, and WebM/Ogg/MP4 voice notes).
Paths are `<family_id>/<uuid>.webp` plus a `<uuid>_t.webp` thumbnail (200 px square) for the tree.
Only members of that family can read, upload or delete there. The browser shrinks every photo first
(longest side 1000 px, about 100-300 KB), so the free 1 GB lasts for thousands of photos.
Pages show photos through short-lived signed links. Video can move to Cloudflare R2 later.

## Ask Grandpa (voice answers)

- Older relatives = alive and 50 or older, or already a grandparent in the tree (`private.is_elder`).
  Each gets the next unused question of the 52-question bank (`private.bank_size()`; the words are
  `askBank` in the messages files) when they have no open weekly question. Unanswered questions are not
  piled up: a new one comes only after the last one is answered or skipped.
- Voice notes are recorded in the browser as Opus at 12 kbit/s mono (about 90 KB a minute; Safari on older
  iPhones records AAC in MP4), at most 5 minutes or 950 KB, and uploaded to `<family_id>/voice/<uuid>.webm`.
- Pushes (sent by the hourly reminder job, and right after a new answer or question): Monday (or the
  first hour after 10:00 Tashkent) the open weekly question, to the person themselves and, as one message
  per family, to everyone else; "X asked you" to the person asked; "X answered" to the rest of the family.
  `private.question_pushes` keeps each one to once.

## Reminders (birthdays and remembrance days)

- Every hour, on the hour, `pg_cron` runs `private.start_reminder_job()`. It stores a random one-time key
  (valid 10 minutes) and posts it with `pg_net` to `<app_url>/api/reminders`.
- The app calls `reminder_job(key)`, which returns what is due and who gets it (with each person's language),
  then sends the pushes with the `web-push` library and removes devices that are gone (404/410).
- Due means: from 08:00 to 21:59 Tashkent time, a living person's birthday or the day a person passed away,
  when that date is known to the day. 29 February counts as 28 February in other years. `private.reminder_log`
  makes sure each reminder goes out once per day. The person whose birthday it is gets "Happy birthday" instead.
- The push (VAPID) keys are made by the app on the first run and kept in `private.push_config`, with the app's
  address. Schema `private` is not exposed through the API. Nothing has to be set in Vercel.
- To point a database at another address: `update private.push_config set app_url = 'https://…';`

## Planned tables (later steps)

All of these hang off `family_id` with the same "members only" policies.

- `events` (+ `event_rsvps`): event planner.
- `time_capsules`: content with an `opens_at` date; hidden by policy until then.
