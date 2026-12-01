-- Each sub event now has exactly one leader, and any number of co-leaders
-- (was 1–2 leaders and up to 2 co-leaders).
--
-- Saved plans are not changed: a sub event that already has 2 leaders keeps
-- them (both can still edit its games) until the admin / conference leader
-- saves its leaders again, which then needs exactly one.

create or replace function public.assign_day_leaders(p_event_id uuid, p_day int, p_leaders uuid[], p_co_leaders uuid[])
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
  if cardinality(leaders) <> 1 then
    raise exception 'Choose one leader';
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

comment on function public.assign_day_leaders(uuid, int, uuid[], uuid[]) is
  'Admin or conference leader: set a sub event''s one leader and its co-leaders (any number).';
