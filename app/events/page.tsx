import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { formatRange, formatTimes, orderedTimes, parseSchedule, subEventName, type ScheduleSlot, type TimeRange } from '@/lib/schedule';
import { names, parseDayPlans, type DayPlan } from '@/lib/dayPlans';
import { CONFERENCE_COLUMNS, conferenceOf, type Conference } from '@/lib/conferences';
import EventsDateFilter from '@/components/EventsDateFilter';
import PendingEvents from '@/components/PendingEvents';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { displayStatus, hasGamesPlan, lastEventDate, teamToday } from '@/lib/status';
import {
  CalendarIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  EyeIcon,
  GamesIcon,
  MailIcon,
  PhoneIcon,
  PinIcon,
  UserIcon,
} from '@/components/icons';

// All events, in tabs: Pending (waiting for review), Upcoming, Completed and Declined.
// Each tab has its own address (/events, /events?tab=pending, …).

type Row = {
  id: string;
  title: string;
  event_date: string;
  status: string;
  location?: string | null;
  responsible_person?: string | null;
  phone?: string | null;
  email?: string | null;
  schedule?: unknown;
  day_plans?: unknown;
  category?: string | null;
  leader?: string | null;
  co_leader?: string | null;
  games?: unknown;
  decline_reason?: string | null;
  declined_at?: string | null;
};

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** One time slot of a sub event on the filtered date, with that sub event's games plan. */
type Slot = { event: Row; day?: ScheduleSlot; dayIndex: number; range?: TimeRange; plan?: DayPlan };

const NO_TIME = 'none';
const timeKey = (r?: TimeRange) => {
  if (!r) return NO_TIME;
  const { from, to } = orderedTimes(r);
  return `${from}-${to}`;
};
/** Completed events shown per page. */
const COMPLETED_PAGE_SIZE = 10;

