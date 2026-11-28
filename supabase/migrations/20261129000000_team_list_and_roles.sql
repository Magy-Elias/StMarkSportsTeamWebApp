-- Roles, with a team list the admin fills in.
--
-- public.users is the team list: add a row (full name + email) in the Supabase
-- Table Editor for each person who may use the website.
--   role 'admin' | 'user'   admin can do everything; user can view every page
--                           and change games only on the days they lead.
-- one.99.stmark@gmail.com is the admin.
--
-- Logging in (app/login): the person types their email.
--   • not in public.users          → "not on the team list"
--   • in the list, no account yet  → they set a password once and are signed in
--   • already has a password       → normal sign in
--
-- Events:
--   • team members can read events
--   • only the admin can approve / decline / edit / delete events and assign
--     each day's leader and co-leader (assign_day_leaders)
--   • a day's leader and co-leader can change that day's games only
--     (save_day_games)
--   • anyone (even logged out) can still submit Event Registration (pending)

-- ---------------------------------------------------------------------------
-- 0. Clean up an earlier version of this migration (sign-up approval with a
--    profiles table), in case it was run.
-- ---------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop table if exists public.profiles cascade;

-- ---------------------------------------------------------------------------
-- 1. The team list
-- ---------------------------------------------------------------------------
create table if not exists public.users (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null,
  email      text not null,
  role       text not null default 'user' check (role in ('admin', 'user')),
  created_at timestamptz not null default now()
);

create unique index if not exists users_email_key on public.users (lower(email));

-- Emails are stored trimmed and lowercase, however they're typed in.
create or replace function public.users_normalize_email()
returns trigger
language plpgsql
as $$
begin
  new.email := lower(trim(new.email));
  return new;
end $$;

drop trigger if exists users_normalize_email on public.users;
create trigger users_normalize_email
  before insert or update of email on public.users
  for each row execute function public.users_normalize_email();

alter table public.users enable row level security;

-- The admin, plus everyone who already has an account (so nobody is locked out).
-- Remove rows in the Table Editor for anyone who shouldn't have access.
insert into public.users (full_name, email, role)
values ('ONE99 Admin', 'one.99.stmark@gmail.com', 'admin')
on conflict (lower(email)) do update set role = 'admin';

insert into public.users (full_name, email, role)
select coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(u.email, '@', 1)), u.email, 'user'
from auth.users u
where u.email is not null
on conflict (lower(email)) do nothing;

-- Helpers for the rules below. SECURITY DEFINER so they can read the team list
-- without going through its own rules.
create or replace function public.my_member_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.users where email = lower(auth.jwt() ->> 'email');
$$;

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_member_id() is not null;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.users where email = lower(auth.jwt() ->> 'email') and role = 'admin');
$$;

-- Team members can see the team list (names for leaders); only the admin can
-- change it from the website. (The Supabase Table Editor can always change it.)
drop policy if exists "Members read the team list" on public.users;
create policy "Members read the team list"
  on public.users for select
  to authenticated
  using (public.is_member());

drop policy if exists "Admin manages the team list" on public.users;
create policy "Admin manages the team list"
  on public.users for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Login page: what to show for an email (works before logging in).
--   'not_member'   not on the team list
--   'set_password' on the list, no account yet → set a password
--   'password'     has an account with a password → sign in
--   'no_password'  has an account without a password (ask the admin)
create or replace function public.login_email_status(p_email text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e text := lower(trim(p_email));
  account record;
begin
  if not exists (select 1 from public.users where email = e) then
    return 'not_member';
  end if;
  select encrypted_password into account from auth.users where lower(email) = e limit 1;
  if not found then
    return 'set_password';
  end if;
  if account.encrypted_password is null or account.encrypted_password = '' then
    return 'no_password';
  end if;
  return 'password';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Events rules
-- ---------------------------------------------------------------------------
drop policy if exists "Members can read events"   on public.events;
drop policy if exists "Members can insert events" on public.events;
drop policy if exists "Members can update events" on public.events;
drop policy if exists "Members can delete events" on public.events;
drop policy if exists "Visitors can submit pending events" on public.events;
drop policy if exists "Approved accounts read events" on public.events;
drop policy if exists "Team members read events" on public.events;
drop policy if exists "Admin adds any event" on public.events;
drop policy if exists "Anyone submits pending events" on public.events;
drop policy if exists "Admin updates events" on public.events;
drop policy if exists "Admin deletes events" on public.events;

create policy "Team members read events"
  on public.events for select
  to authenticated
  using (public.is_member());

create policy "Admin adds any event"
  on public.events for insert
  to authenticated
  with check (public.is_admin());

-- Event Registration: a new pending event with no games plan.
create policy "Anyone submits pending events"
  on public.events for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and leader is null
    and co_leader is null
    and games = '[]'::jsonb
    and day_plans = '[]'::jsonb
    and day_details is null
  );

