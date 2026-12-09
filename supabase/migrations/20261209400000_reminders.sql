-- Family Tree: step 4 (birthday reminders, memorial pages, web push)
--
-- 1. memories: relatives write memories on the page of someone who passed away.
-- 2. push_subscriptions: one row per phone/computer that turned reminders on.
-- 3. Reminders: every hour pg_cron asks the app (/api/reminders) to send what
--    is due. From 08:00 Tashkent time it sends, once per day, "today is X's
--    birthday" and "today we remember X" to every member of the family.
--    The app gets a short-lived one-time key in that request and uses it to
--    read what to send; nothing secret has to be set up in Vercel. The push
--    (VAPID) keys are made by the app on the first run and kept here, in a
--    private schema that the website's API cannot read.
--
-- Safe to run more than once.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Memories on memorial pages
-- ---------------------------------------------------------------------------

create table if not exists public.memories (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families (id) on delete cascade,
  person_id  uuid not null,
  body       text not null check (char_length(body) between 1 and 2000),
  author     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (family_id, person_id) references public.persons (family_id, id) on delete cascade
);

create index if not exists memories_person_idx on public.memories (person_id, created_at desc);
create index if not exists memories_family_idx on public.memories (family_id);

drop trigger if exists memories_updated_at on public.memories;
create trigger memories_updated_at before update on public.memories
  for each row execute function public.set_updated_at();

alter table public.memories enable row level security;
revoke all on public.memories from anon;

drop policy if exists "memories: members read" on public.memories;
create policy "memories: members read" on public.memories
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "memories: members add" on public.memories;
create policy "memories: members add" on public.memories
  for insert to authenticated
  with check (public.is_family_member(family_id) and author = (select auth.uid()));
drop policy if exists "memories: author edits" on public.memories;
create policy "memories: author edits" on public.memories
  for update to authenticated
  using (author = (select auth.uid()) and public.is_family_member(family_id))
  with check (author = (select auth.uid()) and public.is_family_member(family_id));
drop policy if exists "memories: author or admin deletes" on public.memories;
create policy "memories: author or admin deletes" on public.memories
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (author = (select auth.uid()) and public.is_family_member(family_id)));

-- ---------------------------------------------------------------------------
-- 2. Push subscriptions (per device, not per family: one phone gets the
--    reminders of every family its owner belongs to)
-- ---------------------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  endpoint   text not null unique check (endpoint like 'https://%'),
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;

drop policy if exists "push: own read" on public.push_subscriptions;
create policy "push: own read" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "push: own delete" on public.push_subscriptions;
create policy "push: own delete" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));
-- Adding goes through save_push_subscription(), which also handles a phone
-- that was used by another account before.

