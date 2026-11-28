import Link from 'next/link';
import { formatTime, orderedTimes, parseSchedule } from '@/lib/schedule';
import { displayStatus, hasGamesPlan, teamToday } from '@/lib/status';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons';
import { createClient } from '@/lib/supabase/server';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const toKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

// One chip on the calendar: an event on one of its days, with that day's start time.
type DayEntry = { id: string; title: string; planned: boolean; completed: boolean; from: string };

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const { year: yearParam, month: monthParam } = await searchParams;
  const now = new Date();
  const year = yearParam ? parseInt(yearParam, 10) : now.getFullYear();
  const month = monthParam ? parseInt(monthParam, 10) : now.getMonth();

  const supabase = await createClient();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();

  const monthStart = toKey(year, month, 1);
  const monthEnd = toKey(year, month, lastDay);

  // Events whose main date (تاريخ) is this month, plus any with schedule rows,
  // since those rows may fall in this month.
  const { data: events, error } = await supabase
    .from('events')
    .select('id, title, event_date, status, schedule, day_plans, leader, co_leader, games')
    // Approved events only ("completed" in older rows also means approved).
    // Chip style: outlined = no games plan yet, solid = games plan added,
    // faded = completed (its last date has passed).
    .in('status', ['approved', 'completed'])
    .or(`and(event_date.gte.${monthStart},event_date.lte.${monthEnd}),schedule.neq.[]`);

  // An event shows on its تاريخ date and on every date in its schedule.
  const byDay: Record<string, DayEntry[]> = {};
  const today = teamToday();
  for (const e of events ?? []) {
    const planned = hasGamesPlan(e);
    const completed = displayStatus(e, today) === 'completed';
    const slots = parseSchedule(e.schedule);
    const days = new Set([e.event_date, ...slots.map((s) => s.date)]);
    for (const day of days) {
      if (day < monthStart || day > monthEnd) continue;
      const from = slots.filter((s) => s.date === day).map((s) => orderedTimes(s).from).sort()[0] ?? '';
      (byDay[day] ??= []).push({ id: e.id, title: e.title, planned, completed, from });
    }
  }
  // Within a day: timed events in time order, then untimed ones.
  for (const list of Object.values(byDay)) {
    list.sort((a, b) => (a.from || '99').localeCompare(b.from || '99') || a.title.localeCompare(b.title));
  }

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const todayKey = toKey(now.getFullYear(), now.getMonth(), now.getDate());

  const prev = new Date(year, month - 1, 1);
  const next = new Date(year, month + 1, 1);

  return (
    <section className="page page-wide">
      <div className="cal-header">
        <h1>
          {new Date(year, month).toLocaleString('en-GB', { month: 'long', year: 'numeric' })}
        </h1>
        <div className="cal-nav">
          <Link
            href={`/calendar?year=${prev.getFullYear()}&month=${prev.getMonth()}`}
            className="icon-btn"
            aria-label="Previous month"
          >
            <ChevronLeftIcon />
          </Link>
          <Link href="/calendar" className="btn btn-ghost btn-sm">Today</Link>
          <Link
            href={`/calendar?year=${next.getFullYear()}&month=${next.getMonth()}`}
            className="icon-btn"
            aria-label="Next month"
          >
            <ChevronRightIcon />
          </Link>
        </div>
      </div>

      <div className="cal-legend">
        <span><i className="chip-swatch approved" /> Approved, games plan not added yet</span>
        <span><i className="chip-swatch" /> Games plan added</span>
        <span><i className="chip-swatch is-past" /> Completed (date passed)</span>
      </div>

      {error && <p className="error">Could not load events: {error.message}</p>}

      <div className="calendar">
        {WEEKDAYS.map((w) => (
          <div key={w} className="weekday">{w}</div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`blank-${i}`} className="day blank" />;
          const key = toKey(year, month, day);
          return (
            <div key={key} className={`day${key === todayKey ? ' today' : ''}`}>
              <span className="day-num">{day}</span>
              {(byDay[key] ?? []).map((e) => (
                <Link
                  key={e.id}
                  href={`/events/${e.id}`}
                  className={`chip${e.planned ? '' : ' approved'}${e.completed ? ' is-past' : ''}`}
                  title={`${e.title}${e.completed ? ' (completed)' : e.planned ? '' : ' (games plan not added yet)'}`}
                >
                  {e.from && <b>{formatTime(e.from)} </b>}
                  {e.title}
                </Link>
              ))}
            </div>
          );
        })}
      </div>

      {/* Phones: the grid is too narrow for titles, so list the month's events too. */}
      <section className="cal-agenda" aria-label="Events this month">
        <h2>Events this month</h2>
        {Object.keys(byDay).length === 0 ? (
          <p className="muted">No events this month.</p>
        ) : (
          <ul>
            {Object.keys(byDay)
              .sort()
              .map((key) => (
                <li key={key}>
                  <span className={`cal-agenda-date${key === todayKey ? ' today' : ''}`}>
                    {new Date(`${key}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
                  </span>
                  <div className="cal-agenda-events">
                    {byDay[key].map((e) => (
                      <Link
                        key={e.id}
                        href={`/events/${e.id}`}
                        className={`chip${e.planned ? '' : ' approved'}${e.completed ? ' is-past' : ''}`}
                      >
                        {e.from && <b>{formatTime(e.from)} </b>}
                        <span dir="auto">{e.title}</span>
                      </Link>
                    ))}
                  </div>
                </li>
              ))}
          </ul>
        )}
      </section>
    </section>
  );
}