-- "Done" checkmark on games (Event Management).
--
-- • One person, the games reviewer, can mark a game done (or not done). Their
--   email is the app setting `games_email` (also where the "games changed"
--   emails go). They must be on the team list to sign in. Set it with:
--     update public.app_settings set value = 'name@example.com' where key = 'games_email';
-- • Everyone else sees the mark but can't change it.
-- • A done game can't be edited or deleted by anyone (save_day_games keeps
--   its saved version; a trigger blocks any other change). The reviewer can
--   un-mark it first if it really needs changing.
-- • Every game now has an `id` (uuid text) so the mark always stays on the
--   right game. Done games also have done: true, done_at and done_by (email).

-- ---------------------------------------------------------------------------
-- 1. App settings (read only through the functions below)
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  key   text primary key,
  value text
);
alter table public.app_settings enable row level security;
-- No policies: the browser can't read or change settings directly.
insert into public.app_settings (key, value) values ('games_email', null) on conflict (key) do nothing;

create or replace function public.is_games_reviewer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_settings
    where key = 'games_email'
      and nullif(trim(value), '') is not null
      and lower(trim(value)) = lower(auth.jwt() ->> 'email')
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Game ids
-- ---------------------------------------------------------------------------
create or replace function public.is_game_id(v text)
returns boolean
language sql
immutable
as $$
  select coalesce(v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', false);
$$;

-- A games list where every game has an id (new ones get a random one).
create or replace function public.with_game_ids(games jsonb)
returns jsonb
language sql
volatile
as $$
  select coalesce(jsonb_agg(
           case
             when jsonb_typeof(g) = 'object' and not public.is_game_id(g ->> 'id')
               then g || jsonb_build_object('id', gen_random_uuid()::text)
             else g
           end
           order by n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(games) = 'array' then games else '[]'::jsonb end)
       with ordinality as t(g, n);
$$;

update public.events e
set day_plans = (
  select jsonb_agg(
           case when jsonb_typeof(p) = 'object' and jsonb_typeof(p -> 'games') = 'array'
             then jsonb_set(p, '{games}', public.with_game_ids(p -> 'games'))
             else p
           end
           order by n)
  from jsonb_array_elements(e.day_plans) with ordinality as t(p, n)
)
where jsonb_typeof(e.day_plans) = 'array' and jsonb_array_length(e.day_plans) > 0;

-- Older events that still keep one plan in `games`.
update public.events
set games = public.with_game_ids(games)
where jsonb_typeof(games) = 'array' and jsonb_array_length(games) > 0;

-- ---------------------------------------------------------------------------
-- 3. Saving games keeps ids and done games
-- ---------------------------------------------------------------------------
-- One game from the form, cleaned (same rules as 20261206000000): the four
-- text fields always present (null when empty); links only if web links.
create or replace function public.clean_game(g jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
           'leader', nullif(trim(g ->> 'leader'), ''),
           'name', nullif(trim(g ->> 'name'), ''),
           'description', nullif(trim(g ->> 'description'), ''),
           'tools', nullif(trim(g ->> 'tools'), '')
         ) || jsonb_strip_nulls(jsonb_build_object(
           'pdf_url', case when trim(g ->> 'pdf_url') ~* '^https?://\S+$' then trim(g ->> 'pdf_url') end,
           'pdf_name', case when trim(g ->> 'pdf_url') ~* '^https?://\S+$' then nullif(trim(g ->> 'pdf_name'), '') end,
           'media_url', case when trim(g ->> 'media_url') ~* '^https?://\S+$' then trim(g ->> 'media_url') end
         ));
$$;

-- Now returns the saved games (with their ids), so the page knows them.
drop function if exists public.save_day_games(uuid, int, jsonb);
create function public.save_day_games(p_event_id uuid, p_day int, p_games jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  plans jsonb;
  plan jsonb;
  old_games jsonb;
  me text := public.my_member_id()::text;
  clean_games jsonb;
  lost text;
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
  old_games := case when jsonb_typeof(plan -> 'games') = 'array' then plan -> 'games' else '[]'::jsonb end;

  -- A done game can't be deleted.
  select coalesce(o ->> 'name', 'Game') into lost
  from jsonb_array_elements(old_games) o
  where jsonb_typeof(o) = 'object' and o ->> 'done' = 'true'
    and not exists (
      select 1 from jsonb_array_elements(p_games) g
      where jsonb_typeof(g) = 'object' and g ->> 'id' = o ->> 'id'
    )
  limit 1;
  if lost is not null then
    raise exception 'Game "%" is marked done and can''t be deleted', lost;
  end if;

  -- Each game keeps its id if it's one of this sub event's saved games (first
  -- use only); otherwise it gets a new one. Done games stay as they were saved.
  with incoming as (
    select g, n from jsonb_array_elements(p_games) with ordinality as t(g, n)
    where jsonb_typeof(g) = 'object'
  ),
  matched as (
    select i.g, i.n,
      (select o from jsonb_array_elements(old_games) o
        where jsonb_typeof(o) = 'object' and public.is_game_id(o ->> 'id') and o ->> 'id' = i.g ->> 'id'
        limit 1) as o,
      i.n = (select min(i2.n) from incoming i2 where i2.g ->> 'id' = i.g ->> 'id') as first_use
    from incoming i
  )
  select coalesce(jsonb_agg(
           case
             when m.o is not null and m.first_use and m.o ->> 'done' = 'true' then m.o
             else public.clean_game(m.g) || jsonb_build_object(
               'id', case when m.o is not null and m.first_use then m.o ->> 'id' else gen_random_uuid()::text end)
           end
           order by m.n), '[]'::jsonb)
  into clean_games
  from matched m;

  plans := jsonb_set(plans, array[p_day::text], plan || jsonb_build_object('games', clean_games));
  update public.events
  set day_plans = plans, leader = null, co_leader = null, games = '[]'::jsonb
  where id = p_event_id;
  return clean_games;
end $$;

revoke all on function public.save_day_games(uuid, int, jsonb) from public, anon;
grant execute on function public.save_day_games(uuid, int, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Mark a game done / not done (games reviewer only)
-- ---------------------------------------------------------------------------
create or replace function public.set_game_done(p_event_id uuid, p_day int, p_game_id text, p_done boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  plans jsonb;
  games jsonb;
  updated jsonb;
begin
  if not public.is_games_reviewer() then
    raise exception 'Only the games reviewer can mark games as done' using errcode = '42501';
  end if;
  plans := public.event_day_plans(p_event_id, p_day);
  games := case when jsonb_typeof(plans -> p_day -> 'games') = 'array' then plans -> p_day -> 'games' else '[]'::jsonb end;
  if not exists (select 1 from jsonb_array_elements(games) g where g ->> 'id' = p_game_id) then
    raise exception 'Game not found (it may have been changed; reload the page)';
  end if;

  select jsonb_agg(
           case
             when g ->> 'id' <> p_game_id or jsonb_typeof(g) <> 'object' then g
             when p_done then (g - 'done' - 'done_at' - 'done_by') || jsonb_build_object(
               'done', true, 'done_at', now(), 'done_by', lower(auth.jwt() ->> 'email'))
             else g - 'done' - 'done_at' - 'done_by'
           end
           order by n)
  into updated
  from jsonb_array_elements(games) with ordinality as t(g, n);

  plans := jsonb_set(plans, array[p_day::text, 'games'], updated);
  update public.events
  set day_plans = plans, leader = null, co_leader = null, games = '[]'::jsonb
  where id = p_event_id;
  return (select g from jsonb_array_elements(updated) g where g ->> 'id' = p_game_id);
end $$;

revoke all on function public.set_game_done(uuid, int, text, boolean) from public, anon;
grant execute on function public.set_game_done(uuid, int, text, boolean) to authenticated;
revoke all on function public.is_games_reviewer() from public, anon;
grant execute on function public.is_games_reviewer() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Safety net: done games can't change, whatever writes day_plans
-- ---------------------------------------------------------------------------
create or replace function public.all_games(plans jsonb)
returns table (id text, game jsonb)
language sql
immutable
as $$
  select g ->> 'id', g
  from jsonb_array_elements(case when jsonb_typeof(plans) = 'array' then plans else '[]'::jsonb end) p
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(p -> 'games') = 'array' then p -> 'games' else '[]'::jsonb end
  ) g
  where jsonb_typeof(g) = 'object';
$$;

create or replace function public.protect_done_games()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  reviewer boolean := public.is_games_reviewer();
  r record;
  now_game jsonb;
begin
  for r in select * from public.all_games(old.day_plans) where game ->> 'done' = 'true' loop
    select game into now_game from public.all_games(new.day_plans) where id = r.id limit 1;
    if now_game is null then
      raise exception 'Game "%" is marked done and can''t be deleted', coalesce(r.game ->> 'name', 'Game');
    end if;
    if (now_game - 'done' - 'done_at' - 'done_by') <> (r.game - 'done' - 'done_at' - 'done_by') then
      raise exception 'Game "%" is marked done and can''t be changed', coalesce(r.game ->> 'name', 'Game');
    end if;
    if now_game ->> 'done' is distinct from 'true' and not reviewer then
      raise exception 'Only the games reviewer can un-mark a done game' using errcode = '42501';
    end if;
  end loop;

  if not reviewer and exists (
    select 1 from public.all_games(new.day_plans) n
    where n.game ->> 'done' = 'true'
      and not exists (select 1 from public.all_games(old.day_plans) o where o.id = n.id and o.game ->> 'done' = 'true')
  ) then
    raise exception 'Only the games reviewer can mark games as done' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists protect_done_games on public.events;
create trigger protect_done_games
  before update of day_plans on public.events
  for each row execute function public.protect_done_games();

revoke all on function public.protect_done_games() from public, anon, authenticated;