create policy "Admin updates events"
  on public.events for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admin deletes events"
  on public.events for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. Games plan per day
--    day_plans[i] = { leader_id, co_leader_id, leader, co_leader, games: [...] }
--    leader_id / co_leader_id are public.users ids.
-- ---------------------------------------------------------------------------

-- The event's plans, padded so day p_day exists. Older events kept one plan in
-- leader / co_leader / games; that becomes Day 1.
create or replace function public.event_day_plans(p_event_id uuid, p_day int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e record;
  plans jsonb;
begin
  if p_day is null or p_day < 0 or p_day > 30 then
    raise exception 'Invalid day';
  end if;
  select day_plans, leader, co_leader, games into e from public.events where id = p_event_id for update;
  if not found then
    raise exception 'Event not found';
  end if;
  plans := coalesce(e.day_plans, '[]'::jsonb);
  if jsonb_array_length(plans) = 0
     and (e.leader is not null or e.co_leader is not null or jsonb_array_length(coalesce(e.games, '[]'::jsonb)) > 0) then
    plans := jsonb_build_array(jsonb_build_object('leader', e.leader, 'co_leader', e.co_leader, 'games', coalesce(e.games, '[]'::jsonb)));
  end if;
  while jsonb_array_length(plans) <= p_day loop
    plans := plans || jsonb_build_array(jsonb_build_object('games', '[]'::jsonb));
  end loop;
  return plans;
end $$;

-- Admin only: set a day's leader and co-leader (team members, or null).
drop function if exists public.assign_day_leaders(uuid, int, uuid, uuid);
create function public.assign_day_leaders(p_event_id uuid, p_day int, p_leader uuid, p_co_leader uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  plans jsonb;
  leader_name text;
  co_leader_name text;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can assign leaders' using errcode = '42501';
  end if;
  if p_leader is not null then
    select full_name into leader_name from public.users where id = p_leader;
    if not found then raise exception 'The leader must be on the team list'; end if;
  end if;
  if p_co_leader is not null then
    select full_name into co_leader_name from public.users where id = p_co_leader;
    if not found then raise exception 'The co-leader must be on the team list'; end if;
  end if;

  plans := public.event_day_plans(p_event_id, p_day);
  plans := jsonb_set(
    plans,
    array[p_day::text],
    (plans -> p_day) || jsonb_build_object(
      'leader_id', p_leader,
      'co_leader_id', p_co_leader,
      'leader', leader_name,
      'co_leader', co_leader_name
    )
  );
  update public.events
  set day_plans = plans, leader = null, co_leader = null, games = '[]'::jsonb
  where id = p_event_id;
end $$;

-- The admin, or that day's leader / co-leader: replace the day's games.
drop function if exists public.save_day_games(uuid, int, jsonb);
create function public.save_day_games(p_event_id uuid, p_day int, p_games jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  plans jsonb;
  plan jsonb;
  me text := public.my_member_id()::text;
  clean_games jsonb;
begin
  if p_games is null or jsonb_typeof(p_games) <> 'array' then
    raise exception 'games must be a list';
  end if;

  plans := public.event_day_plans(p_event_id, p_day);
  plan := plans -> p_day;
  if not (
    public.is_admin()
    or (me is not null and (plan ->> 'leader_id' = me or plan ->> 'co_leader_id' = me))
  ) then
    raise exception 'Only the admin or this day''s leader / co-leader can change its games' using errcode = '42501';
  end if;

  -- Keep only the game fields, as text.
  select coalesce(jsonb_agg(jsonb_build_object(
           'leader', nullif(trim(g ->> 'leader'), ''),
           'name', nullif(trim(g ->> 'name'), ''),
           'description', nullif(trim(g ->> 'description'), ''),
           'tools', nullif(trim(g ->> 'tools'), '')
         )), '[]'::jsonb)
  into clean_games
  from jsonb_array_elements(p_games) g
  where jsonb_typeof(g) = 'object';

  plans := jsonb_set(plans, array[p_day::text], plan || jsonb_build_object('games', clean_games));
  update public.events
  set day_plans = plans, leader = null, co_leader = null, games = '[]'::jsonb
  where id = p_event_id;
end $$;

revoke all on function public.event_day_plans(uuid, int) from public, anon, authenticated;
revoke all on function public.assign_day_leaders(uuid, int, uuid, uuid) from public, anon;
revoke all on function public.save_day_games(uuid, int, jsonb) from public, anon;
grant execute on function public.assign_day_leaders(uuid, int, uuid, uuid) to authenticated;
grant execute on function public.save_day_games(uuid, int, jsonb) to authenticated;
grant execute on function public.login_email_status(text) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_member() to authenticated;
grant execute on function public.my_member_id() to authenticated;
