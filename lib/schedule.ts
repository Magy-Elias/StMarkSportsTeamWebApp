// An event's sub events (Event Registration "Schedule"), stored in the
// `schedule` column, one entry per sub event:
//   [{ "date": "2026-11-20", "station": "Station A", "title": "Reflection 1",
//      "times": [{ "from": "16:30", "to": "18:00", "area": "Hall 1" }, { "from": "19:00", "to": "20:00" }],
//      "from": "16:30", "to": "18:00" }]
// A sub event has one date (two sub events may share a date) and one or more
// time slots. `from` / `to` repeat the first time slot, for older readers;
// events saved before time slots only have `from` / `to`. `station` (station
// name) and each slot's `area` are optional and left out when empty.
// Times are stored as 24-hour "HH:MM" and shown as 12-hour with AM/PM.

/** One time slot; `area` = where it takes place (optional). */
export type TimeRange = { from: string; to: string; area?: string };

/** One sub event. `times` always has at least one slot once parsed. */
export type ScheduleSlot = { date: string; from: string; to: string; title?: string; station?: string; times: TimeRange[] };

const isRange = (v: unknown): v is TimeRange => typeof v === 'object' && v !== null && 'from' in v && 'to' in v;

/** A time slot to save; an empty area is left out. */
const timeSlot = ({ from, to, area }: TimeRange): TimeRange => {
  const a = area?.trim();
  return a ? { from, to, area: a } : { from, to };
};

/**
 * A sub event to save: date, goal, time slots (`from` / `to` = first slot)
 * and station name (left out when empty).
 */
export const subEvent = (date: string, title: string, times: TimeRange[], station = ''): ScheduleSlot => {
  const slots = times.map(timeSlot);
  const name = station.trim();
  return {
    date,
    ...(name ? { station: name } : {}),
    title,
    from: slots[0]?.from ?? '',
    to: slots[0]?.to ?? '',
    times: slots,
  };
};

const isSlot = (v: unknown): v is ScheduleSlot =>
  typeof v === 'object' && v !== null && 'date' in v && 'from' in v && 'to' in v;

