-- Family Tree: step 6 (family history, On this day, gatherings, time capsules)
--
-- 1. life_events: moves, studies, graduations, weddings, work, army... for the
--    family timeline (births and deaths come from persons, plus moments).
-- 2. On this day: moments from the same day in earlier years.
-- 3. events (+ event_rsvps): plan the next gathering. Photos people add on that
--    day are ordinary moments, so they land in the calendar by themselves.
-- 4. time_capsules: a message, photo or voice note that opens on a date for
--    chosen people. Until then only its author can read it (rows and files).
-- 5. Pushes for all of the above, sent by the hourly reminder job.
--
-- Safe to run more than once.

-- Today in Tashkent, for row-level security (schema private is not reachable
-- from policies that run as the signed-in user).
create or replace function public.tashkent_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Tashkent')::date;
$$;

grant execute on function public.tashkent_today() to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Life events for the timeline
-- ---------------------------------------------------------------------------

create table if not exists public.life_events (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families (id) on delete cascade,
  kind        text not null check (kind in ('wedding', 'move', 'study', 'graduation', 'work', 'army', 'other')),
  happened_on date not null check (happened_on >= date '1800-01-01'),
  precision   text not null default 'day' check (precision in ('day', 'month', 'year')),
  title       text check (char_length(title) <= 300),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (family_id, id)
);

create index if not exists life_events_family_idx on public.life_events (family_id, happened_on);

create table if not exists public.life_event_people (
  event_id  uuid not null,
  person_id uuid not null,
  family_id uuid not null,
  primary key (event_id, person_id),
  foreign key (family_id, event_id) references public.life_events (family_id, id) on delete cascade,
  foreign key (family_id, person_id) references public.persons (family_id, id) on delete cascade
);

create index if not exists life_event_people_person_idx on public.life_event_people (person_id);

create or replace function public.can_edit_life_event(eid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.life_events e
    where e.id = eid
      and (public.is_family_admin(e.family_id)
           or (e.created_by = (select auth.uid()) and public.is_family_member(e.family_id)))
  );
$$;

revoke execute on function public.can_edit_life_event(uuid) from public, anon;
grant execute on function public.can_edit_life_event(uuid) to authenticated;

alter table public.life_events enable row level security;
alter table public.life_event_people enable row level security;
revoke all on public.life_events, public.life_event_people from anon;

drop policy if exists "life_events: members read" on public.life_events;
create policy "life_events: members read" on public.life_events
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "life_events: members add" on public.life_events;
create policy "life_events: members add" on public.life_events
  for insert to authenticated
  with check (public.is_family_member(family_id) and created_by = (select auth.uid()));
drop policy if exists "life_events: author or admin delete" on public.life_events;
create policy "life_events: author or admin delete" on public.life_events
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (created_by = (select auth.uid()) and public.is_family_member(family_id)));

drop policy if exists "life_event_people: members read" on public.life_event_people;
create policy "life_event_people: members read" on public.life_event_people
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "life_event_people: editors add" on public.life_event_people;
create policy "life_event_people: editors add" on public.life_event_people
  for insert to authenticated with check (public.can_edit_life_event(event_id));
drop policy if exists "life_event_people: editors remove" on public.life_event_people;
create policy "life_event_people: editors remove" on public.life_event_people
  for delete to authenticated using (public.can_edit_life_event(event_id));

-- ---------------------------------------------------------------------------
-- 2. On this day: moments and life events from today's date in earlier years
-- ---------------------------------------------------------------------------

create index if not exists life_events_monthday_idx on public.life_events
  (family_id, extract(month from happened_on), extract(day from happened_on));

