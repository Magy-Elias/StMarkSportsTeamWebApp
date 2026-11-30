-- Event Registration now asks for the event type (One day or Conference), so
-- new pending events may be either category. Still: pending, no games plan.
drop policy if exists "Anyone submits pending events" on public.events;
create policy "Anyone submits pending events"
  on public.events for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and category in ('one_day', 'conference')
    and leader is null
    and co_leader is null
    and games = '[]'::jsonb
    and day_plans = '[]'::jsonb
    and day_details is null
  );
