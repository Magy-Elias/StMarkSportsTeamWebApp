// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';

// Runs the "done" migration on an in-memory Postgres, after the one before it.
// Stand-ins: auth.jwt() returns the email in `who`; can_manage_event reads
// `allowed`; my_member_id is null (access through can_manage_event).

const sql = (f: string) => readFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), 'utf8');
const EVENT = '00000000-0000-0000-0000-0000000000e1';
const REVIEWER = 'games@example.com';
const UUID = /^[0-9a-f-]{36}$/;

type Game = Record<string, unknown> & { id: string };
let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table who (email text);
    insert into who values ('leader@example.com');
    create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('email', (select email from who)) $$;
    create role anon; create role authenticated;
    create table public.events (
      id uuid primary key, day_plans jsonb default '[]', leader text, co_leader text, games jsonb default '[]'
    );
    create table allowed (ok boolean);
    insert into allowed values (true);
    create function public.my_member_id() returns uuid language sql as 'select null::uuid';
    create function public.can_manage_event(uuid) returns boolean language sql as 'select ok from allowed';
    create function public.plan_to_lists(p jsonb) returns jsonb language sql as $$ select coalesce(p, '{}'::jsonb) $$;
    create function public.event_day_plans(p_event_id uuid, p_day int) returns jsonb language plpgsql as $$
    declare plans jsonb;
    begin
      select coalesce(day_plans, '[]') into plans from public.events where id = p_event_id;
      while jsonb_array_length(plans) <= p_day loop plans := plans || '[{"games": []}]'::jsonb; end loop;
      return plans;
    end $$;
    -- An event saved before ids, with two games.
    insert into public.events (id, day_plans) values ('${EVENT}', '[{"games": [{"name": "Relay"}, {"name": "Tag"}]}]');
  `);
  await db.exec(sql('20261206000000_game_pdf_and_media.sql'));
  await db.exec(sql('20261207000000_games_done.sql'));
  await db.exec(`update public.app_settings set value = '${REVIEWER}' where key = 'games_email'`);
});

const as = (email: string) => db.query('update who set email = $1', [email]);
const gamesOf = async (): Promise<Game[]> => {
  const { rows } = await db.query<{ g: Game[] }>("select day_plans -> 0 -> 'games' as g from public.events where id = $1", [EVENT]);
  return rows[0].g;
};
const save = async (games: unknown) => {
  const { rows } = await db.query<{ r: Game[] }>('select public.save_day_games($1, 0, $2::jsonb) as r', [EVENT, JSON.stringify(games)]);
  return rows[0].r;
};
const markDone = (id: string, done = true) => db.query('select public.set_game_done($1, 0, $2, $3)', [EVENT, id, done]);

describe('game ids', () => {
  it('gives every existing game an id', async () => {
    const games = await gamesOf();
    expect(games.map((g) => g.name)).toEqual(['Relay', 'Tag']);
    for (const g of games) expect(g.id).toMatch(UUID);
  });

  it('saving keeps known ids, gives new games new ones, and returns the saved games', async () => {
    const [relay] = await gamesOf();
    const saved = await save([{ ...relay, tools: 'Cones' }, { name: 'New' }]);
    expect(saved[0]).toMatchObject({ id: relay.id, name: 'Relay', tools: 'Cones' });
    expect(saved[1].id).toMatch(UUID);
    expect(saved[1].id).not.toBe(relay.id);
    expect(await gamesOf()).toEqual(saved);
  });

  it('an unknown or repeated id is not trusted', async () => {
    const [relay] = await gamesOf();
    const saved = await save([{ ...relay }, { ...relay, name: 'Copy' }, { id: 'not-an-id', name: 'X' }]);
    expect(saved[0].id).toBe(relay.id);
    expect(new Set(saved.map((g) => g.id)).size).toBe(3);
  });
});

describe('marking games done', () => {
  it('only the games reviewer can mark or un-mark', async () => {
    const [relay] = await gamesOf();
    await expect(markDone(relay.id)).rejects.toThrow(/Only the games reviewer/);
    await as('GAMES@example.com');
    await markDone(relay.id);
    expect((await gamesOf())[0]).toMatchObject({ id: relay.id, done: true, done_by: REVIEWER });
    await markDone(relay.id, false);
    expect((await gamesOf())[0]).not.toHaveProperty('done');
  });

  it('nobody is the reviewer until the setting is filled in', async () => {
    await db.exec("update public.app_settings set value = null where key = 'games_email'");
    await as('');
    const [relay] = await gamesOf();
    await expect(markDone(relay.id)).rejects.toThrow(/Only the games reviewer/);
  });

  it('says when the game is gone', async () => {
    await as(REVIEWER);
    await expect(markDone('00000000-0000-0000-0000-000000000000')).rejects.toThrow(/Game not found/);
  });
});

describe('a done game is locked', () => {
  let relay: Game;
  beforeEach(async () => {
    [relay] = await gamesOf();
    await as(REVIEWER);
    await markDone(relay.id);
    await as('leader@example.com');
  });

  it('saving keeps it exactly as it was, even if the form sent changes', async () => {
    const before = (await gamesOf())[0];
    const saved = await save([{ ...relay, name: 'Changed', tools: 'New tools', done: false }, { name: 'Tag' }]);
    expect(saved[0]).toEqual(before);
  });

  it('can’t be deleted', async () => {
    await expect(save([{ name: 'Tag' }])).rejects.toThrow(/Relay" is marked done and can't be deleted/);
    expect((await gamesOf())[0]).toMatchObject({ id: relay.id, done: true });
  });

  it('other games can still be changed', async () => {
    const [, tag] = await gamesOf();
    const saved = await save([relay, { ...tag, tools: 'Balls' }]);
    expect(saved[1]).toMatchObject({ id: tag.id, tools: 'Balls' });
  });

  it('can’t be changed by writing the column directly (the admin included)', async () => {
    await expect(
      db.query(`update public.events set day_plans = jsonb_set(day_plans, '{0,games,0,name}', '"Hacked"') where id = $1`, [EVENT]),
    ).rejects.toThrow(/can't be changed/);
    await expect(db.query(`update public.events set day_plans = '[]' where id = $1`, [EVENT])).rejects.toThrow(/can't be deleted/);
    await expect(
      db.query(`update public.events set day_plans = jsonb_set(day_plans, '{0,games,0,done}', 'false') where id = $1`, [EVENT]),
    ).rejects.toThrow(/Only the games reviewer can un-mark/);
  });

  it('a game can’t be marked done by anyone else, even directly', async () => {
    await expect(
      db.query(`update public.events set day_plans = jsonb_set(day_plans, '{0,games,1,done}', 'true') where id = $1`, [EVENT]),
    ).rejects.toThrow(/Only the games reviewer can mark/);
  });

  it('the reviewer can un-mark it, then it can be edited again', async () => {
    await as(REVIEWER);
    await markDone(relay.id, false);
    await as('leader@example.com');
    const saved = await save([{ ...relay, name: 'Relay 2' }]);
    expect(saved[0]).toMatchObject({ id: relay.id, name: 'Relay 2' });
  });
});
