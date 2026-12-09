-- Family Tree: step 5 ("Ask Grandpa")
--
-- Every week each older relative (50 or older, or already a grandparent) gets
-- one simple question about their life from a question bank. They answer by
-- voice or by typing, themselves or with a grandchild holding the phone.
-- Answers become their life story on their page. Anyone in the family can
-- also ask their own question.
--
-- 1. questions, answers. Bank questions are stored by number only; the words
--    live in the app's uz/ru/en messages, so everyone reads them in their language.
-- 2. Voice notes go to the existing private `family-media` bucket as small
--    Opus/WebM files (about 100 KB a minute, at most 5 minutes).
-- 3. Push: Monday from 10:00 Tashkent the week's question; "X answered" and
--    "Y asked you a question" soon after they happen. The hourly reminder job
--    from step 4 also calls question_job().
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

-- How many questions the bank has (their words are in the app's messages,
-- "askQuestions.1" ... "askQuestions.52"). Raise it when adding questions.
create or replace function private.bank_size()
returns smallint
language sql
immutable
set search_path = ''
as $$ select 52::smallint; $$;

create table if not exists public.questions (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families (id) on delete cascade,
  person_id  uuid not null,
  -- Either a question from the bank (weekly) or one a relative wrote.
  bank_id    smallint check (bank_id >= 1),
  body       text check (char_length(body) between 1 and 300),
  -- Monday of the week a weekly question belongs to.
  week       date,
  asked_by   uuid references auth.users (id) on delete set null default auth.uid(),
  skipped_at timestamptz,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, person_id) references public.persons (family_id, id) on delete cascade,
  check ((bank_id is null) <> (body is null))
);

create index if not exists questions_person_idx on public.questions (person_id, created_at desc);
create index if not exists questions_family_idx on public.questions (family_id, created_at desc);
-- At most one open weekly question per person and week.
create unique index if not exists questions_weekly_uq on public.questions (person_id, week)
  where week is not null and skipped_at is null;

create table if not exists public.answers (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null references public.families (id) on delete cascade,
  question_id    uuid not null unique,
  body           text check (char_length(body) between 1 and 5000),
  voice_media_id uuid,
  duration_ms    int check (duration_ms between 0 and 330000),
  recorded_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  foreign key (family_id, question_id) references public.questions (family_id, id) on delete cascade,
  foreign key (family_id, voice_media_id) references public.media (family_id, id) on delete cascade,
  check (body is not null or voice_media_id is not null)
);

create index if not exists answers_family_idx on public.answers (family_id, created_at desc);

alter table public.questions enable row level security;
alter table public.answers enable row level security;
revoke all on public.questions, public.answers from anon;

drop policy if exists "questions: members read" on public.questions;
create policy "questions: members read" on public.questions
  for select to authenticated using (public.is_family_member(family_id));
-- Members add their own written questions; weekly ones come from the database.
drop policy if exists "questions: members ask" on public.questions;
create policy "questions: members ask" on public.questions
  for insert to authenticated
  with check (public.is_family_member(family_id) and asked_by = (select auth.uid())
              and bank_id is null and week is null and skipped_at is null);
drop policy if exists "questions: asker or admin deletes" on public.questions;
create policy "questions: asker or admin deletes" on public.questions
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (asked_by = (select auth.uid()) and public.is_family_member(family_id)));

drop policy if exists "answers: members read" on public.answers;
create policy "answers: members read" on public.answers
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "answers: members answer" on public.answers;
create policy "answers: members answer" on public.answers
  for insert to authenticated
  with check (public.is_family_member(family_id) and recorded_by = (select auth.uid()));
-- The one who recorded it, the person who was asked, or an admin.
drop policy if exists "answers: recorder, person or admin deletes" on public.answers;
create policy "answers: recorder, person or admin deletes" on public.answers
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (public.is_family_member(family_id)
             and (recorded_by = (select auth.uid())
                  or exists (select 1 from public.questions q
                             join public.family_members m
                               on m.family_id = q.family_id and m.person_id = q.person_id
                             where q.id = question_id and m.user_id = (select auth.uid())))));

