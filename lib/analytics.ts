import { parseSchedule } from '@/lib/schedule';
import { displayStatus, hasGamesPlan, teamToday } from '@/lib/status';
import { CATEGORY_LABEL, type EventCategory } from '@/lib/conferences';

// Home page statistics, worked out from the events table.

export type AnalyticsEvent = {
  id: string;
  title: string;
  created_at: string;
  event_date: string;
  status: string;
  location?: string | null;
  participants_count?: number | null;
  category?: string | null;
  schedule?: unknown;
  day_plans?: unknown;
  leader?: string | null;
  co_leader?: string | null;
  games?: unknown;
};

/** Columns the home page loads. */
export const ANALYTICS_COLUMNS =
  'id, title, created_at, event_date, status, location, participants_count, category, schedule, day_plans, leader, co_leader, games';

export type Bar = { label: string; value: number; hint?: string; href?: string };

/** How many events the "participants per event" chart shows. */
export const TOP_EVENTS = 10;

const MONTHS = 12;

/** "2026-11" for the month `offset` months from the given "YYYY-MM-DD". */
function monthKey(today: string, offset: number) {
  const [y, m] = today.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return d.toISOString().slice(0, 7);
}
const monthLabel = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const monthLong = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Every day the event runs on ("YYYY-MM-DD"). */
const daysOf = (e: AnalyticsEvent) => {
  const days = parseSchedule(e.schedule).map((s) => s.date);
  return days.length ? [...new Set(days)] : [e.event_date];
};

export function buildAnalytics(events: AnalyticsEvent[], today = teamToday()) {
  const withStatus = events.map((e) => ({ ...e, shown: displayStatus(e, today) }));
  const count = (s: string) => withStatus.filter((e) => e.shown === s).length;
  const accepted = withStatus.filter((e) => e.shown === 'approved' || e.shown === 'completed');

  const totals = {
    all: events.length,
    pending: count('pending'),
    upcoming: count('approved'),
    completed: count('completed'),
    declined: count('declined'),
    participants: accepted.reduce((n, e) => n + (Number(e.participants_count) || 0), 0),
    eventDays: accepted.reduce((n, e) => n + daysOf(e).length, 0),
  };

  // Last 6 months and next 5, plus the current one: approved event days per month.
  const keys = Array.from({ length: MONTHS }, (_, i) => monthKey(today, i - 6));
  const perMonth = new Map(keys.map((k) => [k, { events: new Set<string>(), participants: 0 }]));
  for (const e of accepted) {
    const months = new Set(daysOf(e).map((d) => d.slice(0, 7)));
    for (const m of months) {
      const slot = perMonth.get(m);
      if (!slot) continue;
      slot.events.add(e.id);
      // Participants count once, in the event's first month.
      if (m === [...months].sort()[0]) slot.participants += Number(e.participants_count) || 0;
    }
  }
  const thisMonth = monthKey(today, 0);
  const eventsByMonth: Bar[] = keys.map((k) => ({
    label: monthLabel(k),
    value: perMonth.get(k)!.events.size,
    hint: monthLong(k),
  }));
  const participantsByMonth: Bar[] = keys.map((k) => ({
    label: monthLabel(k),
    value: perMonth.get(k)!.participants,
    hint: monthLong(k),
  }));

  // New requests (Event Registration submissions) per month, by when they were sent.
  const requestsByMonth: Bar[] = keys.slice(0, 7).map((k) => ({
    label: monthLabel(k),
    value: events.filter((e) => e.created_at?.slice(0, 7) === k).length,
    hint: monthLong(k),
  }));

  const status: Bar[] = [
    { label: 'Upcoming', value: totals.upcoming },
    { label: 'Completed', value: totals.completed },
    { label: 'Pending', value: totals.pending },
    { label: 'Declined', value: totals.declined },
  ];

  const category: Bar[] = (Object.keys(CATEGORY_LABEL) as EventCategory[]).map((c) => ({
    label: CATEGORY_LABEL[c],
    value: accepted.filter((e) => (e.category || 'one_day') === c).length,
  }));

  const places = new Map<string, Bar>();
  for (const e of accepted) {
    const name = e.location?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const bar = places.get(key) ?? { label: name, value: 0 };
    bar.value++;
    places.set(key, bar);
  }
  const locations = [...places.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).slice(0, 6);

  // Biggest approved events by expected participants (events without a number are left out).
  const participantsByEvent: Bar[] = accepted
    .filter((e) => Number(e.participants_count) > 0)
    .map((e) => {
      const first = [...daysOf(e)].sort()[0];
      const date = new Date(`${first}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
      });
      return { label: e.title, value: Number(e.participants_count), hint: date, href: `/events/${e.id}`, first };
    })
    .sort((a, b) => b.value - a.value || a.first.localeCompare(b.first))
    .slice(0, TOP_EVENTS)
    .map(({ first: _first, ...bar }) => bar);

  const upcoming = withStatus.filter((e) => e.shown === 'approved');
  const planned = upcoming.filter((e) => hasGamesPlan(e)).length;
  const gamesPlan: Bar[] = [
    { label: 'Games plan ready', value: planned },
    { label: 'Needs a games plan', value: upcoming.length - planned },
  ];

  return {
    totals,
    thisMonth: monthLabel(thisMonth),
    eventsByMonth,
    participantsByMonth,
    participantsByEvent,
    requestsByMonth,
    status,
    category,
    locations,
    gamesPlan,
  };
}
