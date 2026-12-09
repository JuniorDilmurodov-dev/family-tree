-- Moments get an optional title ("Navruz 2025") next to the description (note).
-- Safe to run more than once.

alter table public.moments
  add column if not exists title text;

alter table public.moments drop constraint if exists moments_title_length;
alter table public.moments
  add constraint moments_title_length check (char_length(title) <= 120);