const isDate = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/** Every time slot of the given events' sub events on `date` (events without sub events use their main date). */
function slotsOn(events: Row[], date: string): Slot[] {
  return events.flatMap((event) => {
    const days = parseSchedule(event.schedule);
    const plans = parseDayPlans(event);
    if (!days.length) return event.event_date === date ? [{ event, dayIndex: 0, plan: plans[0] }] : [];
    return days.flatMap((day, dayIndex) =>
      day.date === date ? day.times.map((range) => ({ event, day, dayIndex, range, plan: plans[dayIndex] })) : [],
    );
  });
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; date?: string; time?: string; page?: string }>;
}) {
  const { tab, date: dateParam, time, page: pageParam } = await searchParams;
  // Tabs: Pending, Upcoming (default), Completed (last day has passed), Declined.
  const active =
    tab === 'pending' ? 'pending' : tab === 'declined' ? 'declined' : tab === 'completed' ? 'completed' : 'upcoming';
  // Every tab can be filtered by date. Upcoming / Completed then also let you
  // pick a time to see who leads what.
  const withTimes = active === 'upcoming' || active === 'completed';
  const date = isDate(dateParam) ? (dateParam as string) : '';
  /** A link on this page that keeps the current tab, e.g. eventsHref({ date }). */
  const eventsHref = (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams({ ...(active === 'upcoming' ? {} : { tab: active }), ...params }).toString();
    return qs ? `/events?${qs}` : '/events';
  };

  const supabase = await createClient();
  const admin = isAdmin(await getViewer());
  const { data, error } = await supabase
    .from('events')
    .select(
      'id, title, event_date, status, location, responsible_person, phone, email, schedule, day_plans, category, leader, co_leader, games, decline_reason, declined_at',
    )
    // "completed" in older rows also means approved.
    .in('status', ['pending', 'approved', 'completed', 'declined'])
    .order('event_date', { ascending: true });

  // Conferences, to show which one a Conference event belongs to.
  const { data: conferenceRows } = await supabase.from('conferences').select(CONFERENCE_COLUMNS);
  const conferences = (conferenceRows ?? []) as Conference[];

  const rows = (data ?? []) as Row[];
  const today = teamToday();
  // Approved events: upcoming (soonest first) until their last day has passed,
  // then completed (most recent first).
  const approved = rows.filter((e) => e.status === 'approved' || e.status === 'completed');
  const upcoming = approved.filter((e) => lastEventDate(e) >= today);
  const completedList = approved.filter((e) => lastEventDate(e) < today).reverse();
  const pending = rows.filter((e) => e.status === 'pending');
  // Declined: most recently declined first.
  const declined = rows
    .filter((e) => e.status === 'declined')
    .sort((a, b) => (b.declined_at ?? '').localeCompare(a.declined_at ?? ''));
  // The open tab's events (the date filter works on these).
  const tabEvents =
    active === 'pending' ? pending : active === 'upcoming' ? upcoming : active === 'completed' ? completedList : declined;
  const slots = date ? slotsOn(tabEvents, date) : [];
  // The times on that date, earliest first, each with its events.
  const times = [...new Set(slots.map((s) => timeKey(s.range)))].sort((a, b) =>
    a === NO_TIME ? 1 : b === NO_TIME ? -1 : a.localeCompare(b),
  );
  const selectedTime = withTimes && time && times.includes(time) ? time : '';
  const timeSlots = slots
    .filter((s) => timeKey(s.range) === selectedTime)
    .sort((a, b) => a.event.title.localeCompare(b.event.title));
  const timeLabel = (key: string) => {
    if (key === NO_TIME) return 'No time set';
    const [from, to] = key.split('-');
    return formatRange({ from, to });
  };

  // Days with events in this tab, for the calendar's highlights.
  const eventDates = [
    ...new Set(
      tabEvents.flatMap((e) => {
        const days = parseSchedule(e.schedule);
        return days.length ? days.map((d) => d.date) : [e.event_date];
      }),
    ),
  ].sort();

  const onDate = new Set(slots.map((s) => s.event.id));
  const fullList = tabEvents.filter((e) => !date || onDate.has(e.id));
  // Completed events come in pages (?page=2, …); other tabs show everything.
  const paged = active === 'completed';
  const pageCount = paged ? Math.max(1, Math.ceil(fullList.length / COMPLETED_PAGE_SIZE)) : 1;
  const page = Math.min(Math.max(1, Number.parseInt(pageParam ?? '', 10) || 1), pageCount);
  const pageStart = (page - 1) * COMPLETED_PAGE_SIZE;
  const list = paged ? fullList.slice(pageStart, pageStart + COMPLETED_PAGE_SIZE) : fullList;
  /** Link to another page of completed events, keeping the date filter. */
  const pageHref = (n: number) => eventsHref({ ...(date ? { date } : {}), ...(n > 1 ? { page: String(n) } : {}) });

  return (
    <section className="page page-spaced">
      <header className="page-header">
        <div>
          <h1>Events</h1>
          <p className="muted">Pending events waiting for review, approved events (upcoming and completed), and declined ones.</p>
        </div>
        <EventsDateFilter date={date} eventDates={eventDates} today={today} basePath={eventsHref()} />
      </header>

      <nav className="tabs" aria-label="Event status">
        <Link
          href="/events?tab=pending"
          className={`tab${active === 'pending' ? ' is-active' : ''}`}
          aria-current={active === 'pending' ? 'page' : undefined}
        >
          <ClockIcon size={17} /> Pending Events <span className="tab-count">{pending.length}</span>
        </Link>
        <Link
          href="/events"
          className={`tab${active === 'upcoming' ? ' is-active' : ''}`}
          aria-current={active === 'upcoming' ? 'page' : undefined}
        >
          <CalendarIcon size={17} /> Upcoming Events <span className="tab-count">{upcoming.length}</span>
        </Link>
        <Link
          href="/events?tab=completed"
          className={`tab${active === 'completed' ? ' is-active' : ''}`}
          aria-current={active === 'completed' ? 'page' : undefined}
        >
          <CheckIcon size={17} /> Completed Events <span className="tab-count">{completedList.length}</span>
        </Link>
        <Link
          href="/events?tab=declined"
          className={`tab${active === 'declined' ? ' is-active' : ''}`}
          aria-current={active === 'declined' ? 'page' : undefined}
        >
          <CloseIcon size={17} /> Declined Events <span className="tab-count">{declined.length}</span>
        </Link>
      </nav>

      {error && <p className="error">Could not load events: {error.message}</p>}

      {active === 'pending' && <PendingEvents date={date} />}

      {withTimes && date && (
        <section className="events-filter" aria-label={`Times on ${formatDate(date)}`}>
          <h2 className="events-filter-title">Times on {formatDate(date)}</h2>
          {(
            times.length ? (
              <div className="time-buttons" role="group" aria-label={`Times on ${formatDate(date)}`}>
                {times.map((key) => (
                  <Link
                    key={key}
                    href={key === selectedTime ? eventsHref({ date }) : eventsHref({ date, time: key })}
                    className={`time-button${key === selectedTime ? ' is-active' : ''}`}
                    aria-current={key === selectedTime ? 'true' : undefined}
                    scroll={false}
                  >
                    <ClockIcon size={16} /> <span dir="ltr">{timeLabel(key)}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">No {active} events on {formatDate(date)}.</p>
            )
          )}
        </section>
      )}

      {selectedTime && (
        <section className="leaders-table-wrap" aria-labelledby="leaders-title">
          <h2 id="leaders-title">
            {formatDate(date)} · <span dir="ltr">{timeLabel(selectedTime)}</span>
          </h2>
          <div className="leaders-scroll">
            <table className="leaders-table">
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Leaders</th>
                  <th scope="col">Co-Leaders</th>
                  <th scope="col">Games&apos; Leaders</th>
                </tr>
              </thead>
              <tbody>
                {timeSlots.map(({ event, day, dayIndex, plan }) => {
                  const games = (plan?.games ?? []).filter((g) => g.leader || g.name);
                  return (
                    <tr key={`${event.id}-${dayIndex}`}>
                      <td data-label="Event">
                        <Link href={`/events/${event.id}`} dir="auto">{event.title}</Link>
                        {subEventName(day) && <span className="leaders-sub" dir="auto">{subEventName(day)}</span>}
                      </td>
                      <td data-label="Leaders" dir="auto">{names(plan?.leaders) || <span className="muted">—</span>}</td>
                      <td data-label="Co-Leaders" dir="auto">{names(plan?.co_leaders) || <span className="muted">—</span>}</td>
                      <td data-label="Games' Leaders">
                        {games.length ? (
                          <ul className="leaders-games">
                            {games.map((g, i) => (
                              <li key={i} dir="auto">
                                {g.leader || <span className="muted">—</span>}
                                {g.name && <span className="leaders-sub"> {g.name}</span>}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <Link href={`/event-management?event=${event.id}`} className="muted">No games plan yet</Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {active === 'declined' && !error && date && list.length === 0 && (
        <p className="muted">No declined events on {formatDate(date)}.</p>
      )}

      {active !== 'pending' && !error && !selectedTime && list.length === 0 && !date && (
        <div className="empty-state">
          {active === 'declined' ? <CloseIcon size={28} /> : active === 'completed' ? <CheckIcon size={28} /> : <CalendarIcon size={28} />}
          <p>
            {active === 'upcoming' ? 'No upcoming events.' : active === 'completed' ? 'No completed events yet.' : 'No declined events.'}
          </p>
        </div>
      )}

      {active !== 'pending' && !selectedTime && (
      <div className="pending-list">
        {list.map((ev) => {
          const days = parseSchedule(ev.schedule);
          const isDeclined = ev.status === 'declined';
          const completed = !isDeclined && displayStatus(ev, today) === 'completed';
          const planned = hasGamesPlan(ev);
          return (
            <article
              key={ev.id}
              className={`pending-card ${isDeclined ? 'is-declined' : completed ? 'is-completed' : 'is-approved'}`}
            >
              <div className="pending-head">
                <h2 dir="auto">{ev.title}</h2>
                <div className="badge-row">
                  {isDeclined ? (
                    <span className="status-badge declined"><CloseIcon size={14} /> Declined</span>
                  ) : completed ? (
                    <span className="status-badge completed"><CheckIcon size={14} /> Completed</span>
                  ) : (
                    <span className="status-badge approved"><CheckIcon size={14} /> Approved</span>
                  )}
                  {ev.category === 'conference' && (
                    <span className="status-badge category">
                      Conference{conferenceOf(ev, conferences) ? ` · ${conferenceOf(ev, conferences)!.name}` : ''}
                    </span>
                  )}
                  {!isDeclined && (
                    <span className={`status-badge ${planned ? 'completed' : 'pending'}`}>
                      {planned ? 'Games plan added' : 'No games plan yet'}
                    </span>
                  )}
                </div>
              </div>

              <ul className="meta-list">
                {days.length ? (
                  days.map((d, i) => (
                    <li key={i}>
                      <ClockIcon size={16} /> {subEventName(d) ? `${subEventName(d)} · ` : ''}{formatDate(d.date)} · <span dir="ltr">{formatTimes(d)}</span>
                    </li>
                  ))
                ) : (
                  <li><CalendarIcon size={16} /> {formatDate(ev.event_date)}</li>
                )}
                {ev.location && <li><PinIcon size={16} /> <span dir="auto">{ev.location}</span></li>}
                {ev.responsible_person && <li><UserIcon size={16} /> <span dir="auto">{ev.responsible_person}</span></li>}
                {ev.phone && <li><PhoneIcon size={16} /> <a href={`tel:${ev.phone}`} dir="ltr">{ev.phone}</a></li>}
                {ev.email && <li><MailIcon size={16} /> <a href={`mailto:${ev.email}`} dir="ltr">{ev.email}</a></li>}
              </ul>

              {isDeclined && (
                <p className="decline-note" dir="auto">
                  <strong>Decline message:</strong> {ev.decline_reason || '—'}
                  {ev.declined_at && (
                    <small className="muted" dir="ltr">
                      {' '}({new Date(ev.declined_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })})
                    </small>
                  )}
                </p>
              )}

              <div className="pending-actions">
                <Link href={`/events/${ev.id}`} className="btn btn-ghost">
                  <EyeIcon size={17} /> View details
                </Link>
                {!isDeclined && (
                  <Link href={`/event-management?event=${ev.id}`} className="btn btn-primary">
                    <GamesIcon size={17} /> {admin ? (planned ? 'Edit games plan' : 'Add games plan') : 'Games plan'}
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>
      )}

      {paged && !selectedTime && pageCount > 1 && (
        <nav className="bar-pager events-pager" aria-label="Completed events pages">
          <span className="bar-pager-info">
            {pageStart + 1}–{pageStart + list.length} of {fullList.length} events · Page {page} of {pageCount}
          </span>
          <span className="bar-pager-buttons">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="btn btn-ghost btn-sm">
                <ChevronLeftIcon size={16} /> Previous
              </Link>
            ) : (
              <span className="btn btn-ghost btn-sm" aria-disabled="true">
                <ChevronLeftIcon size={16} /> Previous
              </span>
            )}
            {page < pageCount ? (
              <Link href={pageHref(page + 1)} className="btn btn-ghost btn-sm">
                Next <ChevronRightIcon size={16} />
              </Link>
            ) : (
              <span className="btn btn-ghost btn-sm" aria-disabled="true">
                Next <ChevronRightIcon size={16} />
              </span>
            )}
          </span>
        </nav>
      )}
    </section>
  );
}
