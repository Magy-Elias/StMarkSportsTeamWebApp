-- Games can have an attached PDF and a link to an image or video.
-- Each game in day_plans[i].games is now:
--   { leader, name, description, tools,
--     pdf_url,   -- public link to the PDF in the game-files bucket
--     pdf_name,  -- the file's original name, shown on the card
--     media_url  -- link to an image or video (e.g. YouTube, Google Drive) }
-- All optional. Links must start with http:// or https://; anything else is
-- dropped. The PDF itself is stored by 20261206000001_game_files_bucket.sql.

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

  -- Keep only the game fields, as text; links only if they are web links.
  -- The four text fields are always there (null when empty); the links only when set.
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'leader', nullif(trim(g ->> 'leader'), ''),
             'name', nullif(trim(g ->> 'name'), ''),
             'description', nullif(trim(g ->> 'description'), ''),
             'tools', nullif(trim(g ->> 'tools'), '')
           ) || jsonb_strip_nulls(jsonb_build_object(
             'pdf_url', case when trim(g ->> 'pdf_url') ~* '^https?://\S+$' then trim(g ->> 'pdf_url') end,
             'pdf_name', case when trim(g ->> 'pdf_url') ~* '^https?://\S+$' then nullif(trim(g ->> 'pdf_name'), '') end,
             'media_url', case when trim(g ->> 'media_url') ~* '^https?://\S+$' then trim(g ->> 'media_url') end
           ))
           order by n), '[]'::jsonb)
  into clean_games
  from jsonb_array_elements(p_games) with ordinality as t(g, n)
  where jsonb_typeof(g) = 'object';

  plans := jsonb_set(plans, array[p_day::text], plan || jsonb_build_object('games', clean_games));
  update public.events
  set day_plans = plans, leader = null, co_leader = null, games = '[]'::jsonb
  where id = p_event_id;
end $$;
