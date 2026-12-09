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
| `media` | Photos, voice, video. Only the Cloudflare R2 key and size/dimensions live in the database. |

## Functions the app calls

| Function | Who | What |
| --- | --- | --- |
| `create_family(name)` | signed in | Creates the family, makes you owner, adds you as the first person. |
| `get_or_create_invite(family)` | member | Returns the family's current invite token. |
| `reset_invite(family)` | admin | Turns off old links, returns a new one. |
| `get_invite(token)` | anyone | Family name, inviter, member count, whether valid. Nothing else. |
| `accept_invite(token)` | signed in | Joins the family. Safe to call twice. |

## Planned tables (later steps)

All of these hang off `family_id` with the same "members only" policies.

- `moments` (+ `moment_media`, `moment_persons`): calendar entries with date, text, photos, tagged people.
- `memorials`: tribute text per deceased person, plus `memorial_messages` (relatives' words). Death date and burial place are already on `persons`.
- `questions`, `answers`: Ask Grandpa. A weekly question, answered by text or voice (`media` kind `voice`, Opus).
- `events` (+ `event_rsvps`): event planner.
- `time_capsules`: content with an `opens_at` date; hidden by policy until then.
- `push_subscriptions`: web push endpoints per user/device, for birthday and memorial reminders
  (Supabase cron runs daily and uses the birthday index on `persons`).