create or replace function public.on_this_day(fid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d date := public.tashkent_today();
begin
  if not public.is_family_member(fid) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'moments', (
      select coalesce(jsonb_agg(x order by x.happened_on desc), '[]'::jsonb) from (
        select m.id, m.happened_on, m.title,
               (select count(*) from public.moment_people mp where mp.moment_id = m.id) as people,
               (select md.storage_key from public.moment_photos ph
                join public.media md on md.id = ph.media_id
                where ph.moment_id = m.id order by ph.position limit 1) as photo_key,
               (select count(*) from public.moment_photos ph where ph.moment_id = m.id) as photos
        from public.moments m
        where m.family_id = fid
          and extract(month from m.happened_on) = extract(month from d)
          and extract(day from m.happened_on) = extract(day from d)
          and m.happened_on < d
      ) x),
    'life_events', (
      select coalesce(jsonb_agg(x order by x.happened_on desc), '[]'::jsonb) from (
        select e.id, e.kind, e.happened_on, e.title,
               (select coalesce(jsonb_agg(lp.person_id), '[]'::jsonb) from public.life_event_people lp where lp.event_id = e.id) as people
        from public.life_events e
        where e.family_id = fid and e.precision = 'day'
          and extract(month from e.happened_on) = extract(month from d)
          and extract(day from e.happened_on) = extract(day from d)
          and e.happened_on < d
      ) x)
  );
end;
$$;

revoke execute on function public.on_this_day(uuid) from public, anon;
grant execute on function public.on_this_day(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Gatherings (event planner)
-- ---------------------------------------------------------------------------

create table if not exists public.events (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 120),
  starts_on  date not null check (starts_on >= date '1800-01-01'),
  starts_at  time,
  place      text check (char_length(place) <= 200),
  note       text check (char_length(note) <= 2000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family_id, id)
);

create index if not exists events_family_day_idx on public.events (family_id, starts_on);

drop trigger if exists events_updated_at on public.events;
create trigger events_updated_at before update on public.events
  for each row execute function public.set_updated_at();

-- "I'll come" / "I can't come", one answer per account.
create table if not exists public.event_rsvps (
  event_id   uuid not null,
  family_id  uuid not null,
  user_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  answer     text not null check (answer in ('yes', 'no')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id),
  foreign key (family_id, event_id) references public.events (family_id, id) on delete cascade
);

alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
revoke all on public.events, public.event_rsvps from anon;

drop policy if exists "events: members read" on public.events;
create policy "events: members read" on public.events
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "events: members add" on public.events;
create policy "events: members add" on public.events
  for insert to authenticated
  with check (public.is_family_member(family_id) and created_by = (select auth.uid()));
drop policy if exists "events: author or admin edit" on public.events;
create policy "events: author or admin edit" on public.events
  for update to authenticated
  using (public.is_family_admin(family_id)
         or (created_by = (select auth.uid()) and public.is_family_member(family_id)))
  with check (public.is_family_member(family_id));
drop policy if exists "events: author or admin delete" on public.events;
create policy "events: author or admin delete" on public.events
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (created_by = (select auth.uid()) and public.is_family_member(family_id)));

drop policy if exists "rsvps: members read" on public.event_rsvps;
create policy "rsvps: members read" on public.event_rsvps
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "rsvps: own add" on public.event_rsvps;
create policy "rsvps: own add" on public.event_rsvps
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_family_member(family_id));
drop policy if exists "rsvps: own change" on public.event_rsvps;
create policy "rsvps: own change" on public.event_rsvps
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_family_member(family_id));
drop policy if exists "rsvps: own remove" on public.event_rsvps;
create policy "rsvps: own remove" on public.event_rsvps
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 4. Time capsules
-- ---------------------------------------------------------------------------

create table if not exists public.time_capsules (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families (id) on delete cascade,
  opens_on     date not null,
  for_everyone boolean not null default false,
  body         text check (char_length(body) <= 5000),
  -- Files live in family-media under <family_id>/capsule/<capsule id>/.
  photo_key    text,
  voice_key    text,
  voice_ms     int check (voice_ms between 0 and 330000),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (family_id, id),
  check (body is not null or photo_key is not null or voice_key is not null),
  check (photo_key is null or photo_key like family_id::text || '/capsule/' || id::text || '/%'),
  check (voice_key is null or voice_key like family_id::text || '/capsule/' || id::text || '/%')
);

