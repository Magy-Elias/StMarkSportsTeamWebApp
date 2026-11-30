-- Sub events with time slots. Each entry of events.schedule is now a sub event:
--   { "date": "YYYY-MM-DD", "title": "<goal>",
--     "times": [{ "from": "HH:MM", "to": "HH:MM" }, ...],
--     "from": "HH:MM", "to": "HH:MM" }   -- from / to = first time slot
-- Two sub events may share a date. day_plans stays one entry per sub event, in
-- the same order as schedule.
--
-- Older entries only have from / to: give them a one-slot "times" list built
-- from those, so every row has the same shape. Order, dates, goals and times
-- are kept; entries that already have time slots are left as they are.
--
-- NOTE: the update below skips entries with no "times" key (the check is NULL,
-- not true), so it changed nothing. 20261202000001 does the backfill correctly.

update public.events e
set schedule = (
  select jsonb_agg(
    case
      when jsonb_typeof(s) = 'object'
        and not (jsonb_typeof(s -> 'times') = 'array' and jsonb_array_length(s -> 'times') > 0)
        then s || jsonb_build_object(
          'title', coalesce(s -> 'title', '""'::jsonb),
          'times', jsonb_build_array(jsonb_build_object('from', s -> 'from', 'to', s -> 'to'))
        )
      else s
    end
    order by n
  )
  from jsonb_array_elements(e.schedule) with ordinality as t(s, n)
)
where jsonb_typeof(e.schedule) = 'array'
  and exists (
    select 1
    from jsonb_array_elements(e.schedule) s
    where jsonb_typeof(s) = 'object'
      and not (jsonb_typeof(s -> 'times') = 'array' and jsonb_array_length(s -> 'times') > 0)
  );

comment on column public.events.schedule is
  'Sub events: [{ date, title (goal), times: [{ from, to }], from, to }]. from/to repeat the first time slot. Dates may repeat. day_plans[i] is the games plan of schedule[i].';
comment on column public.events.general_goal is
  'General goal of the event (الهدف العام). Each sub event''s own goal is schedule[i].title.';
