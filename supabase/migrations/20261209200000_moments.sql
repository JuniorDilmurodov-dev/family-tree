-- Family Tree: step 3 (the moments calendar)
--
-- A moment is a day the family shared: a date, a few photos, who was there
-- and an optional note. Photos reuse `media` and the private `family-media`
-- bucket from step 2 (browser-compressed to about 200-300 KB each).
--
-- Safe to run more than once: every statement checks first.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.moments (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families (id) on delete cascade,
  happened_on date not null check (happened_on >= date '1800-01-01'),
  note        text check (char_length(note) <= 2000),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (family_id, id)
);

create index if not exists moments_family_day_idx on public.moments (family_id, happened_on);
-- "On this day" later: same month and day in other years.
create index if not exists moments_family_monthday_idx on public.moments
  (family_id, extract(month from happened_on), extract(day from happened_on));

drop trigger if exists moments_updated_at on public.moments;
create trigger moments_updated_at before update on public.moments
  for each row execute function public.set_updated_at();

-- Photos of a moment, in order. A photo belongs to one moment only.
create table if not exists public.moment_photos (
  moment_id uuid not null,
  media_id  uuid not null unique,
  family_id uuid not null,
  position  smallint not null default 0,
  primary key (moment_id, media_id),
  foreign key (family_id, moment_id) references public.moments (family_id, id) on delete cascade,
  foreign key (family_id, media_id) references public.media (family_id, id) on delete cascade
);

-- Who was there.
create table if not exists public.moment_people (
  moment_id uuid not null,
  person_id uuid not null,
  family_id uuid not null,
  primary key (moment_id, person_id),
  foreign key (family_id, moment_id) references public.moments (family_id, id) on delete cascade,
  foreign key (family_id, person_id) references public.persons (family_id, id) on delete cascade
);

create index if not exists moment_people_person_idx on public.moment_people (person_id);

-- ---------------------------------------------------------------------------
-- Who may change a moment: whoever added it, or a family admin.
-- ---------------------------------------------------------------------------

create or replace function public.can_edit_moment(mid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.moments m
    where m.id = mid
      and (public.is_family_admin(m.family_id)
           or (m.created_by = (select auth.uid()) and public.is_family_member(m.family_id)))
  );
$$;

revoke execute on function public.can_edit_moment(uuid) from public, anon;
grant execute on function public.can_edit_moment(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.moments       enable row level security;
alter table public.moment_photos enable row level security;
alter table public.moment_people enable row level security;

drop policy if exists "moments: members read" on public.moments;
create policy "moments: members read" on public.moments
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "moments: members add" on public.moments;
create policy "moments: members add" on public.moments
  for insert to authenticated
  with check (public.is_family_member(family_id) and created_by = (select auth.uid()));
drop policy if exists "moments: author or admin edit" on public.moments;
create policy "moments: author or admin edit" on public.moments
  for update to authenticated
  using (public.is_family_admin(family_id)
         or (created_by = (select auth.uid()) and public.is_family_member(family_id)))
  with check (public.is_family_member(family_id));
drop policy if exists "moments: author or admin delete" on public.moments;
create policy "moments: author or admin delete" on public.moments
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (created_by = (select auth.uid()) and public.is_family_member(family_id)));

drop policy if exists "moment_photos: members read" on public.moment_photos;
create policy "moment_photos: members read" on public.moment_photos
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "moment_photos: editors add" on public.moment_photos;
create policy "moment_photos: editors add" on public.moment_photos
  for insert to authenticated with check (public.can_edit_moment(moment_id));
drop policy if exists "moment_photos: editors change" on public.moment_photos;
create policy "moment_photos: editors change" on public.moment_photos
  for update to authenticated
  using (public.can_edit_moment(moment_id)) with check (public.can_edit_moment(moment_id));
drop policy if exists "moment_photos: editors remove" on public.moment_photos;
create policy "moment_photos: editors remove" on public.moment_photos
  for delete to authenticated using (public.can_edit_moment(moment_id));

drop policy if exists "moment_people: members read" on public.moment_people;
create policy "moment_people: members read" on public.moment_people
  for select to authenticated using (public.is_family_member(family_id));
drop policy if exists "moment_people: editors add" on public.moment_people;
create policy "moment_people: editors add" on public.moment_people
  for insert to authenticated with check (public.can_edit_moment(moment_id));
drop policy if exists "moment_people: editors remove" on public.moment_people;
create policy "moment_people: editors remove" on public.moment_people
  for delete to authenticated using (public.can_edit_moment(moment_id));

-- ---------------------------------------------------------------------------
-- Removing photos (or a whole moment) also removes their media rows, then
-- returns the storage keys so the app deletes the files and frees space.
-- ---------------------------------------------------------------------------

create or replace function public.drop_moment_photos(mid uuid, media_ids uuid[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  keys text[];
begin
  if not public.can_edit_moment(mid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  with gone as (
    delete from public.media md
    using public.moment_photos mp
    where mp.moment_id = mid and mp.media_id = md.id and md.id = any (media_ids)
    returning md.storage_key
  )
  select coalesce(array_agg(storage_key), '{}') into keys from gone;
  return keys;
end;
$$;

create or replace function public.delete_moment(mid uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  keys text[];
begin
  if not public.can_edit_moment(mid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  with gone as (
    delete from public.media md
    using public.moment_photos mp
    where mp.moment_id = mid and mp.media_id = md.id
    returning md.storage_key
  )
  select coalesce(array_agg(storage_key), '{}') into keys from gone;
  delete from public.moments where id = mid;
  return keys;
end;
$$;

revoke execute on function public.drop_moment_photos(uuid, uuid[]) from public, anon;
grant execute on function public.drop_moment_photos(uuid, uuid[]) to authenticated;
revoke execute on function public.delete_moment(uuid) from public, anon;
grant execute on function public.delete_moment(uuid) to authenticated;

-- A person's old portrait must not be deleted if it is also a moment photo.
create or replace function public.drop_unused_photo(mid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.media%rowtype;
begin
  select * into m from public.media where id = mid;
  if not found or not public.is_family_member(m.family_id) or m.kind <> 'photo' then
    return null;
  end if;
  if exists (select 1 from public.persons where photo_media_id = mid)
     or exists (select 1 from public.moment_photos where media_id = mid) then
    return null;
  end if;
  delete from public.media where id = mid;
  return m.storage_key;
end;
$$;
