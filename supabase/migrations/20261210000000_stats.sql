-- Visitor statistics
--
-- Two small counters, written only through public.log_visit():
--   * public.visit_days   - per family: who opened which part of the site, per day.
--                           Family admins can read their own family's rows.
--   * private.site_visits - whole site: anonymous visitor id (random, kept in the
--                           browser), area, phone/computer, where they came from.
--                           Only the site owner sees it, through site_stats().
--
-- The site owner is whoever signs in with an email listed in private.site_owners.
-- Counters, not a log: one row per person per day per section, so it stays tiny.
--
-- Safe to run more than once.

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.visit_days (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  day       date not null,
  section   text not null check (char_length(section) <= 20),
  views     integer not null default 1,
  last_at   timestamptz not null default now(),
  primary key (family_id, day, user_id, section)
);

create index if not exists visit_days_user on public.visit_days (user_id);

alter table public.visit_days enable row level security;

drop policy if exists "admins read visits" on public.visit_days;
create policy "admins read visits" on public.visit_days
  for select to authenticated
  using (public.is_family_admin(family_id));
-- No insert/update/delete policies: only log_visit() writes.

create table if not exists private.site_visits (
  day      date not null,
  visitor  uuid not null,
  area     text not null,            -- landing, login, join, family, other
  user_id  uuid references auth.users (id) on delete set null,
  device   text,                     -- phone, tablet, computer
  app      boolean not null default false,  -- opened as the installed app
  source   text,                     -- other site they came from (host only)
  views    integer not null default 1,
  first_at timestamptz not null default now(),
  last_at  timestamptz not null default now(),
  primary key (day, visitor, area)
);

-- ---------------------------------------------------------------------------
-- 2. Who is the site owner
-- ---------------------------------------------------------------------------

-- Emails of the people who see whole-site statistics. Kept only in the
-- database, not in this public repository. Add one in the SQL Editor:
--   insert into private.site_owners (email) values ('you@example.com') on conflict do nothing;
create table if not exists private.site_owners (
  email text primary key check (email = lower(email))
);

create or replace function public.is_site_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    join private.site_owners o on o.email = lower(u.email)
    where u.id = (select auth.uid())
  );
$$;

grant execute on function public.is_site_owner() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Writing: one call per page opened
-- ---------------------------------------------------------------------------