-- ---------------------------------------------------------------------------
-- 2. Voice notes in the family-media bucket (photos stay as they were)
-- ---------------------------------------------------------------------------

update storage.buckets
set file_size_limit = 1048576,
    allowed_mime_types = array['image/webp', 'image/jpeg', 'audio/webm', 'audio/ogg', 'audio/mp4']
where id = 'family-media';

-- When an answer goes, its voice note's media row goes too (the app removes
-- the file itself).
create or replace function private.drop_answer_voice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.voice_media_id is not null then
    delete from public.media where id = old.voice_media_id;
  end if;
  return old;
end;
$$;

drop trigger if exists answers_drop_voice on public.answers;
create trigger answers_drop_voice after delete on public.answers
  for each row execute function private.drop_answer_voice();

-- ---------------------------------------------------------------------------
-- 3. Who gets weekly questions, and making them
-- ---------------------------------------------------------------------------

-- Living, and 50 or older, or already has a grandchild in the tree.
create or replace function private.is_elder(p public.persons)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not p.is_deceased and (
    (p.birth_date is not null and p.birth_date <= (private.today() - interval '50 years')::date)
    or exists (select 1 from public.relationships a
               join public.relationships b on b.kind = 'parent' and b.person_a = a.person_b
               where a.kind = 'parent' and a.person_a = p.id)
  );
$$;

-- The first bank question this person has not had yet (null when all done).
create or replace function private.next_bank_question(pid uuid)
returns smallint
language sql
stable
set search_path = ''
as $$
  select min(g)::smallint from generate_series(1, private.bank_size()) g
  where not exists (select 1 from public.questions q where q.person_id = pid and q.bank_id = g);
$$;

