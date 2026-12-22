import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { AddConferenceButton, ConferenceCardActions } from '@/components/ConferenceButtons';
import { DAY_PLAN_COLUMNS, parseDayPlans } from '@/lib/dayPlans';
import { formatTimes, parseSchedule } from '@/lib/schedule';
import { CONFERENCE_COLUMNS, conferenceOf, formatConferenceDates, type Conference } from '@/lib/conferences';
import { CalendarIcon, ListIcon, UserIcon } from '@/components/icons';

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
      .select(`id, title, event_date, schedule, category, status, ${DAY_PLAN_COLUMNS}`)
      .eq('category', 'conference')
      .neq('status', 'declined')
      .order('event_date'),
  ]);
  const conferences = (conferenceRows ?? []) as Conference[];
  const members = (users ?? []).map((u) => ({ id: u.id as string, name: u.full_name as string }));
  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name;
  // An event's leaders / co-leaders over all its days, each name once.
  const people = (e: Parameters<typeof parseDayPlans>[0], key: 'leaders' | 'co_leaders') => [
    ...new Set(parseDayPlans(e).flatMap((p) => p[key])),
  ];
  const nobody = <span className="muted">—</span>;
  const shortDate = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <section className="page page-full page-spaced">
      <header className="page-header">
        <div>
          <h1>Conferences</h1>
          <p className="muted">
            Every event with the <strong>Conference</strong> category and a date inside a conference’s days belongs to it.
            The conference leader can assign leaders and edit games on all of its events.
          </p>
        </div>
        {admin && <AddConferenceButton conferences={conferences} members={members} />}
      </header>

      {error && <p className="error">Could not load conferences: {error.message}</p>}

      <div className="conference-list">
        {!error && conferences.length === 0 && (
          <div className="empty-state">
            <CalendarIcon size={28} />
            <p>No conferences yet.{admin ? ' Use “+ Add conference” to create one.' : ''}</p>
          </div>
        )}
        {conferences.map((c) => {
          const list = (events ?? []).filter((e) => conferenceOf(e, conferences)?.id === c.id);
          return (
            <article key={c.id} className="conference-card">
              <header className="conference-card-head">
                <div>
                  <h2 dir="auto">{c.name}</h2>
                  <p className="conference-meta">
                    <span><CalendarIcon size={16} /> {formatConferenceDates(c)}</span>
                    <span><UserIcon size={16} /> Conference leader: <strong>{nameOf(c.leader_id) ?? 'Not assigned'}</strong></span>
                    <span><ListIcon size={16} /> {list.length} {list.length === 1 ? 'event' : 'events'}</span>
                  </p>
                </div>
                {admin && <ConferenceCardActions conference={c} conferences={conferences} members={members} />}
              </header>
              {list.length ? (
                <div className="leaders-scroll">
                  <table className="leaders-table conference-table">
                    <thead>
                      <tr>
                        <th scope="col">Event</th>
                        <th scope="col">Dates</th>
                        <th scope="col">Leaders</th>
                        <th scope="col">Co-Leaders</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((e) => {
                        const leaders = people(e, 'leaders');
                        const coLeaders = people(e, 'co_leaders');
                        return (
                          <tr key={e.id}>
                            <td data-label="Event">
                              <Link href={`/events/${e.id}`} dir="auto">{e.title}</Link>
                              {e.status === 'pending' && <span className="leaders-sub">Pending</span>}
                            </td>
                            <td data-label="Dates">
                              {/* Every sub event, one per line, with its time slots. */}
                              {parseSchedule(e.schedule).length ? (
                                <ul className="conference-days">
                                  {parseSchedule(e.schedule).map((d, i) => (
                                    <li key={i}>
                                      {shortDate(d.date)} <span className="muted" dir="ltr">· {formatTimes(d)}</span>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                shortDate(e.event_date)
                              )}
                            </td>
                            <td data-label="Leaders" dir="auto">{leaders.length ? leaders.join(', ') : nobody}</td>
                            <td data-label="Co-Leaders" dir="auto">{coLeaders.length ? coLeaders.join(', ') : nobody}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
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