create index if not exists time_capsules_family_idx on public.time_capsules (family_id, opens_on);

create table if not exists public.capsule_recipients (
  capsule_id uuid not null,
  person_id  uuid not null,
  family_id  uuid not null,
  primary key (capsule_id, person_id),
  foreign key (family_id, capsule_id) references public.time_capsules (family_id, id) on delete cascade,
  foreign key (family_id, person_id) references public.persons (family_id, id) on delete cascade
);

create index if not exists capsule_recipients_person_idx on public.capsule_recipients (person_id);

-- Can the signed-in user read this capsule? Its author always; the people it
-- is for (or the whole family) from its opening day, Tashkent time.
create or replace function public.can_open_capsule(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.time_capsules c
    where c.id = cid
      and public.is_family_member(c.family_id)
      and (c.created_by = (select auth.uid())
           or (c.opens_on <= public.tashkent_today()
               and (c.for_everyone
                    or exists (select 1 from public.capsule_recipients r
                               join public.family_members m
                                 on m.family_id = r.family_id and m.person_id = r.person_id
                               where r.capsule_id = c.id and m.user_id = (select auth.uid())))))
  );
$$;

-- Same, for a storage path <family>/capsule/<capsule id>/<file>.
create or replace function public.can_open_capsule_file(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when split_part(object_name, '/', 3) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.can_open_capsule(split_part(object_name, '/', 3)::uuid)
         and exists (select 1 from public.time_capsules c
                     where c.id = split_part(object_name, '/', 3)::uuid
                       and c.family_id = public.storage_family_id(object_name))
    else false
  end;
$$;

revoke execute on function public.can_open_capsule(uuid) from public, anon;
grant execute on function public.can_open_capsule(uuid) to authenticated;
revoke execute on function public.can_open_capsule_file(text) from public, anon;
grant execute on function public.can_open_capsule_file(text) to authenticated;

alter table public.time_capsules enable row level security;
alter table public.capsule_recipients enable row level security;
revoke all on public.time_capsules, public.capsule_recipients from anon;

drop policy if exists "capsules: author or opened" on public.time_capsules;
create policy "capsules: author or opened" on public.time_capsules
  for select to authenticated using (public.can_open_capsule(id));
drop policy if exists "capsules: members seal" on public.time_capsules;
create policy "capsules: members seal" on public.time_capsules
  for insert to authenticated
  with check (public.is_family_member(family_id) and created_by = (select auth.uid())
              and opens_on > public.tashkent_today() and opens_on < date '2200-01-01');
drop policy if exists "capsules: author or admin delete" on public.time_capsules;
create policy "capsules: author or admin delete" on public.time_capsules
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (created_by = (select auth.uid()) and public.is_family_member(family_id)));

-- Who a capsule is for is not a secret ("a letter for Aziz, opens in 2040").
drop policy if exists "capsule_recipients: members read" on public.capsule_recipients;
create policy "capsule_recipients: members read" on public.capsule_recipients
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "capsule_recipients: author adds" on public.capsule_recipients;
create policy "capsule_recipients: author adds" on public.capsule_recipients
  for insert to authenticated
  with check (exists (select 1 from public.time_capsules c
                      where c.id = capsule_id and c.family_id = capsule_recipients.family_id
                        and c.created_by = (select auth.uid())));

