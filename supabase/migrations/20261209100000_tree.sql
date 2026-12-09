-- Family Tree: step 2 (the tree and person cards)
--
-- 1. Keep relationships sane: at most two parents, nobody is their own
--    ancestor, and a married couple is stored once.
-- 2. "Which one is me": a member links their account to a person in the tree.
-- 3. Photo storage. For now photos live in Supabase Storage (bucket
--    `family-media`, private). Paths are `<family_id>/<uuid>.webp` plus a small
--    `<uuid>_t.webp` thumbnail; only members of that family can read or write.
--    The browser shrinks every photo to about 100-300 KB before upload.

-- ---------------------------------------------------------------------------
-- 1. Relationship checks
-- ---------------------------------------------------------------------------

create or replace function public.check_relationship()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind = 'parent' then
    if (select count(*) from public.relationships r
        where r.kind = 'parent' and r.person_b = new.person_b and r.id <> new.id) >= 2 then
      raise exception 'a person can have at most two parents' using errcode = '23514';
    end if;

    -- The new parent must not already be a descendant of the child.
    if exists (
      with recursive down(id) as (
        select new.person_b
        union
        select r.person_b from public.relationships r
        join down d on r.person_a = d.id
        where r.kind = 'parent'
      )
      select 1 from down where id = new.person_a
    ) then
      raise exception 'a person cannot be their own ancestor' using errcode = '23514';
    end if;
  else
    if exists (select 1 from public.relationships r
               where r.kind = 'spouse' and r.id <> new.id
                 and r.person_a = new.person_b and r.person_b = new.person_a) then
      raise exception 'these two are already married' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

create trigger relationships_check
  before insert or update on public.relationships
  for each row execute function public.check_relationship();

-- ---------------------------------------------------------------------------
-- 2. "Which one is me"
-- ---------------------------------------------------------------------------

-- Link the caller's account to a person in the tree (pass null to unlink).
-- A person already linked to another member cannot be taken.
create or replace function public.claim_person(fid uuid, pid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_family_member(fid) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;

  if pid is not null then
    if not exists (select 1 from public.persons where id = pid and family_id = fid) then
      raise exception 'person not found' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.family_members
               where family_id = fid and person_id = pid and user_id <> auth.uid()) then
      raise exception 'this person is already linked to another member' using errcode = '23505';
    end if;
  end if;

  update public.family_members set person_id = pid
  where family_id = fid and user_id = auth.uid();
end;
$$;

revoke execute on function public.claim_person(uuid, uuid) from public, anon;
grant execute on function public.claim_person(uuid, uuid) to authenticated;
revoke execute on function public.check_relationship() from public, anon;

-- ---------------------------------------------------------------------------
-- 3. Photo storage
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-media', 'family-media', false, 614400, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- The family that owns a storage path (its first folder), or null.
create or replace function public.storage_family_id(object_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when split_part(object_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(object_name, '/', 1)::uuid
  end;
$$;

grant execute on function public.storage_family_id(text) to authenticated;

create policy "family-media: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'family-media'
         and public.is_family_member(public.storage_family_id(name)));

create policy "family-media: members upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'family-media'
              and public.is_family_member(public.storage_family_id(name)));

create policy "family-media: members delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'family-media'
         and public.is_family_member(public.storage_family_id(name)));

-- When a person's photo is replaced or the person is removed, the old photo is
-- no longer used. Any member may then remove its media row (normally only the
-- uploader or an admin can). Returns the storage key so the app can delete the
-- files, or null if the photo is still in use.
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
  if exists (select 1 from public.persons where photo_media_id = mid) then
    return null;
  end if;
  delete from public.media where id = mid;
  return m.storage_key;
end;
$$;

revoke execute on function public.drop_unused_photo(uuid) from public, anon;
grant execute on function public.drop_unused_photo(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The family creator's own person: split "Junior Dilmurodov" into first
--    and last name instead of putting it all in first_name.
-- ---------------------------------------------------------------------------

create or replace function public.create_family(family_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  fid uuid;
  pid uuid;
  my_name text;
  first_part text;
  rest text;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  insert into public.families (name, created_by)
  values (btrim(family_name), uid)
  returning id into fid;

  select btrim(display_name) into my_name from public.profiles where id = uid;
  if my_name is not null and my_name <> '' then
    first_part := split_part(my_name, ' ', 1);
    rest := nullif(btrim(substr(my_name, char_length(first_part) + 1)), '');
    insert into public.persons (family_id, first_name, last_name, created_by)
    values (fid, first_part, rest, uid)
    returning id into pid;
  end if;

  insert into public.family_members (family_id, user_id, role, person_id)
  values (fid, uid, 'owner', pid);

  return fid;
end;
$$;