create or replace function public.log_visit(
  p_path    text,
  p_visitor uuid,
  p_device  text default null,
  p_app     boolean default false,
  p_source  text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid     uuid := (select auth.uid());
  d       date := (now() at time zone 'Asia/Tashkent')::date;
  v_path  text := left(coalesce(p_path, '/'), 200);
  m       text[];
  v_fid   uuid;
  v_sect  text;
  v_area  text;
begin
  if p_visitor is null then
    return;
  end if;

  m := regexp_match(v_path, '^/f/([0-9a-fA-F-]{36})(?:/([a-z]+))?');
  if m is not null then
    v_area := 'family';
    v_fid := m[1]::uuid;
    v_sect := coalesce(m[2], 'home');
    if v_sect not in ('home', 'tree', 'p', 'people', 'moments', 'ask', 'history', 'events', 'capsules', 'memorial', 'me', 'stats') then
      v_sect := 'other';
    end if;
  elsif v_path = '/' then
    v_area := 'landing';
  elsif v_path like '/login%' or v_path like '/welcome%' then
    v_area := 'login';
  elsif v_path like '/join/%' then
    v_area := 'join';
  else
    v_area := 'other';
  end if;

  insert into private.site_visits as v (day, visitor, area, user_id, device, app, source)
  values (
    d, p_visitor, v_area, uid,
    case when p_device in ('phone', 'tablet', 'computer') then p_device end,
    coalesce(p_app, false),
    nullif(left(lower(p_source), 80), '')
  )
  on conflict (day, visitor, area) do update
    set views = least(v.views + 1, 100000),
        last_at = now(),
        user_id = coalesce(excluded.user_id, v.user_id),
        app = v.app or excluded.app;

  if uid is not null and v_fid is not null and public.is_family_member(v_fid) then
    insert into public.visit_days as v (family_id, user_id, day, section)
    values (v_fid, uid, d, v_sect)
    on conflict (family_id, day, user_id, section) do update
      set views = least(v.views + 1, 100000),
          last_at = now();
  end if;
end;
$$;

grant execute on function public.log_visit(text, uuid, text, boolean, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reading: family statistics (family admins)
-- ---------------------------------------------------------------------------

create or replace function public.family_stats(fid uuid)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'Asia/Tashkent')::date;
  since date := d - 29;
  result json;
begin
  if not public.is_family_admin(fid) then
    return null;
  end if;

  select json_build_object(
    'today', d,
    'members', coalesce((
      select json_agg(x order by x.last_at desc nulls last, x.joined_at)
      from (
        select fm.user_id, p.display_name as name, fm.role, fm.joined_at,
               (select max(v.last_at) from public.visit_days v where v.family_id = fid and v.user_id = fm.user_id) as last_at,
               (select count(distinct v.day) from public.visit_days v
                  where v.family_id = fid and v.user_id = fm.user_id and v.day >= since) as days_30,
               (select coalesce(sum(v.views), 0) from public.visit_days v
                  where v.family_id = fid and v.user_id = fm.user_id and v.day >= since) as views_30
        from public.family_members fm
        left join public.profiles p on p.id = fm.user_id
        where fm.family_id = fid
      ) x
    ), '[]'::json),
    'daily', (
      select json_agg(json_build_object('day', g.day, 'people', coalesce(a.people, 0), 'views', coalesce(a.views, 0)) order by g.day)
      from generate_series(since, d, interval '1 day') as g(day)
      left join (
        select v.day, count(distinct v.user_id) as people, sum(v.views) as views
        from public.visit_days v
        where v.family_id = fid and v.day >= since
        group by v.day
      ) a on a.day = g.day::date
    ),
    'sections', coalesce((
      select json_agg(json_build_object('section', s.section, 'views', s.views, 'people', s.people) order by s.views desc)
      from (
        select v.section, sum(v.views) as views, count(distinct v.user_id) as people
        from public.visit_days v
        where v.family_id = fid and v.day >= since
        group by v.section
      ) s
    ), '[]'::json),
    'content', json_build_object(
      'people',    (select count(*) from public.persons where family_id = fid),
      'moments',   (select count(*) from public.moments where family_id = fid),
      'photos',    (select count(*) from public.moment_photos where family_id = fid),
      'stories',   (select count(*) from public.answers where family_id = fid),
      'events',    (select count(*) from public.events where family_id = fid),
      'history',   (select count(*) from public.life_events where family_id = fid),
      'capsules',  (select count(*) from public.time_capsules where family_id = fid),
      'storage_bytes', (
        select coalesce(sum((o.metadata ->> 'size')::bigint), 0)
        from storage.objects o
        where o.bucket_id = 'family-media' and split_part(o.name, '/', 1) = fid::text
      )
    )
  ) into result;

  return result;
end;
$$;

grant execute on function public.family_stats(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Reading: whole-site statistics (site owner only)
-- ---------------------------------------------------------------------------

create or replace function public.site_stats()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'Asia/Tashkent')::date;
  since date := d - 29;
  result json;
begin
  if not public.is_site_owner() then
    return null;
  end if;

  select json_build_object(
    'today', d,
    'totals', json_build_object(
      'accounts', (select count(*) from auth.users),
      'families', (select count(*) from public.families),
      'people',   (select count(*) from public.persons),
      'moments',  (select count(*) from public.moments),
      'photos',   (select count(*) from public.moment_photos),
      'stories',  (select count(*) from public.answers),
      'visitors_30', (select count(distinct visitor) from private.site_visits where day >= since),
      'visitors_today', (select count(distinct visitor) from private.site_visits where day = d),
      'storage_bytes', (
        select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'family-media'
      ),
      'database_bytes', pg_database_size(current_database())
    ),
    'daily', (
      select json_agg(json_build_object(
        'day', g.day,
        'visitors', (select count(distinct visitor) from private.site_visits v where v.day = g.day::date),
        'signed_in', (select count(distinct user_id) from private.site_visits v where v.day = g.day::date and v.user_id is not null),
        'new_accounts', (select count(*) from auth.users u where (u.created_at at time zone 'Asia/Tashkent')::date = g.day::date)
      ) order by g.day)
      from generate_series(since, d, interval '1 day') as g(day)
    ),
    'areas', coalesce((
      select json_agg(json_build_object('area', a.area, 'visitors', a.visitors) order by a.visitors desc)
      from (select area, count(distinct visitor) as visitors from private.site_visits where day >= since group by area) a
    ), '[]'::json),
    'devices', coalesce((
      select json_agg(json_build_object('device', x.device, 'visitors', x.visitors) order by x.visitors desc)
      from (
        select case when bool_or(app) then 'app' else coalesce(max(device), 'unknown') end as device, count(*) as visitors
        from (select visitor, bool_or(app) as app, max(device) as device from private.site_visits where day >= since group by visitor) per
        group by per.app, per.device
      ) x
    ), '[]'::json),
    'sources', coalesce((
      select json_agg(json_build_object('source', s.source, 'visitors', s.visitors) order by s.visitors desc)
      from (
        select source, count(distinct visitor) as visitors
        from private.site_visits where day >= since and source is not null
        group by source order by 2 desc limit 8
      ) s
    ), '[]'::json),
    'families', coalesce((
      select json_agg(f order by f.last_at desc nulls last)
      from (
        select fa.id, fa.name, fa.created_at,
               (select count(*) from public.family_members m where m.family_id = fa.id) as members,
               (select count(*) from public.persons p where p.family_id = fa.id) as people,
               (select max(v.last_at) from public.visit_days v where v.family_id = fa.id) as last_at,
               (select count(distinct v.user_id) from public.visit_days v where v.family_id = fa.id and v.day >= d - 6) as active_7
        from public.families fa
      ) f
    ), '[]'::json),
    'accounts', coalesce((
      select json_agg(a order by a.last_at desc nulls last)
      from (
        select u.id, p.display_name as name, u.created_at,
               (select max(v.last_at) from private.site_visits v where v.user_id = u.id) as last_at,
               (select count(distinct v.day) from private.site_visits v where v.user_id = u.id and v.day >= since) as days_30,
               (select string_agg(fa.name, ', ' order by fa.name)
                  from public.family_members m join public.families fa on fa.id = m.family_id
                  where m.user_id = u.id) as families
        from auth.users u
        left join public.profiles p on p.id = u.id
        order by 4 desc nulls last
        limit 100
      ) a
    ), '[]'::json)
  ) into result;

  return result;
end;
$$;

grant execute on function public.site_stats() to authenticated;