-- Every capsule in the family, without its contents: when it opens, who it
-- is for, who left it, and whether the caller may read it.
create or replace function public.family_capsules(fid uuid)
returns table (
  id uuid, opens_on date, for_everyone boolean, created_by uuid, author_name text,
  recipient_ids uuid[], created_at timestamptz, is_open boolean, can_open boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_family_member(fid) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  return query
  select c.id, c.opens_on, c.for_everyone, c.created_by,
         (select p.display_name from public.profiles p where p.id = c.created_by),
         coalesce((select array_agg(r.person_id) from public.capsule_recipients r where r.capsule_id = c.id), '{}'),
         c.created_at,
         c.opens_on <= public.tashkent_today(),
         public.can_open_capsule(c.id)
  from public.time_capsules c
  where c.family_id = fid
  order by c.opens_on;
end;
$$;

revoke execute on function public.family_capsules(uuid) from public, anon;
grant execute on function public.family_capsules(uuid) to authenticated;

-- Delete a capsule (its author, or an admin) and return its file keys so the
-- app removes the files.
create or replace function public.delete_capsule(cid uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.time_capsules%rowtype;
begin
  select * into c from public.time_capsules where id = cid;
  if not found or not (public.is_family_admin(c.family_id)
                       or (c.created_by = (select auth.uid()) and public.is_family_member(c.family_id))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.time_capsules where id = cid;
  return array_remove(array[c.photo_key, c.voice_key], null);
end;
$$;

revoke execute on function public.delete_capsule(uuid) from public, anon;
grant execute on function public.delete_capsule(uuid) to authenticated;

-- Capsule files: only readable by those who may open the capsule. Everything
-- else in family-media stays readable by the whole family.
drop policy if exists "family-media: members read" on storage.objects;
create policy "family-media: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'family-media'
         and split_part(name, '/', 2) <> 'capsule'
         and public.is_family_member(public.storage_family_id(name)));

drop policy if exists "family-media: capsule read" on storage.objects;
create policy "family-media: capsule read" on storage.objects
  for select to authenticated
  using (bucket_id = 'family-media'
         and split_part(name, '/', 2) = 'capsule'
         and public.can_open_capsule_file(name));

-- ---------------------------------------------------------------------------
-- 5. Pushes
-- ---------------------------------------------------------------------------

create table if not exists private.family_pushes (
  kind text not null,
  ref  uuid not null,
  day  date not null default '2000-01-01',
  primary key (kind, ref, day)
);

-- Devices of a family's members, with their language. `only_users` limits
-- the list, `skip_users` leaves people out, `self_user` is marked is_self.
create or replace function private.family_recipients(fid uuid, only_users uuid[], skip_users uuid[], self_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
           'locale', coalesce(pr.locale, 'uz'),
           'is_self', m.user_id is not distinct from self_user)), '[]'::jsonb)
  from public.family_members m
  join public.push_subscriptions s on s.user_id = m.user_id
  left join public.profiles pr on pr.id = m.user_id
  where m.family_id = fid
    and (only_users is null or m.user_id = any (only_users))
    and not coalesce(m.user_id = any (skip_users), false);
$$;

-- A new gathering: tell the family now (8:00-21:59), not at the next hour.
create or replace function private.event_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.start_reminder_job();
  return new;
end;
$$;

drop trigger if exists events_push on public.events;
create trigger events_push after insert on public.events
  for each row execute function private.event_activity();

