import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import ConferencesManager from '@/components/ConferencesManager';
import { CONFERENCE_COLUMNS, conferenceOf, formatConferenceDates, type Conference } from '@/lib/conferences';
import { CalendarIcon, UserIcon } from '@/components/icons';

// Conferences: a name, start and end dates and a conference leader. Every
// Conference event with a date in that range belongs to it, and the conference
// leader can assign leaders and edit games on all of them. Admin manages them;
// everyone on the team can view.
export default async function ConferencesPage() {
  const viewer = await getViewer();
  const admin = isAdmin(viewer);
  const supabase = await createClient();

  const [{ data: conferenceRows, error }, { data: users }, { data: events }] = await Promise.all([
    supabase.from('conferences').select(CONFERENCE_COLUMNS).order('start_date', { ascending: false }),
    supabase.from('users').select('id, full_name').order('full_name'),
    supabase
      .from('events')
      .select('id, title, event_date, schedule, category, status')
      .eq('category', 'conference')
      .neq('status', 'declined')
      .order('event_date'),
  ]);
  const conferences = (conferenceRows ?? []) as Conference[];
  const members = (users ?? []).map((u) => ({ id: u.id as string, name: u.full_name as string }));
  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name;

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>Conferences</h1>
          <p className="muted">
            Every event with the <strong>Conference</strong> category and a date inside a conference’s days belongs to it.
            The conference leader can assign leaders and edit games on all of its events.
          </p>
        </div>
      </header>

      {error && <p className="error">Could not load conferences: {error.message}</p>}

      {admin && <ConferencesManager conferences={conferences} members={members} />}

      <div className="conference-list">
        {!error && conferences.length === 0 && <p className="muted">No conferences yet.</p>}
        {conferences.map((c) => {
          const list = (events ?? []).filter((e) => conferenceOf(e, conferences)?.id === c.id);
          return (
            <article key={c.id} className="conference-card">
              <header>
                <h2 dir="auto">{c.name}</h2>
                <p className="meta-list">
                  <span><CalendarIcon size={16} /> {formatConferenceDates(c)}</span>
                  <span><UserIcon size={16} /> Conference leader: <strong>{nameOf(c.leader_id) ?? 'Not assigned'}</strong></span>
                </p>
              </header>
              {list.length ? (
                <ul className="conference-events">
                  {list.map((e) => (
                    <li key={e.id}>
                      <Link href={`/events/${e.id}`} dir="auto">{e.title}</Link>
                      <span className="muted"> · {e.event_date}{e.status === 'pending' ? ' · pending' : ''}</span>
                      <Link href={`/event-management?event=${e.id}`} className="conference-manage">Leaders & games</Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No Conference events on these days yet. Set an event’s category to Conference on its Edit page.</p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
