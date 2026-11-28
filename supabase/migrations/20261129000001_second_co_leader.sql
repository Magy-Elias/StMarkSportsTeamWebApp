-- A second co-leader per event day.
--   day_plans[i] = { leader_id, co_leader_id, co_leader2_id,
--                    leader, co_leader, co_leader2, games: [...] }
-- The second co-leader can change that day's games too, like the first.

-- Admin only: set a day's leader and co-leaders (team members, or null).
drop function if exists public.assign_day_leaders(uuid, int, uuid, uuid);
drop function if exists public.assign_day_leaders(uuid, int, uuid, uuid, uuid);
create function public.assign_day_leaders(
  p_event_id uuid,
  p_day int,
  p_leader uuid,
  p_co_leader uuid,
  p_co_leader2 uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  plans jsonb;
  leader_name text;
  co_leader_name text;
  co_leader2_name text;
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
  if p_co_leader2 is not null then
    select full_name into co_leader2_name from public.users where id = p_co_leader2;
    if not found then raise exception 'The second co-leader must be on the team list'; end if;
  end if;

  plans := public.event_day_plans(p_event_id, p_day);
  plans := jsonb_set(
    plans,
    array[p_day::text],
    (plans -> p_day) || jsonb_build_object(
      'leader_id', p_leader,
      'co_leader_id', p_co_leader,
      'co_leader2_id', p_co_leader2,
      'leader', leader_name,
      'co_leader', co_leader_name,
      'co_leader2', co_leader2_name
    )
  );
  update public.events
  set day_plans = plans, leader = null, co_leader = null, games = '[]'::jsonb
  where id = p_event_id;
end $$;

-- The admin, or that day's leader / co-leaders: replace the day's games.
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
  plan := plans -> p_day;
  if not (
    public.is_admin()
    or (me is not null and me in (plan ->> 'leader_id', plan ->> 'co_leader_id', plan ->> 'co_leader2_id'))
  ) then
    raise exception 'Only the admin or this day''s leader / co-leaders can change its games' using errcode = '42501';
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

revoke all on function public.assign_day_leaders(uuid, int, uuid, uuid, uuid) from public, anon;
grant execute on function public.assign_day_leaders(uuid, int, uuid, uuid, uuid) to authenticated;