/** Reads a schedule from the database (array) or the form (JSON string). */
export function parseSchedule(value: unknown): ScheduleSlot[] {
  let raw = value;
  if (typeof value === 'string') {
    try {
      raw = value ? JSON.parse(value) : [];
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.filter(isSlot).map((s) => {
    const saved = (s as { times?: unknown }).times;
    const times = Array.isArray(saved)
      ? saved.filter(isRange).map((t) => ({ from: String(t.from), to: String(t.to), area: typeof t.area === 'string' ? t.area : '' }))
      : [];
    const station = (s as { station?: unknown }).station;
    return subEvent(
      String(s.date),
      String(s.title || ''),
      times.length ? times : [{ from: String(s.from), to: String(s.to) }],
      typeof station === 'string' ? station : '',
    );
  });
}

/** "16:30" -> "4:30 PM" */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  const period = h < 12 ? 'AM' : 'PM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * A day's times, earliest first. Some older events were saved with start and
 * end the wrong way round (e.g. 12:00 PM → 11:00 AM, before the form checked
 * for it); those are shown and sorted as 11:00 AM → 12:00 PM. Real overnight
 * times (10:00 PM → 1:00 AM) stay as they are.
 */
export const orderedTimes = (s: Pick<ScheduleSlot, 'from' | 'to'>) =>
  s.from && s.to && endsTooEarly(s.from, s.to) ? { from: s.to, to: s.from } : { from: s.from, to: s.to };

/** "4:30 PM – 6:00 PM" (earliest time first, see orderedTimes) */
export const formatRange = (s: Pick<ScheduleSlot, 'from' | 'to'>) => {
  const { from, to } = orderedTimes(s);
  return `${formatTime(from)} – ${formatTime(to)}`;
};

/** "4:30 PM – 6:00 PM (Hall 1)"; no brackets when there's no area. */
export const formatSlot = (t: TimeRange) => `${formatRange(t)}${t.area ? ` (${t.area})` : ''}`;

/** A sub event's time slots, earliest first: "4:30 PM – 6:00 PM (Hall 1), 7:00 PM – 8:00 PM". */
export const formatTimes = (s: Pick<ScheduleSlot, 'times'>) =>
  sortedTimes(s.times).map(formatSlot).join(', ');

/** "Station A · Reflection 1" (whichever is set; '' when neither). */
export const subEventName = (s: Pick<ScheduleSlot, 'station' | 'title'> | undefined) =>
  [s?.station, s?.title].filter(Boolean).join(' · ');

/** Time slots in start-time order (see orderedTimes). */
export const sortedTimes = (times: TimeRange[]) =>
  [...times].sort((a, b) => orderedTimes(a).from.localeCompare(orderedTimes(b).from));

/** A sub event's earliest start time ("HH:MM"). */
export const firstStart = (s: Pick<ScheduleSlot, 'times'>) => sortedTimes(s.times).map((t) => orderedTimes(t).from)[0] ?? '';

// ---- Form state ----------------------------------------------------------
// While someone is filling in Form 1, each time is kept as its three parts so
// they can be picked in any order (e.g. minute before hour).

export type TimeParts = { hour: string; minute: string; period: 'AM' | 'PM' };
export type FormSlot = { date: string; from: TimeParts; to: TimeParts; title?: string };

const emptyParts = (): TimeParts => ({ hour: '', minute: '', period: 'AM' });
export const emptyFormSlot = (): FormSlot => ({ date: '', from: emptyParts(), to: emptyParts(), title: '' });

/** "16:30" -> { hour: "4", minute: "30", period: "PM" } */
export function toParts(hhmm: string): TimeParts {
  const [h, m] = hhmm.split(':').map(Number);
  if (!hhmm || Number.isNaN(h) || Number.isNaN(m)) return emptyParts();
  return { hour: String(h % 12 || 12), minute: String(m).padStart(2, '0'), period: h < 12 ? 'AM' : 'PM' };
}

/** { hour: "4", minute: "30", period: "PM" } -> "16:30"; "" if not fully picked. */
export function fromParts({ hour, minute, period }: TimeParts): string {
  if (!hour || !minute) return '';
  const h = (Number(hour) % 12) + (period === 'PM' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${minute}`;
}

const partsEmpty = (p: TimeParts) => !p.hour && !p.minute;

/** Saved schedule -> form rows (always at least one row). */
export function toFormSlots(value: unknown): FormSlot[] {
  const slots = parseSchedule(value).map((s) => ({ date: s.date, from: toParts(s.from), to: toParts(s.to), title: s.title }));
  return slots.length ? slots : [emptyFormSlot()];
}

/**
 * Whether an end time doesn't come after its start ("HH:MM", 24-hour).
 * An evening start (6:00 PM or later) with an early-morning end (6:00 AM or
 * earlier) runs past midnight into the next day, e.g. 11:00 PM → 12:00 AM or
 * 10:00 PM → 1:00 AM, so that's allowed. Anything else ending before it starts
 * (e.g. 12:00 PM → 11:00 AM) is a mistake.
 */
export const endsTooEarly = (from: string, to: string) => {
  const overnight = from >= '18:00' && to <= '06:00';
  return to <= from && !overnight;
};

/** Rules for the date rows (all optional). */
export type ScheduleRules = {
  /** Earliest allowed date ("YYYY-MM-DD"). */
  minDate?: string;
  /** Message when a row is before `minDate`. */
  minDateMessage?: string;
  /** Dates that stay allowed even if before `minDate` (an event's existing dates when editing). */
  allowedDates?: string[];
  /** Every row must be filled in (no skipping empty rows). */
  requireAll?: boolean;
  /** Word used to name a row in messages, e.g. "اليوم" → "(اليوم 2)". Default "الموعد". */
  rowWord?: string;
};

/**
 * Form rows -> schedule to save. Completely empty rows are skipped unless
 * `requireAll`. Returns an error message (Arabic, shown in the form) if a row is
 * incomplete, its end time isn't after its start time, or its date breaks the rules.
 */
export function fromFormSlots(rows: FormSlot[], rules: ScheduleRules = {}): { schedule: ScheduleSlot[]; error: string | null } {
  const schedule: ScheduleSlot[] = [];
  const word = rules.rowWord ?? 'الموعد';
  for (const [i, row] of rows.entries()) {
    if (!rules.requireAll && !row.date && partsEmpty(row.from) && partsEmpty(row.to)) continue;
    const from = fromParts(row.from);
    const to = fromParts(row.to);
    const n = rows.length > 1 || rules.requireAll ? ` (${word} ${i + 1})` : '';
    if (!row.date || !from || !to) return { schedule, error: `من فضلك اختر التاريخ ووقت البداية والنهاية${n}.` };
    const allowed = rules.allowedDates?.includes(row.date);
    if (rules.minDate && row.date < rules.minDate && !allowed) {
      return { schedule, error: `${rules.minDateMessage ?? 'تاريخ الموعد لا يمكن أن يكون قبل تاريخ الحدث.'}${n}` };
    }
    if (endsTooEarly(from, to)) return { schedule, error: `وقت النهاية يجب أن يكون بعد وقت البداية${n}.` };
    schedule.push(subEvent(row.date, row.title ?? '', [{ from, to }]));
  }
  return { schedule, error: null };
}

/** A problem with one date row, to show under that row. */
export type RowIssue = {
  message: string;
  /** 'todo' = not filled in yet (gentle note), 'error' = something is wrong (red). */
  kind: 'todo' | 'error';
  /** Which part of the row it's about. */
  part: 'date' | 'time';
};

/**
 * Same rules as fromFormSlots, but checked for every row separately, so each
 * day can show its own message.
 */
export function rowIssues(rows: FormSlot[], rules: ScheduleRules = {}): (RowIssue | null)[] {
  const word = rules.rowWord ?? 'الموعد';
  return rows.map((row, i) => {
    const empty = !row.date && partsEmpty(row.from) && partsEmpty(row.to);
    if (empty && !rules.requireAll) return null;
    const from = fromParts(row.from);
    const to = fromParts(row.to);
    if (!row.date) return { kind: 'todo', part: 'date', message: `من فضلك اختر تاريخ ${word} ${i + 1}.` };
    if (rules.minDate && row.date < rules.minDate && !rules.allowedDates?.includes(row.date)) {
      return { kind: 'error', part: 'date', message: rules.minDateMessage ?? 'تاريخ الموعد لا يمكن أن يكون قبل تاريخ الحدث.' };
    }
    if (!from || !to) return { kind: 'todo', part: 'time', message: 'من فضلك اختر وقت البداية والنهاية.' };
    if (endsTooEarly(from, to)) {
      // 12:xx AM is midnight; people often mean 12:xx PM (noon).
      const midnight = row.to.hour === '12' && row.to.period === 'AM';
      return {
        kind: 'error',
        part: 'time',
        message: midnight
          ? 'وقت النهاية يجب أن يكون بعد وقت البداية. ملاحظة: 12 AM تعني منتصف الليل، أما الظهر فهو 12 PM.'
          : 'وقت النهاية يجب أن يكون بعد وقت البداية.',
      };
    }
    return null;
  });
}
