-- Family Tree: initial schema (step 1)
--
-- Everything family-related hangs off a `family_id`, and row-level security
-- (RLS) lets a signed-in user see a row only when they are a member of that
-- family. New members join only through an invite link (accept_invite).
--
-- Photos and voice notes are NOT stored in the database: the `media` table
-- keeps only the object key in Cloudflare R2 plus a few numbers about the file.
--
-- Run this whole file once in Supabase: Dashboard > SQL Editor > New query.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- URL-safe random token for invite links (24 characters).
create or replace function public.new_invite_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_');
$$;

create type public.family_role as enum ('owner', 'admin', 'member');

-- ---------------------------------------------------------------------------
-- Profiles: one row per account (created automatically on sign-up)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  locale       text not null default 'uz' check (locale in ('uz', 'ru', 'en')),
  avatar_key   text,            -- R2 object key, later
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Families and members
-- ---------------------------------------------------------------------------

create table public.families (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger families_updated_at before update on public.families
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Media: files live in Cloudflare R2, the database keeps only the key
-- ---------------------------------------------------------------------------

create table public.media (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families (id) on delete cascade,
  kind        text not null check (kind in ('photo', 'voice', 'video', 'document')),
  storage_key text not null unique,     -- e.g. families/<family_id>/photos/<uuid>.webp
  mime_type   text,
  size_bytes  bigint check (size_bytes >= 0),
  width       int,
  height      int,
  duration_ms int,
  uploaded_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (family_id, id)
);

create index media_family_idx on public.media (family_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Persons: the people in the tree. Living or deceased, with or without an
-- account. A member's account can be linked to their person (family_members.person_id).
-- ---------------------------------------------------------------------------

create table public.persons (
  id                   uuid primary key default gen_random_uuid(),
  family_id            uuid not null references public.families (id) on delete cascade,
  first_name           text not null check (char_length(first_name) between 1 and 80),
  last_name            text check (char_length(last_name) <= 80),
  patronymic           text check (char_length(patronymic) <= 80),   -- otasining ismi
  maiden_name          text check (char_length(maiden_name) <= 80),
  nickname             text check (char_length(nickname) <= 80),     -- "Buvi", "Dada"...
  gender               text check (gender in ('male', 'female')),
  birth_date           date,
  -- Old relatives often have only a year: 'year' means show only the year.
  birth_date_precision text not null default 'day' check (birth_date_precision in ('day', 'month', 'year')),
  birth_place          text,
  is_deceased          boolean not null default false,
  death_date           date,
  death_date_precision text not null default 'day' check (death_date_precision in ('day', 'month', 'year')),
  burial_place         text,                                          -- memorial pages
  occupation           text,
  bio                  text check (char_length(bio) <= 10000),
  photo_media_id       uuid,
  created_by           uuid references auth.users (id) on delete set null default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, photo_media_id)
    references public.media (family_id, id) on delete set null (photo_media_id),
  check (death_date is null or is_deceased),
  check (death_date is null or birth_date is null or death_date >= birth_date)
);

create index persons_family_idx on public.persons (family_id);
-- "Birthdays today" and "On this day" lookups by month/day.
create index persons_birthday_idx on public.persons
  (family_id, extract(month from birth_date), extract(day from birth_date))
  where birth_date is not null;

create trigger persons_updated_at before update on public.persons
  for each row execute function public.set_updated_at();

create table public.family_members (
  family_id  uuid not null references public.families (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.family_role not null default 'member',
  person_id  uuid,                -- which person in the tree is this account
  invited_by uuid references auth.users (id) on delete set null,
  joined_at  timestamptz not null default now(),
  primary key (family_id, user_id),
  unique (family_id, person_id),
  -- Lets the app read members together with their names in one query.
  foreign key (user_id) references public.profiles (id) on delete cascade,
  foreign key (family_id, person_id)
    references public.persons (family_id, id) on delete set null (person_id)
);

create index family_members_user_idx on public.family_members (user_id);

-- ---------------------------------------------------------------------------
-- Relationships between persons. Two kinds are enough to draw any tree:
--   parent: person_a is a parent of person_b
--   spouse: person_a and person_b are (or were) married
-- Composite foreign keys make sure both persons belong to the same family.
-- ---------------------------------------------------------------------------

create table public.relationships (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families (id) on delete cascade,
  kind       text not null check (kind in ('parent', 'spouse')),
  person_a   uuid not null,
  person_b   uuid not null,
  start_date date,                -- wedding date for spouses
  end_date   date,                -- divorce, for spouses
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (person_a <> person_b),
  unique (kind, person_a, person_b),
  foreign key (family_id, person_a) references public.persons (family_id, id) on delete cascade,
  foreign key (family_id, person_b) references public.persons (family_id, id) on delete cascade
);

create index relationships_family_idx on public.relationships (family_id);
create index relationships_b_idx on public.relationships (person_b);

-- ---------------------------------------------------------------------------
-- Invite links
-- ---------------------------------------------------------------------------

create table public.family_invites (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families (id) on delete cascade,
  token      text not null unique default public.new_invite_token(),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz,         -- null = never expires
  max_uses   int check (max_uses > 0),
  use_count  int not null default 0,
  revoked_at timestamptz
);

create index family_invites_family_idx on public.family_invites (family_id);

-- ---------------------------------------------------------------------------
-- Membership checks used by RLS. SECURITY DEFINER so they can read
-- family_members without recursing into its own policies.
-- ---------------------------------------------------------------------------

create or replace function public.is_family_member(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = (select auth.uid())
  );
$$;

create or replace function public.is_family_admin(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = (select auth.uid())
      and role in ('owner', 'admin')
  );
$$;

create or replace function public.shares_family_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members me
    join public.family_members them on them.family_id = me.family_id
    where me.user_id = (select auth.uid()) and them.user_id = other
  );
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.families       enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.persons        enable row level security;
alter table public.relationships  enable row level security;
alter table public.media          enable row level security;

-- Visitors who are not signed in can read nothing directly.
revoke all on public.profiles, public.families, public.family_members,
  public.family_invites, public.persons, public.relationships, public.media
  from anon;

-- profiles: see yourself and people you share a family with; edit only yourself.
create policy "profiles: read own and relatives" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_family_with(id));
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- families: members read; admins rename; the owner deletes.
-- New families are created only through create_family().
create policy "families: members read" on public.families
  for select to authenticated using (public.is_family_member(id));
