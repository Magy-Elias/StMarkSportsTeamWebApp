import { parseSchedule } from '@/lib/schedule';

// Conferences (Conferences page): a name, start and end dates and one
// conference leader. Every event whose category is 'conference' and that has a
// date in that range belongs to the conference. The conference leader can
// assign leaders and change games on all of its events (database rule
// can_manage_event).

export type EventCategory = 'one_day' | 'conference';

export const CATEGORY_LABEL: Record<EventCategory, string> = {
  one_day: 'One day',
  conference: 'Conference',
};

export type Conference = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  leader_id: string | null;
};

/** Columns to load for a Conference. */
export const CONFERENCE_COLUMNS = 'id, name, start_date, end_date, leader_id';

type DatedEvent = { category?: string | null; event_date: string; schedule?: unknown };

/** All the event's dates ("YYYY-MM-DD"): its main date and every schedule day. */
export const eventDates = (e: DatedEvent) => [...new Set([e.event_date, ...parseSchedule(e.schedule).map((s) => s.date)])];

/** The conference this event belongs to (Conference events only), or undefined. */
export function conferenceOf(e: DatedEvent, conferences: Conference[]): Conference | undefined {
  if (e.category !== 'conference') return undefined;
  const dates = eventDates(e);
  return [...conferences]
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .find((c) => dates.some((d) => d >= c.start_date && d <= c.end_date));
}

/** "18 Dec – 20 Dec 2026" */
export function formatConferenceDates(c: Pick<Conference, 'start_date' | 'end_date'>) {
  const f = (iso: string, withYear: boolean) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' } : {}),
    });
  return c.start_date === c.end_date ? f(c.start_date, true) : `${f(c.start_date, false)} – ${f(c.end_date, true)}`;
}
