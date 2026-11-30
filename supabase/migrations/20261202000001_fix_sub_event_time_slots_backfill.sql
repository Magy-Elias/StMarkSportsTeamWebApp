-- Fix for 20261202000000_sub_event_time_slots.sql: its check
--   not (jsonb_typeof(s -> 'times') = 'array' and ...)
-- is NULL (not true) when an entry has no "times" key, so older entries were
-- skipped and nothing was changed (only the column comments were set).
--
-- Same backfill, with the check written so a missing / non-list / empty
-- "times" counts as "needs a time slot": older entries (only from / to) get
-- "times": [{ from, to }] and an empty "title" if they had none. Order, dates,
-- goals and times are kept; entries that already have time slots are left as
-- they are. Safe to run more than once.

create or replace function pg_temp.needs_times(s jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(s) = 'object'
    and case when jsonb_typeof(s -> 'times') = 'array' then jsonb_array_length(s -> 'times') = 0 else true end
$$;

update public.events e
set schedule = (
  select jsonb_agg(
    case
      when pg_temp.needs_times(s)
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
  and exists (select 1 from jsonb_array_elements(e.schedule) s where pg_temp.needs_times(s));