-- ---------------------------------------------------------------------------
-- 3. Private settings and bookkeeping (not reachable from the website's API)
-- ---------------------------------------------------------------------------

create table if not exists private.push_config (
  id            boolean primary key default true check (id),
  app_url       text not null,
  vapid_public  text,
  vapid_private text
);

insert into private.push_config (id, app_url)
values (true, 'https://family-tree-lac-seven.vercel.app')
on conflict (id) do nothing;

-- One-time keys handed to the app for one reminder run (valid 10 minutes).
create table if not exists private.job_tokens (
  token      text primary key,
  created_at timestamptz not null default now()
);

-- What was already sent, so nobody gets the same reminder twice.
create table if not exists private.reminder_log (
  person_id uuid not null,
  kind      text not null,
  day       date not null,
  primary key (person_id, kind, day)
);

-- "Reminders are on" confirmation for a device that just subscribed.
create table if not exists private.push_tests (
  endpoint     text primary key,
  requested_at timestamptz not null default now()
);

-- Today in Tashkent.
create or replace function private.today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Tashkent')::date;
$$;

-- True when a yearly date (birthday, day of passing) falls on `d`.
-- 29 February is remembered on 28 February in other years.
create or replace function private.same_day(original date, d date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (extract(month from original) = extract(month from d) and extract(day from original) = extract(day from d))
      or (extract(month from original) = 2 and extract(day from original) = 29
          and extract(month from d) = 2 and extract(day from d) = 28
          and extract(day from (make_date(extract(year from d)::int, 3, 1) - 1)) = 28);
$$;

-- Ask the app to send what is due. Called by pg_cron every hour, and right
-- after someone turns reminders on (so they get a confirmation at once).
create or replace function private.start_reminder_job()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tok text;
  url text;
begin
  delete from private.job_tokens where created_at < now() - interval '1 hour';
  -- At most one run every 15 seconds.
  if exists (select 1 from private.job_tokens where created_at > now() - interval '15 seconds') then
    return;
  end if;
  select app_url into url from private.push_config where id;
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.job_tokens (token) values (tok);
  perform net.http_post(
    url := url || '/api/reminders',
    body := jsonb_build_object('token', tok),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 30000
  );
end;
$$;

create or replace function private.valid_token(tok text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.job_tokens
                 where token = tok and created_at > now() - interval '10 minutes');
$$;

-- ---------------------------------------------------------------------------
-- 4. Functions the app calls
-- ---------------------------------------------------------------------------

-- The public push key the browser needs to subscribe (null until the first run).
create or replace function public.push_public_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select vapid_public from private.push_config where id;
$$;

-- Save this device for the signed-in user and send it a confirmation.
create or replace function public.save_push_subscription(sub_endpoint text, sub_p256dh text, sub_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (auth.uid(), sub_endpoint, sub_p256dh, sub_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  insert into private.push_tests (endpoint) values (sub_endpoint)
  on conflict (endpoint) do update set requested_at = now();
  perform private.start_reminder_job();
end;
$$;

-- Before the first run there are no push keys yet: ask the app to make them.
create or replace function public.request_push_setup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if (select vapid_public from private.push_config where id) is null then
    perform private.start_reminder_job();
  end if;
end;
$$;

-- The app saves the push keys it made (only the first time; later calls get
-- the stored ones back).
create or replace function public.save_vapid_keys(tok text, pub text, priv text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.push_config%rowtype;
begin
  if not private.valid_token(tok) then
    raise exception 'invalid token' using errcode = '42501';
  end if;
  update private.push_config set vapid_public = pub, vapid_private = priv
  where id and vapid_public is null;
  select * into c from private.push_config where id;
  return jsonb_build_object('public', c.vapid_public, 'private', c.vapid_private);
end;
$$;

-- Everything to send right now. Each reminder is handed out only once.
-- Recipients carry their language. Birthdays and remembrance days are sent
-- from 08:00 to 21:59 Tashkent time.
create or replace function public.reminder_job(tok text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.push_config%rowtype;
  d date := private.today();
  local_hour int := extract(hour from (now() at time zone 'Asia/Tashkent'));
  items jsonb := '[]'::jsonb;
  tests jsonb;
begin
  if not private.valid_token(tok) then
    raise exception 'invalid token' using errcode = '42501';
  end if;
  select * into c from private.push_config where id;

  -- Confirmations for devices that just turned reminders on.
  with t as (
    delete from private.push_tests
    where requested_at > now() - interval '1 hour'
    returning endpoint
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
           'locale', coalesce(p.locale, 'uz'))), '[]'::jsonb)
  into tests
  from t
  join public.push_subscriptions s on s.endpoint = t.endpoint
  left join public.profiles p on p.id = s.user_id;
  delete from private.push_tests where requested_at <= now() - interval '1 hour';

  if local_hour between 8 and 21 and c.vapid_public is not null then
    with due as (
      select per.id as person_id, per.family_id, f.name as family_name,
             per.first_name, per.last_name,
             case when per.is_deceased then 'memorial' else 'birthday' end as kind,
             case when per.is_deceased
                  then extract(year from d)::int - extract(year from per.death_date)::int
                  else case when per.birth_date_precision = 'day'
                            then extract(year from d)::int - extract(year from per.birth_date)::int end
             end as years
      from public.persons per
      join public.families f on f.id = per.family_id
      where (not per.is_deceased and per.birth_date is not null
             and per.birth_date_precision = 'day' and private.same_day(per.birth_date, d))
         or (per.is_deceased and per.death_date is not null
             and per.death_date_precision = 'day' and per.death_date < d
             and private.same_day(per.death_date, d))
    ),
    fresh as (
      insert into private.reminder_log (person_id, kind, day)
      select person_id, kind, d from due
      on conflict do nothing
      returning person_id, kind
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'kind', due.kind,
             'family_id', due.family_id,
             'family_name', due.family_name,
             'person_id', due.person_id,
             'name', concat_ws(' ', due.first_name, due.last_name),
             'first_name', due.first_name,
             'years', due.years,
             'recipients', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                        'locale', coalesce(pr.locale, 'uz'),
                        'is_self', m.person_id is not distinct from due.person_id)), '[]'::jsonb)
               from public.family_members m
               join public.push_subscriptions s on s.user_id = m.user_id
               left join public.profiles pr on pr.id = m.user_id
               where m.family_id = due.family_id
             ))), '[]'::jsonb)
    into items
    from due
    join fresh on fresh.person_id = due.person_id and fresh.kind = due.kind;
  end if;

  return jsonb_build_object(
    'vapid_public', c.vapid_public,
    'vapid_private', c.vapid_private,
    'tests', tests,
    'items', items
  );
end;
$$;

-- The app removes devices the push service says are gone (app uninstalled,
-- notifications turned off).
create or replace function public.drop_push_subscriptions(tok text, endpoints text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.valid_token(tok) then
    raise exception 'invalid token' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = any (endpoints);
end;
$$;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
revoke execute on function public.request_push_setup() from public, anon;
grant execute on function public.request_push_setup() to authenticated;
grant execute on function public.push_public_key() to anon, authenticated;
-- The reminder job runs without a login; the one-time key is the check.
grant execute on function public.save_vapid_keys(text, text, text) to anon, authenticated;
grant execute on function public.reminder_job(text) to anon, authenticated;
grant execute on function public.drop_push_subscriptions(text, text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Every hour, on the hour
-- ---------------------------------------------------------------------------

select cron.schedule('family-reminders', '0 * * * *', 'select private.start_reminder_job()');
