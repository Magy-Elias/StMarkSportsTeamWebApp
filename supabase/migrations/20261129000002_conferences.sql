-- Event categories and conferences.
--
-- • events.category: 'one_day' (default) or 'conference'. The admin sets it on
--   the event's Edit page.
-- • public.conferences: a name, a start and end date, and one conference leader
--   (from the team list). Every 'conference' event with a date in that range
--   belongs to the conference.
-- • The conference leader can assign the leaders / co-leaders and change the
--   games of every event in their conference (like the admin).
-- • Each event day now has 1–2 leaders (at least one) and up to 2 co-leaders:
--     day_plans[i] = { leader_ids: [...], co_leader_ids: [...],
--                      leaders: [names], co_leaders: [names], games: [...] }
--   (ids are public.users ids; names are kept for display). Existing plans are
--   converted below.

-- ---------------------------------------------------------------------------
-- 1. Category
-- ---------------------------------------------------------------------------
alter table public.events
  add column if not exists category text not null default 'one_day';

alter table public.events drop constraint if exists events_category_check;
alter table public.events
  add constraint events_category_check check (category in ('one_day', 'conference'));

-- Event Registration (anyone): still a new pending One-day event, no games plan.
drop policy if exists "Anyone submits pending events" on public.events;
create policy "Anyone submits pending events"
  on public.events for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and category = 'one_day'
    and leader is null
    and co_leader is null
    and games = '[]'::jsonb
    and day_plans = '[]'::jsonb
    and day_details is null
  );

-- ---------------------------------------------------------------------------
-- 2. Conferences
-- ---------------------------------------------------------------------------
create table if not exists public.conferences (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  start_date date not null,
  end_date   date not null,
  leader_id  uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint conferences_dates_check check (end_date >= start_date)
);

alter table public.conferences enable row level security;

drop policy if exists "Members read conferences" on public.conferences;
create policy "Members read conferences"
  on public.conferences for select
  to authenticated
  using (public.is_member());

drop policy if exists "Admin manages conferences" on public.conferences;
create policy "Admin manages conferences"
  on public.conferences for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- All dates of an event: its main date and every schedule day.
