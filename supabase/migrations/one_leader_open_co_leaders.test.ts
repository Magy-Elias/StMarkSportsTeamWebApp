// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';

// Runs the new assign_day_leaders on an in-memory Postgres. The helpers it
// calls (can_manage_event, event_day_plans, plan_to_lists) are simple stand-ins.

const MIGRATION = readFileSync(
  fileURLToPath(new URL('./20261202000003_one_leader_open_co_leaders.sql', import.meta.url)),
  'utf8',
);
const EVENT = '00000000-0000-0000-0000-0000000000e1';
const people = Array.from({ length: 6 }, (_, i) => `00000000-0000-0000-0000-00000000000${i + 1}`);

let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create table public.users (id uuid primary key, full_name text);
    create table public.events (
      id uuid primary key, day_plans jsonb default '[]', leader text, co_leader text, games jsonb default '[]'
    );
    create function public.can_manage_event(uuid) returns boolean language sql as 'select true';
    create function public.plan_to_lists(p jsonb) returns jsonb language sql as $$ select coalesce(p, '{}'::jsonb) $$;
    create function public.event_day_plans(p_event_id uuid, p_day int) returns jsonb language plpgsql as $$
    declare plans jsonb;
    begin
      select coalesce(day_plans, '[]') into plans from public.events where id = p_event_id;
      while jsonb_array_length(plans) <= p_day loop plans := plans || '[{"games": []}]'::jsonb; end loop;
      return plans;
    end $$;
    insert into public.events (id) values ('${EVENT}');
    insert into public.users values ${people.map((id, i) => `('${id}', 'P${i + 1}')`).join(',')};
  `);
  await db.exec(MIGRATION);
});

const assign = (leaders: string[], coLeaders: string[], day = 0) =>
  db.query('select public.assign_day_leaders($1, $2, $3::uuid[], $4::uuid[])', [EVENT, day, leaders, coLeaders]);

const planOf = async (day = 0) => {
  const { rows } = await db.query<{ p: Record<string, unknown> }>('select day_plans -> $2::int as p from public.events where id = $1', [EVENT, day]);
  return rows[0].p;
};

describe('assign_day_leaders: one leader, any number of co-leaders', () => {
  it('saves one leader with five co-leaders', async () => {
    await assign([people[0]], people.slice(1));
    expect(await planOf()).toMatchObject({
      leader_ids: [people[0]],
      leaders: ['P1'],
      co_leader_ids: people.slice(1),
      co_leaders: ['P2', 'P3', 'P4', 'P5', 'P6'],
    });
  });

  it('saves a leader with no co-leaders', async () => {
    await assign([people[0]], []);
    expect(await planOf()).toMatchObject({ leader_ids: [people[0]], co_leader_ids: [] });
  });

  it('rejects two leaders, or none', async () => {
    await expect(assign([people[0], people[1]], [])).rejects.toThrow('Choose one leader');
    await expect(assign([], [people[1]])).rejects.toThrow('Choose one leader');
  });

  it('still rejects the same person twice', async () => {
    await expect(assign([people[0]], [people[1], people[0]])).rejects.toThrow('only be chosen once');
  });

  it('keeps each sub event separate', async () => {
    await assign([people[0]], [people[1]], 0);
    await assign([people[2]], [], 1);
    expect(await planOf(0)).toMatchObject({ leader_ids: [people[0]] });
    expect(await planOf(1)).toMatchObject({ leader_ids: [people[2]] });
  });
});
