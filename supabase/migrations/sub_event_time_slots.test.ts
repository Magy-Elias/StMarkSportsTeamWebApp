// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseSchedule } from '@/lib/schedule';

// Runs the sub event migrations on an in-memory Postgres with just the events
// columns they touch, in the same order Supabase applies them.

const sql = (file: string) => readFileSync(fileURLToPath(new URL(`./${file}`, import.meta.url)), 'utf8');
const FIRST = sql('20261202000000_sub_event_time_slots.sql');
const FIX = sql('20261202000001_fix_sub_event_time_slots_backfill.sql');
const MIGRATION = `${FIRST}\n${FIX}`;

/** Rebuilds each entry as it was before the migration (the query given to the team). */
const BEFORE_MIGRATION = `
  select e.id, (
    select jsonb_agg(
      case
        when jsonb_typeof(s) = 'object'
          and jsonb_array_length(coalesce(s -> 'times', '[]')) = 1
          and s -> 'times' -> 0 = jsonb_build_object('from', s -> 'from', 'to', s -> 'to')
        then (s - 'times') - case when s ->> 'title' = '' then 'title' else '' end
        else s
      end
      order by n
    )
    from jsonb_array_elements(e.schedule) with ordinality as t(s, n)
  ) as schedule
  from public.events e
  where jsonb_typeof(e.schedule) = 'array' and e.schedule <> '[]'::jsonb
  order by e.id`;

const oldEntry = { date: '2026-12-20', from: '16:00', to: '17:00' };
const oldWithGoal = { date: '2026-12-21', from: '09:00', to: '10:00', title: 'Reflection 1' };
const newEntry = {
  date: '2026-12-20',
  title: 'Reflection 2',
  from: '10:00',
  to: '11:00',
  times: [
    { from: '10:00', to: '11:00' },
    { from: '12:00', to: '13:00' },
  ],
};

let db: PGlite;

async function insert(id: string, schedule: unknown) {
  await db.query('insert into public.events (id, schedule) values ($1, $2::jsonb)', [id, JSON.stringify(schedule)]);
}
async function scheduleOf(id: string) {
  const { rows } = await db.query<{ schedule: unknown }>('select schedule from public.events where id = $1', [id]);
  return rows[0].schedule;
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create table public.events (
      id text primary key,
      general_goal text,
      schedule jsonb not null default '[]'::jsonb check (jsonb_typeof(schedule) = 'array')
    );`);
});

describe('sub event time slots migration', () => {
  it('the first migration alone skipped older entries (why the fix exists)', async () => {
    await insert('a', [oldEntry]);
    await db.exec(FIRST);
    expect(await scheduleOf('a')).toEqual([oldEntry]);
    await db.exec(FIX);
    expect(await scheduleOf('a')).toEqual([{ ...oldEntry, title: '', times: [{ from: '16:00', to: '17:00' }] }]);
  });

  it('fills entries whose times is empty or not a list', async () => {
    await insert('a', [
      { ...oldEntry, times: [] },
      { ...oldEntry, times: 'oops' },
    ]);
    await db.exec(MIGRATION);
    expect(await scheduleOf('a')).toEqual([
      { ...oldEntry, title: '', times: [{ from: '16:00', to: '17:00' }] },
      { ...oldEntry, title: '', times: [{ from: '16:00', to: '17:00' }] },
    ]);
  });

  it('gives older entries a one-slot times list and an empty goal', async () => {
    await insert('a', [oldEntry, oldWithGoal]);
    await db.exec(MIGRATION);
    expect(await scheduleOf('a')).toEqual([
      { ...oldEntry, title: '', times: [{ from: '16:00', to: '17:00' }] },
      { ...oldWithGoal, times: [{ from: '09:00', to: '10:00' }] },
    ]);
  });

  it('leaves entries that already have time slots, and empty schedules, alone', async () => {
    await insert('a', [newEntry, oldEntry]);
    await insert('b', []);
    await db.exec(MIGRATION);
    const [first, second] = (await scheduleOf('a')) as unknown[];
    expect(first).toEqual(newEntry);
    expect(second).toMatchObject({ times: [{ from: '16:00', to: '17:00' }] });
    expect(await scheduleOf('b')).toEqual([]);
  });

  it('keeps the order of sub events, including ones on the same date', async () => {
    const list = ['C', 'A', 'B'].map((title, i) => ({ date: '2026-12-20', from: `1${i}:00`, to: `1${i}:30`, title }));
    await insert('a', list);
    await db.exec(MIGRATION);
    expect(((await scheduleOf('a')) as { title: string }[]).map((s) => s.title)).toEqual(['C', 'A', 'B']);
  });

  it('is safe to run twice', async () => {
    await insert('a', [oldEntry, newEntry]);
    await db.exec(MIGRATION);
    const once = await scheduleOf('a');
    await db.exec(MIGRATION);
    expect(await scheduleOf('a')).toEqual(once);
  });

  it('reads the same in the app before and after', async () => {
    const before = [oldEntry, oldWithGoal, newEntry];
    await insert('a', before);
    await db.exec(MIGRATION);
    expect(parseSchedule(await scheduleOf('a'))).toEqual(parseSchedule(before));
  });

  it('updates the column comments', async () => {
    await db.exec(MIGRATION);
    const { rows } = await db.query<{ c: string }>(
      `select col_description('public.events'::regclass, attnum) as c
       from pg_attribute where attrelid = 'public.events'::regclass and attname = 'schedule'`,
    );
    expect(rows[0].c).toMatch(/^Sub events:/);
  });

  it('the "before migration" query gives back the original data', async () => {
    await insert('a', [oldEntry, oldWithGoal, newEntry]);
    await insert('b', [{ ...oldEntry, title: 'Kept' }]);
    await db.exec(MIGRATION);
    const { rows } = await db.query<{ id: string; schedule: unknown }>(BEFORE_MIGRATION);
    expect(rows).toEqual([
      { id: 'a', schedule: [oldEntry, oldWithGoal, newEntry] },
      { id: 'b', schedule: [{ ...oldEntry, title: 'Kept' }] },
    ]);
  });
});