create or replace function public.event_dates(p_event_id uuid)
returns setof date
language sql
stable
security definer
set search_path = public
as $$
  select e.event_date from public.events e where e.id = p_event_id
  union
  select (s ->> 'date')::date
  from public.events e, jsonb_array_elements(e.schedule) s
  where e.id = p_event_id and jsonb_typeof(e.schedule) = 'array' and (s ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$';
$$;

-- Whether the logged-in member leads a conference this event belongs to.
create or replace function public.is_conference_leader_of(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.events e
    join public.conferences c on c.leader_id = public.my_member_id()
    where e.id = p_event_id
      and e.category = 'conference'
      and exists (select 1 from public.event_dates(e.id) d where d between c.start_date and c.end_date)
  );
$$;

-- Admin, or the leader of the event's conference: can assign leaders and
-- change games on every day of the event.
create or replace function public.can_manage_event(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or public.is_conference_leader_of(p_event_id);
$$;

-- ---------------------------------------------------------------------------
-- 3. Leaders as lists (1–2 leaders, up to 2 co-leaders per day)
-- ---------------------------------------------------------------------------
create or replace function public.plan_to_lists(p jsonb)
returns jsonb
language sql
immutable
as $$
  select (p - 'leader_id' - 'co_leader_id' - 'co_leader2_id' - 'leader' - 'co_leader' - 'co_leader2')
    || jsonb_build_object(
      'leader_ids', coalesce(p -> 'leader_ids', (
        select coalesce(jsonb_agg(v), '[]'::jsonb)
        from jsonb_array_elements(jsonb_build_array(p -> 'leader_id')) v
        where v is not null and v <> 'null'::jsonb
      )),
      'co_leader_ids', coalesce(p -> 'co_leader_ids', (
        select coalesce(jsonb_agg(v), '[]'::jsonb)
        from jsonb_array_elements(jsonb_build_array(p -> 'co_leader_id', p -> 'co_leader2_id')) v
        where v is not null and v <> 'null'::jsonb
      )),
      'leaders', coalesce(p -> 'leaders', (
        select coalesce(jsonb_agg(v), '[]'::jsonb)
        from jsonb_array_elements(jsonb_build_array(p -> 'leader')) v
        where v is not null and v <> 'null'::jsonb and v <> '""'::jsonb
      )),
      'co_leaders', coalesce(p -> 'co_leaders', (
        select coalesce(jsonb_agg(v), '[]'::jsonb)
        from jsonb_array_elements(jsonb_build_array(p -> 'co_leader', p -> 'co_leader2')) v
        where v is not null and v <> 'null'::jsonb and v <> '""'::jsonb
      ))
    );
$$;

update public.events e
set day_plans = (
  select coalesce(jsonb_agg(public.plan_to_lists(t.p) order by t.ord), '[]'::jsonb)
  from jsonb_array_elements(e.day_plans) with ordinality as t(p, ord)
)
where jsonb_typeof(e.day_plans) = 'array' and jsonb_array_length(e.day_plans) > 0;

-- Plans padded to a day (older events: one plan in leader / co_leader / games
-- becomes Day 1).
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
    plans := jsonb_build_array(public.plan_to_lists(
      jsonb_build_object('leader', e.leader, 'co_leader', e.co_leader, 'games', coalesce(e.games, '[]'::jsonb))
    ));
  end if;
  while jsonb_array_length(plans) <= p_day loop
    plans := plans || jsonb_build_array(public.plan_to_lists(jsonb_build_object('games', '[]'::jsonb)));
  end loop;
  return plans;
end $$;

-- Admin or conference leader: set a day's leaders (1–2) and co-leaders (0–2).
drop function if exists public.assign_day_leaders(uuid, int, uuid, uuid);
drop function if exists public.assign_day_leaders(uuid, int, uuid, uuid, uuid);
drop function if exists public.assign_day_leaders(uuid, int, uuid[], uuid[]);
create function public.assign_day_leaders(p_event_id uuid, p_day int, p_leaders uuid[], p_co_leaders uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  plans jsonb;
  leader_names jsonb;
  co_leader_names jsonb;
  leaders uuid[] := coalesce(p_leaders, '{}');
  co_leaders uuid[] := coalesce(p_co_leaders, '{}');
  everyone uuid[] := coalesce(p_leaders, '{}') || coalesce(p_co_leaders, '{}');
begin
  if not public.can_manage_event(p_event_id) then
    raise exception 'Only the admin or the conference leader can assign leaders' using errcode = '42501';
  end if;
  if cardinality(leaders) not between 1 and 2 then
    raise exception 'Choose 1 or 2 leaders';
  end if;
  if cardinality(co_leaders) > 2 then
    raise exception 'Choose at most 2 co-leaders';
  end if;
  if array_position(everyone, null) is not null
     or (select count(distinct x) from unnest(everyone) x) <> cardinality(everyone) then
    raise exception 'Each person can only be chosen once';
  end if;
  if (select count(*) from public.users where id = any(everyone)) <> cardinality(everyone) then
    raise exception 'Leaders and co-leaders must be on the team list';
  end if;

  select coalesce(jsonb_agg(full_name order by array_position(leaders, id)), '[]'::jsonb) into leader_names
  from public.users where id = any(leaders);
  select coalesce(jsonb_agg(full_name order by array_position(co_leaders, id)), '[]'::jsonb) into co_leader_names
  from public.users where id = any(co_leaders);

  plans := public.event_day_plans(p_event_id, p_day);
  plans := jsonb_set(
    plans,
    array[p_day::text],
    public.plan_to_lists(plans -> p_day) || jsonb_build_object(
      'leader_ids', to_jsonb(leaders),
      'co_leader_ids', to_jsonb(co_leaders),
      'leaders', leader_names,
      'co_leaders', co_leader_names
    )
  );
  update public.events
  set day_plans = plans, leader = null, co_leader = null, games = '[]'::jsonb
  where id = p_event_id;
end $$;

-- Admin, conference leader, or one of the day's leaders / co-leaders:
-- replace the day's games.
create or replace function public.save_day_games(p_event_id uuid, p_day int, p_games jsonb)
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
  plan := public.plan_to_lists(plans -> p_day);
  if not (
    public.can_manage_event(p_event_id)
    or (me is not null and (plan -> 'leader_ids' ? me or plan -> 'co_leader_ids' ? me))
  ) then
    raise exception 'Only the admin, the conference leader or this day''s leaders / co-leaders can change its games'
      using errcode = '42501';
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

revoke all on function public.plan_to_lists(jsonb) from public, anon, authenticated;
revoke all on function public.event_day_plans(uuid, int) from public, anon, authenticated;
revoke all on function public.event_dates(uuid) from public, anon;
revoke all on function public.is_conference_leader_of(uuid) from public, anon;
revoke all on function public.can_manage_event(uuid) from public, anon;
revoke all on function public.assign_day_leaders(uuid, int, uuid[], uuid[]) from public, anon;
grant execute on function public.event_dates(uuid) to authenticated;
grant execute on function public.is_conference_leader_of(uuid) to authenticated;
grant execute on function public.can_manage_event(uuid) to authenticated;
grant execute on function public.assign_day_leaders(uuid, int, uuid[], uuid[]) to authenticated;
