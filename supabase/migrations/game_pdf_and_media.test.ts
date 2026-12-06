// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';

// Runs the new save_day_games on an in-memory Postgres. The helpers it calls
// (my_member_id, can_manage_event, event_day_plans, plan_to_lists) are simple
// stand-ins; `allowed` decides whether the caller may edit.

const MIGRATION = readFileSync(fileURLToPath(new URL('./20261206000000_game_pdf_and_media.sql', import.meta.url)), 'utf8');
const EVENT = '00000000-0000-0000-0000-0000000000e1';

let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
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
    insert into public.events (id) values ('${EVENT}');
  `);
  await db.exec(MIGRATION);
});

const save = (games: unknown, day = 0) =>
  db.query('select public.save_day_games($1, $2, $3::jsonb)', [EVENT, day, JSON.stringify(games)]);

const gamesOf = async (day = 0) => {
  const { rows } = await db.query<{ g: unknown }>("select day_plans -> $2::int -> 'games' as g from public.events where id = $1", [EVENT, day]);
  return rows[0].g;
};

describe('save_day_games: PDF and image / video link', () => {
  it('keeps the PDF link, its name and the image / video link', async () => {
    await save([
      {
        name: ' Relay ',
        leader: 'Mina',
        pdf_url: 'https://x.supabase.co/storage/v1/object/public/game-files/e/1.pdf',
        pdf_name: 'Relay rules.pdf',
        media_url: ' https://youtu.be/abc ',
      },
    ]);
    expect(await gamesOf()).toEqual([
      {
        name: 'Relay',
        leader: 'Mina',
        description: null,
        tools: null,
        pdf_url: 'https://x.supabase.co/storage/v1/object/public/game-files/e/1.pdf',
        pdf_name: 'Relay rules.pdf',
        media_url: 'https://youtu.be/abc',
      },
    ]);
  });

  it('games without attachments look the same as before', async () => {
    await save([{ name: 'Relay', pdf_url: '', media_url: '  ' }]);
    expect(await gamesOf()).toEqual([{ name: 'Relay', leader: null, description: null, tools: null }]);
  });

  it('drops links that are not web addresses (and a file name without a file)', async () => {
    await save([{ name: 'Relay', pdf_url: 'javascript:alert(1)', pdf_name: 'x.pdf', media_url: 'youtube.com/x' }]);
    expect(await gamesOf()).toEqual([{ name: 'Relay', leader: null, description: null, tools: null }]);
  });

  it('keeps the order of games and ignores unknown fields', async () => {
    await save([{ name: 'B', secret: 'x' }, { name: 'A' }, 'not a game']);
    expect(((await gamesOf()) as { name: string }[]).map((g) => g.name)).toEqual(['B', 'A']);
    expect(JSON.stringify(await gamesOf())).not.toContain('secret');
  });

  it('still refuses people who may not edit the sub event', async () => {
    await db.exec('update allowed set ok = false');
    await expect(save([{ name: 'Relay' }])).rejects.toThrow(/Only the admin/);
  });
});