-- Everything about gatherings, On this day and time capsules to send now.
create or replace function public.family_job(tok text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d date := private.today();
  local_hour int := extract(hour from (now() at time zone 'Asia/Tashkent'));
  items jsonb := '[]'::jsonb;
begin
  if not private.valid_token(tok) then
    raise exception 'invalid token' using errcode = '42501';
  end if;
  if local_hour < 8 or local_hour > 21 then
    return jsonb_build_object('items', items);
  end if;

  with due as (
    -- A gathering was planned (last 2 days): everyone but its planner.
    select 'event_new'::text as kind, e.id as ref, date '2000-01-01' as day, e.family_id,
           e.id as item_id, e.title, e.starts_on as on_day, e.starts_at, e.place,
           null::int as years, null::int as people, e.created_by as actor,
           private.family_recipients(e.family_id, null, array[e.created_by], null) as recipients
    from public.events e
    where e.created_at > now() - interval '2 days' and e.starts_on >= d
    union all
    -- The day before, from 18:00: everyone who did not say "can't come".
    select 'event_tomorrow', e.id, d, e.family_id, e.id, e.title, e.starts_on, e.starts_at, e.place,
           null, null, null,
           private.family_recipients(e.family_id, null,
             (select array_agg(r.user_id) from public.event_rsvps r where r.event_id = e.id and r.answer = 'no'), null)
    from public.events e
    where local_hour >= 18 and e.starts_on = d + 1
      -- Planned in the last hours: the "new gathering" message already said it.
      and e.created_at < now() - interval '12 hours'
    union all
    -- The evening of the day, from 19:00: "add today's photos".
    select 'event_photos', e.id, d, e.family_id, e.id, e.title, e.starts_on, e.starts_at, e.place,
           null, null, null,
           private.family_recipients(e.family_id, null,
             (select array_agg(r.user_id) from public.event_rsvps r where r.event_id = e.id and r.answer = 'no'), null)
    from public.events e
    where local_hour >= 19 and e.starts_on = d
    union all
    -- On this day, from 9:00: the earlier moment with the most people.
    (select distinct on (m.family_id)
           'onthisday', m.family_id, d, m.family_id, m.id, m.title, m.happened_on, null::time, null,
           extract(year from d)::int - extract(year from m.happened_on)::int,
           (select count(*)::int from public.moment_people mp where mp.moment_id = m.id), null,
           private.family_recipients(m.family_id, null, null, null)
    from public.moments m
    where local_hour >= 9
      and extract(month from m.happened_on) = extract(month from d)
      and extract(day from m.happened_on) = extract(day from d)
      and m.happened_on < d
    order by m.family_id,
             (select count(*) from public.moment_people mp where mp.moment_id = m.id) desc,
             m.happened_on desc)
    union all
    -- A time capsule opens, from 9:00 (or later that week if missed).
    select 'capsule_open', c.id, date '2000-01-01', c.family_id, c.id, null, c.opens_on, null, null,
           extract(year from d)::int - extract(year from c.created_at at time zone 'Asia/Tashkent')::int,
           null, c.created_by,
           private.family_recipients(
             c.family_id,
             case when c.for_everyone then null
                  else array_append(
                         coalesce((select array_agg(m.user_id) from public.capsule_recipients r
                                   join public.family_members m on m.family_id = r.family_id and m.person_id = r.person_id
                                   where r.capsule_id = c.id), '{}'),
                         c.created_by) end,
             null, c.created_by)
    from public.time_capsules c
    where local_hour >= 9 and c.opens_on <= d and c.opens_on > d - 7
  ),
  fresh as (
    insert into private.family_pushes (kind, ref, day)
    select distinct kind, ref, day from due
    on conflict do nothing
    returning kind, ref, day
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', due.kind,
           'family_id', due.family_id,
           'family_name', f.name,
           'id', due.item_id,
           'title', due.title,
           'day', due.on_day,
           'time', to_char(due.starts_at, 'HH24:MI'),
           'place', due.place,
           'years', due.years,
           'people', due.people,
           'actor_name', (select pr.display_name from public.profiles pr where pr.id = due.actor),
           'recipients', due.recipients)), '[]'::jsonb)
  into items
  from due
  join fresh on fresh.kind = due.kind and fresh.ref = due.ref and fresh.day = due.day
  join public.families f on f.id = due.family_id;

  return jsonb_build_object('items', items);
end;
$$;

grant execute on function public.family_job(text) to anon, authenticated;
revoke execute on function private.event_activity() from public, anon, authenticated;
revoke execute on function private.family_recipients(uuid, uuid[], uuid[], uuid) from public, anon, authenticated;