-- Give every older relative (in one family, or in all of them) this week's
-- question, unless they still have an open one. Picks the first bank
-- question they have not had yet.
create or replace function private.make_weekly_questions(fid uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.questions (family_id, person_id, bank_id, week, asked_by)
  select p.family_id, p.id,
         private.next_bank_question(p.id),
         date_trunc('week', private.today())::date,
         null
  from public.persons p
  where (fid is null or p.family_id = fid)
    and private.is_elder(p)
    -- No weekly question this week yet, and nothing older left unanswered.
    and not exists (
      select 1 from public.questions q
      where q.person_id = p.id and q.week is not null and q.skipped_at is null
        and (q.week = date_trunc('week', private.today())::date
             or not exists (select 1 from public.answers a where a.question_id = q.id)))
    and private.next_bank_question(p.id) is not null
  on conflict do nothing;
$$;

-- The Ask Grandpa page calls this first, so a new family does not wait for
-- the hourly job.
create or replace function public.ensure_weekly_questions(fid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_family_member(fid) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  perform private.make_weekly_questions(fid);
end;
$$;

-- "Another question": put this week's question aside and get the next one.
create or replace function public.skip_question(qid uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.questions%rowtype;
  next_id uuid;
begin
  select * into q from public.questions where id = qid;
  if not found or not public.is_family_member(q.family_id) then
    raise exception 'question not found' using errcode = 'P0002';
  end if;
  if q.week is null or q.skipped_at is not null
     or exists (select 1 from public.answers where question_id = qid) then
    return null;
  end if;
  update public.questions set skipped_at = now() where id = qid;
  insert into public.questions (family_id, person_id, bank_id, week, asked_by)
  select q.family_id, q.person_id, private.next_bank_question(q.person_id), q.week, null
  where private.next_bank_question(q.person_id) is not null
  on conflict do nothing
  returning id into next_id;
  return next_id;
end;
$$;

revoke execute on function public.ensure_weekly_questions(uuid) from public, anon;
grant execute on function public.ensure_weekly_questions(uuid) to authenticated;
revoke execute on function public.skip_question(uuid) from public, anon;
grant execute on function public.skip_question(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Push notifications
-- ---------------------------------------------------------------------------

-- What was already sent: ('weekly', person, week), ('asked', question), ('answered', question).
create table if not exists private.question_pushes (
  kind text not null,
  ref  uuid not null,
  week date not null default '2000-01-01',
  primary key (kind, ref, week)
);

-- A new answer or question: ask the app to send the push now (8:00-21:59).
create or replace function private.question_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'answers' then
    perform private.start_reminder_job();
  elsif new.asked_by is not null then
    perform private.start_reminder_job();
  end if;
  return new;
end;
$$;

drop trigger if exists answers_push on public.answers;
create trigger answers_push after insert on public.answers
  for each row execute function private.question_activity();
drop trigger if exists questions_push on public.questions;
create trigger questions_push after insert on public.questions
  for each row execute function private.question_activity();

-- Everything about questions to send right now. Each push is handed out once.
create or replace function public.question_job(tok text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  wk date := date_trunc('week', private.today())::date;
  local_hour int := extract(hour from (now() at time zone 'Asia/Tashkent'));
  items jsonb := '[]'::jsonb;
begin
  if not private.valid_token(tok) then
    raise exception 'invalid token' using errcode = '42501';
  end if;
  if local_hour < 8 or local_hour > 21 then
    return jsonb_build_object('items', items);
  end if;

  perform private.make_weekly_questions(null);

  with due as (
    -- The open weekly question, from 10:00, once a week per person.
    select 'weekly'::text as kind, q.id as question_id, q.person_id as ref, wk as week, q.asked_by as actor, null::uuid as skip_user
    from public.questions q
    where local_hour >= 10 and q.week is not null and q.skipped_at is null
      and not exists (select 1 from public.answers a where a.question_id = q.id)
    union all
    -- A relative asked a question (last 2 days).
    select 'asked', q.id, q.id, date '2000-01-01', q.asked_by, q.asked_by
    from public.questions q
    where q.asked_by is not null and q.created_at > now() - interval '2 days'
      and not exists (select 1 from public.answers a where a.question_id = q.id)
    union all
    -- A new answer (last 2 days).
    select 'answered', q.id, q.id, date '2000-01-01', a.recorded_by, a.recorded_by
    from public.answers a
    join public.questions q on q.id = a.question_id
    where a.created_at > now() - interval '2 days'
  ),
  fresh as (
    insert into private.question_pushes (kind, ref, week)
    select kind, ref, week from due
    on conflict do nothing
    returning kind, ref, week
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', due.kind,
           'question_id', q.id,
           'family_id', q.family_id,
           'person_id', q.person_id,
           'first_name', per.first_name,
           'name', concat_ws(' ', per.first_name, per.last_name),
           'bank_id', q.bank_id,
           'body', q.body,
           'actor_name', (select pr.display_name from public.profiles pr where pr.id = due.actor),
           'recipients', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                      'locale', coalesce(pr.locale, 'uz'),
                      'is_self', m.person_id is not distinct from q.person_id)), '[]'::jsonb)
             from public.family_members m
             join public.push_subscriptions s on s.user_id = m.user_id
             left join public.profiles pr on pr.id = m.user_id
             where m.family_id = q.family_id
               and m.user_id is distinct from due.skip_user
               -- A written question goes only to the person asked.
               and (due.kind <> 'asked' or m.person_id = q.person_id)
           ))), '[]'::jsonb)
  into items
  from due
  join fresh on fresh.kind = due.kind and fresh.ref = due.ref and fresh.week = due.week
  join public.questions q on q.id = due.question_id
  join public.persons per on per.id = q.person_id;

  return jsonb_build_object('items', items);
end;
$$;

-- The job runs without a login; the one-time key is the check.
grant execute on function public.question_job(text) to anon, authenticated;
revoke execute on function private.question_activity() from public, anon, authenticated;
revoke execute on function private.drop_answer_voice() from public, anon, authenticated;
