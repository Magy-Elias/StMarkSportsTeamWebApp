import type { EventGame } from '@/lib/types';

// Games plan per day of an event (Event Management), stored in the `day_plans`
// column in the same order as `schedule`. Older events kept one plan for the
// whole event in `leader` / `co_leader` / `games`; that counts as Day 1.

export type DayPlan = {
  /**
   * Team members assigned by the admin or the conference leader (public.users
   * ids): one leader and any number of co-leaders. They can change this day's
   * games. (Older plans may still list 2 leaders.)
   */
  leader_ids: string[];
  co_leader_ids: string[];
  /** Their names (or free text on older events), for display. */
  leaders: string[];
  co_leaders: string[];
  games: EventGame[];
};

/** Leaders per sub event: exactly 1. Co-leaders: no limit. */
export const MAX_LEADERS = 1;
export const MAX_CO_LEADERS = Infinity;

type PlanSource = { day_plans?: unknown; leader?: string | null; co_leader?: string | null; games?: unknown };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const strings = (...values: unknown[]): string[] =>
  values
    .flatMap((v): unknown[] => (Array.isArray(v) ? (v as unknown[]) : [v]))
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '');

/** Columns to load from the events table for parseDayPlans. */
export const DAY_PLAN_COLUMNS = 'day_plans, leader, co_leader, games';

/**
 * One saved plan. Lists (leader_ids, leaders…) or, from before lists, single
 * fields (leader_id, co_leader_id, co_leader2_id, leader…).
 */
function toPlan(p: Record<string, unknown>): DayPlan {
  return {
    leader_ids: Array.isArray(p.leader_ids) ? strings(p.leader_ids) : strings(p.leader_id),
    co_leader_ids: Array.isArray(p.co_leader_ids) ? strings(p.co_leader_ids) : strings(p.co_leader_id, p.co_leader2_id),
    leaders: Array.isArray(p.leaders) ? strings(p.leaders) : strings(p.leader),
    co_leaders: Array.isArray(p.co_leaders) ? strings(p.co_leaders) : strings(p.co_leader, p.co_leader2),
    games: Array.isArray(p.games) ? (p.games as unknown[]).filter(isObject) : [],
  };
}

/** An event's plans, one per day (Day 1 first). */
export function parseDayPlans(e: PlanSource): DayPlan[] {
  if (Array.isArray(e.day_plans) && e.day_plans.length) return e.day_plans.filter(isObject).map(toPlan);
  const games = Array.isArray(e.games) ? (e.games as unknown[]).filter(isObject) : [];
  if (e.leader || e.co_leader || games.length) return [toPlan({ leader: e.leader, co_leader: e.co_leader, games })];
  return [];
}

/** An empty plan (day with nothing assigned yet). */
export const emptyDayPlan = (): DayPlan => ({ leader_ids: [], co_leader_ids: [], leaders: [], co_leaders: [], games: [] });

/** Whether this team member is one of the day's leaders or co-leaders. */
export const leadsDay = (p: DayPlan | undefined, memberId: string | undefined) =>
  Boolean(memberId && p && (p.leader_ids.includes(memberId) || p.co_leader_ids.includes(memberId)));

/** "Mina, Peter" ('' when none). */
export const names = (list: string[] | undefined) => (list ?? []).join(', ');

/** Whether a day's plan has anything filled in. */
export const dayPlanFilled = (p: DayPlan) => Boolean(p.leaders.length || p.co_leaders.length || p.games.length);
