import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { CONFERENCE_COLUMNS } from '@/lib/conferences';
import EventsView from '@/components/EventsView';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { teamToday } from '@/lib/status';

// The Events page. Loads every event once; EventsView shows them in tabs and
// switches tabs, dates and pages in the browser.

export default async function EventsPage() {
  const supabase = await createClient();
  // Events, the conferences (to show which one a Conference event belongs to)
  // and who is looking, all loaded at the same time.
  const [viewer, { data, error }, { data: conferenceRows }] = await Promise.all([
    getViewer(),
    supabase
      .from('events')
      .select(
        'id, title, event_date, status, location, responsible_person, phone, email, schedule, day_plans, category, leader, co_leader, games, decline_reason, declined_at',
      )
      // "completed" in older rows also means approved.
      .in('status', ['pending', 'approved', 'completed', 'declined'])
      .order('event_date', { ascending: true }),
    supabase.from('conferences').select(CONFERENCE_COLUMNS),
  ]);

  return (
    <Suspense>
      <EventsView
        rows={(data ?? [])}
        conferences={(conferenceRows ?? [])}
        admin={isAdmin(viewer)}
        today={teamToday()}
        error={error?.message ?? null}
      />
    </Suspense>
  );
}