create policy "families: admins update" on public.families
  for update to authenticated
  using (public.is_family_admin(id)) with check (public.is_family_admin(id));
create policy "families: owner deletes" on public.families
  for delete to authenticated
  using (exists (select 1 from public.family_members m
                 where m.family_id = id and m.user_id = (select auth.uid()) and m.role = 'owner'));

-- family_members: members see each other. Joining happens only via
-- accept_invite(). You can leave; admins can remove anyone except the owner.
create policy "members: read own families" on public.family_members
  for select to authenticated using (public.is_family_member(family_id));
create policy "members: leave or be removed" on public.family_members
  for delete to authenticated
  using (
    role <> 'owner'
    and (user_id = (select auth.uid()) or public.is_family_admin(family_id))
  );

-- family_invites: members see the family's links; admins or the creator revoke.
create policy "invites: members read" on public.family_invites
  for select to authenticated using (public.is_family_member(family_id));
create policy "invites: revoke" on public.family_invites
  for update to authenticated
  using (created_by = (select auth.uid()) or public.is_family_admin(family_id))
  with check (public.is_family_member(family_id));

-- persons, relationships, media: the whole family builds the tree together.
create policy "persons: members read" on public.persons
  for select to authenticated using (public.is_family_member(family_id));
create policy "persons: members add" on public.persons
  for insert to authenticated with check (public.is_family_member(family_id));
create policy "persons: members edit" on public.persons
  for update to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "persons: admins or author delete" on public.persons
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (created_by = (select auth.uid()) and public.is_family_member(family_id)));

create policy "relationships: members read" on public.relationships
  for select to authenticated using (public.is_family_member(family_id));
create policy "relationships: members add" on public.relationships
  for insert to authenticated with check (public.is_family_member(family_id));
create policy "relationships: members edit" on public.relationships
  for update to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "relationships: members delete" on public.relationships
  for delete to authenticated using (public.is_family_member(family_id));

create policy "media: members read" on public.media
  for select to authenticated using (public.is_family_member(family_id));
create policy "media: members add" on public.media
  for insert to authenticated with check (public.is_family_member(family_id));
