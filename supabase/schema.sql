-- =========================================================
--  GPA Calculator — Supabase schema
--  Run once from: Supabase → SQL Editor → New query (safe to re-run).
--  Tables are prefixed gpa_ so the same Supabase project can host other sites.
-- =========================================================

-- ---------- universities (read by everyone, written by admins) ----------
create table if not exists public.gpa_universities (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (char_length(btrim(code)) between 1 and 20),
  name_en    text not null check (char_length(btrim(name_en)) between 1 and 120),
  name_ar    text not null check (char_length(btrim(name_ar)) between 1 and 120),
  created_at timestamptz not null default now()
);

-- ---------- profiles: admin flag ----------
create table if not exists public.gpa_profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  is_admin   boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- ready-made courses with their grade distribution ----------
-- distribution: the same JSON the Syllabus box takes (components, letter, pastTerms ...)
create table if not exists public.gpa_courses (
  id            uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.gpa_universities (id) on delete cascade,
  code          text not null check (char_length(btrim(code)) between 1 and 30),
  term          text not null default '' check (char_length(term) <= 20),
  name          text not null default '' check (char_length(name) <= 160),
  credits       numeric check (credits is null or (credits >= 0 and credits <= 30)),
  distribution  jsonb not null check (jsonb_typeof(distribution) = 'object'),
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null,
  unique (university_id, code, term)
);
create index if not exists gpa_courses_university_idx on public.gpa_courses (university_id);

-- ---------- each student's saved data (terms, courses, grades, settings) ----------
create table if not exists public.gpa_user_state (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  state      jsonb not null check (jsonb_typeof(state) = 'object'),
  updated_at timestamptz not null default now()
);

-- =========================================================
--  helpers
-- =========================================================

-- Is the current user an admin? (security definer avoids recursion in gpa_profiles policies)
create or replace function public.gpa_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.gpa_profiles p where p.id = auth.uid()), false);
$$;

-- Create a profile for every new user
create or replace function public.gpa_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.gpa_profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists gpa_on_auth_user_created on auth.users;
create trigger gpa_on_auth_user_created
  after insert on auth.users
  for each row execute function public.gpa_handle_new_user();

-- Users who signed up before this schema existed get a profile too
insert into public.gpa_profiles (id) select id from auth.users on conflict (id) do nothing;

-- Students may not make themselves admins
create or replace function public.gpa_protect_admin_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Site users (anon/authenticated roles) need to be admins; the SQL Editor (database owner) is allowed.
  if new.is_admin is distinct from old.is_admin
     and current_user in ('anon', 'authenticated') and not public.gpa_is_admin() then
    raise exception 'only admins can change is_admin';
  end if;
  return new;
end;
$$;

drop trigger if exists gpa_protect_admin_flag on public.gpa_profiles;
create trigger gpa_protect_admin_flag
  before update on public.gpa_profiles
  for each row execute function public.gpa_protect_admin_flag();

-- Stamp who changed a course and when
create or replace function public.gpa_touch_course()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists gpa_touch_course on public.gpa_courses;
create trigger gpa_touch_course
  before insert or update on public.gpa_courses
  for each row execute function public.gpa_touch_course();

-- =========================================================
--  Row Level Security
-- =========================================================
alter table public.gpa_universities enable row level security;
alter table public.gpa_profiles     enable row level security;
alter table public.gpa_courses      enable row level security;
alter table public.gpa_user_state   enable row level security;

drop policy if exists "gpa universities: read" on public.gpa_universities;
create policy "gpa universities: read" on public.gpa_universities
  for select to anon, authenticated using (true);
drop policy if exists "gpa universities: admin write" on public.gpa_universities;
create policy "gpa universities: admin write" on public.gpa_universities
  for all to authenticated using ((select public.gpa_is_admin())) with check ((select public.gpa_is_admin()));

drop policy if exists "gpa courses: read" on public.gpa_courses;
create policy "gpa courses: read" on public.gpa_courses
  for select to anon, authenticated using (true);
drop policy if exists "gpa courses: admin write" on public.gpa_courses;
create policy "gpa courses: admin write" on public.gpa_courses
  for all to authenticated using ((select public.gpa_is_admin())) with check ((select public.gpa_is_admin()));

drop policy if exists "gpa profiles: read own" on public.gpa_profiles;
create policy "gpa profiles: read own" on public.gpa_profiles
  for select to authenticated using (id = (select auth.uid()));
drop policy if exists "gpa profiles: insert own" on public.gpa_profiles;
create policy "gpa profiles: insert own" on public.gpa_profiles
  for insert to authenticated with check (id = (select auth.uid()) and not is_admin);
drop policy if exists "gpa profiles: update own" on public.gpa_profiles;
create policy "gpa profiles: update own" on public.gpa_profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "gpa state: own only" on public.gpa_user_state;
create policy "gpa state: own only" on public.gpa_user_state
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.gpa_universities, public.gpa_courses to anon, authenticated;
grant insert, update, delete on public.gpa_universities, public.gpa_courses to authenticated;
grant select, insert, update on public.gpa_profiles to authenticated;
grant select, insert, update, delete on public.gpa_user_state to authenticated;

-- =========================================================
--  Make yourself an admin (after signing up on the site):
--    update public.gpa_profiles set is_admin = true
--    where id = (select id from auth.users where email = 'you@example.com');
--  This runs in the SQL Editor as the database owner, so the admin-flag guard lets it through.
-- =========================================================
