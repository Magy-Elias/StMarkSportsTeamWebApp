-- The event's overall goal is now "General goal / الهدف العام" (each day has its
-- own goal in the schedule). Rename the column to match.
-- Run this together with deploying the website and the notify-event-status
-- function, which read general_goal from now on.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'events' and column_name = 'goal'
  ) then
    alter table public.events rename column goal to general_goal;
  end if;
end $$;

comment on column public.events.general_goal is 'General goal of the event (الهدف العام). Each day''s own goal is schedule[i].title.';