create policy "media: admins or uploader delete" on public.media
  for delete to authenticated
  using (public.is_family_admin(family_id)
         or (uploaded_by = (select auth.uid()) and public.is_family_member(family_id)));

-- ---------------------------------------------------------------------------
-- Functions the app calls (supabase.rpc). They check the caller themselves.
-- ---------------------------------------------------------------------------

-- Create a family, make the caller its owner, and add the caller as the
-- first person in the tree.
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
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  insert into public.families (name, created_by)
  values (btrim(family_name), uid)
  returning id into fid;

  select display_name into my_name from public.profiles where id = uid;
  if my_name is not null then
    insert into public.persons (family_id, first_name, created_by)
    values (fid, my_name, uid)
    returning id into pid;
  end if;

  insert into public.family_members (family_id, user_id, role, person_id)
  values (fid, uid, 'owner', pid);

  return fid;
end;
$$;

-- The family's current invite link: reuse the newest working one, or make one.
create or replace function public.get_or_create_invite(fid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  tok text;
begin
  if not public.is_family_member(fid) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;

  select token into tok
  from public.family_invites
  where family_id = fid
    and revoked_at is null
    and (expires_at is null or expires_at > now())
    and (max_uses is null or use_count < max_uses)
  order by created_at desc
  limit 1;

  if tok is null then
    insert into public.family_invites (family_id, created_by)
    values (fid, auth.uid())
    returning token into tok;
  end if;

  return tok;
end;
$$;

-- Admins: turn off every old link (e.g. it was shared by mistake) and make a new one.
create or replace function public.reset_invite(fid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  tok text;
begin
  if not public.is_family_admin(fid) then
    raise exception 'only family admins can reset the link' using errcode = '42501';
  end if;

  update public.family_invites set revoked_at = now()
  where family_id = fid and revoked_at is null;

  insert into public.family_invites (family_id, created_by)
  values (fid, auth.uid())
  returning token into tok;

  return tok;
end;
$$;

-- What the invite page shows before joining. Works for visitors who have not
-- signed in yet, and reveals only the family name and who invited them.
create or replace function public.get_invite(invite_token text)
returns table (
  family_id      uuid,
  family_name    text,
  inviter_name   text,
  member_count   int,
  is_valid       boolean,
  already_member boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    f.id,
    f.name,
    p.display_name,
    (select count(*)::int from public.family_members m where m.family_id = f.id),
    (i.revoked_at is null
      and (i.expires_at is null or i.expires_at > now())
      and (i.max_uses is null or i.use_count < i.max_uses)),
    exists (select 1 from public.family_members m
            where m.family_id = f.id and m.user_id = auth.uid())
  from public.family_invites i
  join public.families f on f.id = i.family_id
  left join public.profiles p on p.id = i.created_by
  where i.token = invite_token;
$$;

-- Join the family behind an invite link. Safe to call twice.
create or replace function public.accept_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  inv public.family_invites%rowtype;
  joined int;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into inv from public.family_invites where token = invite_token for update;

  if not found
     or inv.revoked_at is not null
     or (inv.expires_at is not null and inv.expires_at <= now())
     or (inv.max_uses is not null and inv.use_count >= inv.max_uses) then
    raise exception 'invite link is not valid' using errcode = 'P0002';
  end if;

  insert into public.family_members (family_id, user_id, role, invited_by)
  values (inv.family_id, uid, 'member', inv.created_by)
  on conflict (family_id, user_id) do nothing;

  get diagnostics joined = row_count;
  if joined > 0 then
    update public.family_invites set use_count = use_count + 1 where id = inv.id;
  end if;

  return inv.family_id;
end;
$$;

-- Only signed-in users may call the functions, except get_invite.
revoke execute on function
  public.create_family(text),
  public.get_or_create_invite(uuid),
  public.reset_invite(uuid),
  public.accept_invite(text),
  public.get_invite(text),
  public.is_family_member(uuid),
  public.is_family_admin(uuid),
  public.shares_family_with(uuid),
  public.new_invite_token(),
  public.handle_new_user()
  from public, anon;

grant execute on function
  public.create_family(text),
  public.get_or_create_invite(uuid),
  public.reset_invite(uuid),
  public.accept_invite(text),
  public.get_invite(text),
  public.is_family_member(uuid),
  public.is_family_admin(uuid),
  public.shares_family_with(uuid)
  to authenticated;

grant execute on function public.get_invite(text) to anon;
