import { describe, expect, it } from 'vitest';
import { dayPlanFilled, emptyDayPlan, leadsDay, names, parseDayPlans } from '@/lib/dayPlans';
import { displayStatus, hasGamesPlan, lastEventDate } from '@/lib/status';
import { conferenceOf, eventDates, formatConferenceDates, type Conference } from '@/lib/conferences';
import { buildAnalytics, type AnalyticsEvent } from '@/lib/analytics';
import { subEvent } from '@/lib/schedule';

// An event with two sub events on the same date and one on the next day.
const schedule = [
  subEvent('2026-12-20', 'Reflection 1', [
    { from: '10:00', to: '11:00' },
    { from: '12:00', to: '13:00' },
  ]),
  subEvent('2026-12-20', 'Reflection 2', [{ from: '16:00', to: '17:00' }]),
  subEvent('2026-12-21', 'Reflection 1', [{ from: '10:00', to: '11:00' }]),
];

describe('day plans (one games plan per sub event)', () => {
  it('reads one plan per sub event, in order', () => {
    const plans = parseDayPlans({
      day_plans: [
        { leader_ids: ['u1'], leaders: ['Mina'], co_leader_ids: [], co_leaders: [], games: [{ name: 'Football' }] },
        { leader_ids: ['u2'], leaders: ['Peter'], co_leader_ids: ['u3'], co_leaders: ['Mark'], games: [] },
      ],
    });
    expect(plans.map((p) => p.leaders)).toEqual([['Mina'], ['Peter']]);
    expect(plans[1].co_leader_ids).toEqual(['u3']);
    expect(plans[0].games).toEqual([{ name: 'Football' }]);
  });

  it('reads plans saved before lists (single leader fields)', () => {
    const [p] = parseDayPlans({
      day_plans: [{ leader_id: 'u1', leader: 'Mina', co_leader_id: 'u2', co_leader2_id: 'u3', co_leader: 'A', co_leader2: 'B' }],
    });
    expect(p).toMatchObject({ leader_ids: ['u1'], leaders: ['Mina'], co_leader_ids: ['u2', 'u3'], co_leaders: ['A', 'B'] });
  });

  it('treats the old event-wide plan as the first sub event', () => {
    const plans = parseDayPlans({ day_plans: [], leader: 'Mina', co_leader: null, games: [{ name: 'Relay' }] });
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ leaders: ['Mina'], co_leaders: [], games: [{ name: 'Relay' }] });
    expect(parseDayPlans({ day_plans: [], games: [] })).toEqual([]);
  });

  it('knows who leads a sub event and whether it is filled in', () => {
    const [p] = parseDayPlans({ day_plans: [{ leader_ids: ['u1'], co_leader_ids: ['u2'], leaders: ['Mina'] }] });
    expect(leadsDay(p, 'u1')).toBe(true);
    expect(leadsDay(p, 'u2')).toBe(true);
    expect(leadsDay(p, 'u9')).toBe(false);
    expect(leadsDay(p, undefined)).toBe(false);
    expect(leadsDay(undefined, 'u1')).toBe(false);
    expect(dayPlanFilled(p)).toBe(true);
    expect(dayPlanFilled(emptyDayPlan())).toBe(false);
    expect(names(['Mina', 'Peter'])).toBe('Mina, Peter');
    expect(names(undefined)).toBe('');
  });
});

describe('status', () => {
  it('uses the latest sub event date as the last day', () => {
    expect(lastEventDate({ event_date: '2026-12-20', schedule })).toBe('2026-12-21');
    expect(lastEventDate({ event_date: '2026-12-20', schedule: [] })).toBe('2026-12-20');
  });

  it('is completed only after the last sub event date', () => {
    const e = { status: 'approved', event_date: '2026-12-20', schedule };
    expect(displayStatus(e, '2026-12-21')).toBe('approved');
    expect(displayStatus(e, '2026-12-22')).toBe('completed');
    expect(displayStatus({ ...e, status: 'completed' }, '2026-12-01')).toBe('approved');
    expect(displayStatus({ ...e, status: 'pending' }, '2027-01-01')).toBe('pending');
    expect(displayStatus({ ...e, status: 'declined' }, '2027-01-01')).toBe('declined');
  });

  it('has a games plan when any sub event has one', () => {
    expect(hasGamesPlan({ day_plans: [{}, { leaders: ['Mina'] }] })).toBe(true);
    expect(hasGamesPlan({ day_plans: [{}, {}] })).toBe(false);
  });
});

describe('conferences', () => {
  const conferences: Conference[] = [
    { id: 'c2', name: 'Later', start_date: '2027-01-01', end_date: '2027-01-05', leader_id: null },
    { id: 'c1', name: 'Winter', start_date: '2026-12-21', end_date: '2026-12-23', leader_id: 'u1' },
  ];

  it('lists each date once, even when sub events share a date', () => {
    expect(eventDates({ event_date: '2026-12-20', schedule }).sort()).toEqual(['2026-12-20', '2026-12-21']);
  });

  it('finds the conference that any sub event falls in (conference events only)', () => {
    expect(conferenceOf({ category: 'conference', event_date: '2026-12-20', schedule }, conferences)?.id).toBe('c1');
    expect(conferenceOf({ category: 'one_day', event_date: '2026-12-20', schedule }, conferences)).toBeUndefined();
    expect(conferenceOf({ category: 'conference', event_date: '2026-11-01', schedule: [] }, conferences)).toBeUndefined();
  });

  it('formats conference dates', () => {
    expect(formatConferenceDates({ start_date: '2026-12-18', end_date: '2026-12-20' })).toBe('18 Dec – 20 Dec 2026');
    expect(formatConferenceDates({ start_date: '2026-12-18', end_date: '2026-12-18' })).toBe('18 Dec 2026');
  });
});

describe('analytics', () => {
  const base: AnalyticsEvent = {
    id: 'e1',
    title: 'موتمر ابتدائي',
    created_at: '2026-11-01T10:00:00Z',
    event_date: '2026-12-20',
    status: 'approved',
    location: 'Hall',
    participants_count: 40,
    category: 'conference',
    schedule,
  };

  it('counts event days once per date, not once per sub event', () => {
    const a = buildAnalytics([base], '2026-12-01');
    expect(a.totals.eventDays).toBe(2);
    expect(a.totals.upcoming).toBe(1);
    expect(a.totals.participants).toBe(40);
  });
});
