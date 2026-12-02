import { describe, expect, it } from 'vitest';
import {
  emptyFormSlot,
  endsTooEarly,
  firstStart,
  formatRange,
  formatTime,
  formatTimes,
  fromFormSlots,
  fromParts,
  orderedTimes,
  parseSchedule,
  rowIssues,
  sortedTimes,
  subEvent,
  subEventName,
  toFormSlots,
  toParts,
} from '@/lib/schedule';

describe('subEvent', () => {
  it('builds a sub event whose from / to repeat the first time slot', () => {
    expect(
      subEvent('2026-12-20', 'Reflection 1', [
        { from: '16:00', to: '17:00' },
        { from: '18:00', to: '19:00' },
      ]),
    ).toEqual({
      date: '2026-12-20',
      title: 'Reflection 1',
      from: '16:00',
      to: '17:00',
      times: [
        { from: '16:00', to: '17:00' },
        { from: '18:00', to: '19:00' },
      ],
    });
  });

  it('leaves from / to empty when there are no time slots', () => {
    expect(subEvent('2026-12-20', '', [])).toMatchObject({ from: '', to: '' });
  });
});

describe('parseSchedule', () => {
  it('reads sub events with several time slots', () => {
    const saved = [
      {
        date: '2026-12-20',
        title: 'Reflection 1',
        from: '16:00',
        to: '17:00',
        times: [
          { from: '16:00', to: '17:00' },
          { from: '18:00', to: '19:30' },
        ],
      },
    ];
    expect(parseSchedule(saved)).toEqual(saved);
  });

  it('turns an older entry (only from / to) into a sub event with one time slot', () => {
    expect(parseSchedule([{ date: '2026-12-20', from: '16:00', to: '17:00' }])).toEqual([
      { date: '2026-12-20', title: '', from: '16:00', to: '17:00', times: [{ from: '16:00', to: '17:00' }] },
    ]);
  });

  it('falls back to from / to when times is empty or not a list', () => {
    const [a, b] = parseSchedule([
      { date: '2026-12-20', from: '10:00', to: '11:00', times: [] },
      { date: '2026-12-21', from: '12:00', to: '13:00', times: 'oops' },
    ]);
    expect(a.times).toEqual([{ from: '10:00', to: '11:00' }]);
    expect(b.times).toEqual([{ from: '12:00', to: '13:00' }]);
  });

  it('drops broken time slots and keeps the good ones', () => {
    const [s] = parseSchedule([
      { date: '2026-12-20', from: '10:00', to: '11:00', times: [{ from: '10:00' }, null, { from: '14:00', to: '15:00' }] },
    ]);
    expect(s.times).toEqual([{ from: '14:00', to: '15:00' }]);
    // from / to follow the first remaining slot.
    expect(s).toMatchObject({ from: '14:00', to: '15:00' });
  });

  it('allows two sub events on the same date and keeps their order', () => {
    const list = parseSchedule([
      subEvent('2026-12-20', 'Reflection 2', [{ from: '18:00', to: '19:00' }]),
      subEvent('2026-12-20', 'Reflection 1', [{ from: '10:00', to: '11:00' }]),
    ]);
    expect(list.map((s) => s.title)).toEqual(['Reflection 2', 'Reflection 1']);
    expect(list.map((s) => s.date)).toEqual(['2026-12-20', '2026-12-20']);
  });

  it('reads the JSON string the old form sent', () => {
    expect(parseSchedule(JSON.stringify([{ date: '2026-12-20', from: '16:00', to: '17:00' }]))).toHaveLength(1);
  });

  it.each([null, undefined, '', 'not json', 42, {}, [null, 1, 'x', { date: '2026-12-20' }]])(
    'returns no sub events for unusable input %#',
    (value) => {
      expect(parseSchedule(value)).toEqual([]);
    },
  );
});

describe('station name and area', () => {
  it('keeps them through save and read, trimmed; empty ones are left out', () => {
    const s = subEvent('2026-12-20', 'Goal', [
      { from: '10:00', to: '11:00', area: ' Hall 1 ' },
      { from: '12:00', to: '13:00', area: '' },
    ], ' Station A ');
    expect(s).toEqual({
      date: '2026-12-20',
      station: 'Station A',
      title: 'Goal',
      from: '10:00',
      to: '11:00',
      times: [{ from: '10:00', to: '11:00', area: 'Hall 1' }, { from: '12:00', to: '13:00' }],
    });
    expect(parseSchedule([s])).toEqual([s]);
    expect(subEvent('2026-12-20', 'Goal', [{ from: '10:00', to: '11:00' }], '  ')).not.toHaveProperty('station');
  });

  it('ignores a station or area that is not text', () => {
    const [s] = parseSchedule([{ date: '2026-12-20', from: '10:00', to: '11:00', station: 5, times: [{ from: '10:00', to: '11:00', area: {} }] }]);
    expect(s).not.toHaveProperty('station');
    expect(s.times).toEqual([{ from: '10:00', to: '11:00' }]);
  });

  it('shows the area after its time slot', () => {
    const s = subEvent('2026-12-20', '', [
      { from: '18:00', to: '19:00' },
      { from: '09:00', to: '10:00', area: 'Hall 1' },
    ]);
    expect(formatTimes(s)).toBe('9:00 AM – 10:00 AM (Hall 1), 6:00 PM – 7:00 PM');
  });

  it('names a sub event by station and goal', () => {
    expect(subEventName({ station: 'Station A', title: 'Goal' })).toBe('Station A · Goal');
    expect(subEventName({ title: 'Goal' })).toBe('Goal');
    expect(subEventName({ station: 'Station A', title: '' })).toBe('Station A');
    expect(subEventName(undefined)).toBe('');
  });
});

describe('times', () => {
  it('formats 24-hour times as 12-hour', () => {
    expect(formatTime('00:05')).toBe('12:05 AM');
    expect(formatTime('12:00')).toBe('12:00 PM');
    expect(formatTime('16:30')).toBe('4:30 PM');
    expect(formatTime('bad')).toBe('');
  });

  it('formats one range', () => {
    expect(formatRange({ from: '16:30', to: '18:00' })).toBe('4:30 PM – 6:00 PM');
  });

  it('formats all of a sub event’s time slots, earliest first', () => {
    const s = subEvent('2026-12-20', '', [
      { from: '18:00', to: '19:00' },
      { from: '09:00', to: '10:30' },
    ]);
    expect(formatTimes(s)).toBe('9:00 AM – 10:30 AM, 6:00 PM – 7:00 PM');
    expect(sortedTimes(s.times).map((t) => t.from)).toEqual(['09:00', '18:00']);
    expect(firstStart(s)).toBe('09:00');
  });

  it('does not reorder the saved list when sorting', () => {
    const times = [
      { from: '18:00', to: '19:00' },
      { from: '09:00', to: '10:00' },
    ];
    sortedTimes(times);
    expect(times[0].from).toBe('18:00');
  });

  it('firstStart is empty for a sub event without times', () => {
    expect(firstStart({ times: [] })).toBe('');
  });

  it('shows ranges saved the wrong way round earliest first, but keeps overnight ones', () => {
    expect(orderedTimes({ from: '12:00', to: '11:00' })).toEqual({ from: '11:00', to: '12:00' });
    expect(orderedTimes({ from: '22:00', to: '01:00' })).toEqual({ from: '22:00', to: '01:00' });
    expect(firstStart({ times: [{ from: '12:00', to: '11:00' }] })).toBe('11:00');
  });

  it('endsTooEarly: end must be after start, except evening → early morning', () => {
    expect(endsTooEarly('10:00', '11:00')).toBe(false);
    expect(endsTooEarly('10:00', '10:00')).toBe(true);
    expect(endsTooEarly('12:00', '11:00')).toBe(true);
    expect(endsTooEarly('23:00', '00:00')).toBe(false);
    expect(endsTooEarly('22:00', '01:00')).toBe(false);
    expect(endsTooEarly('17:00', '01:00')).toBe(true);
  });
});

describe('form time parts', () => {
  it('converts both ways', () => {
    expect(toParts('16:30')).toEqual({ hour: '4', minute: '30', period: 'PM' });
    expect(toParts('00:15')).toEqual({ hour: '12', minute: '15', period: 'AM' });
    expect(toParts('')).toEqual({ hour: '', minute: '', period: 'AM' });
    expect(fromParts({ hour: '4', minute: '30', period: 'PM' })).toBe('16:30');
    expect(fromParts({ hour: '12', minute: '00', period: 'AM' })).toBe('00:00');
    expect(fromParts({ hour: '12', minute: '00', period: 'PM' })).toBe('12:00');
    expect(fromParts({ hour: '4', minute: '', period: 'PM' })).toBe('');
  });

  it('toFormSlots always gives at least one row', () => {
    expect(toFormSlots([])).toEqual([emptyFormSlot()]);
    expect(toFormSlots([{ date: '2026-12-20', from: '16:00', to: '17:00', title: 'A' }])).toEqual([
      { date: '2026-12-20', title: 'A', from: toParts('16:00'), to: toParts('17:00') },
    ]);
  });

  it('fromFormSlots saves rows as sub events with one time slot', () => {
    const rows = toFormSlots([{ date: '2026-12-20', from: '16:00', to: '17:00', title: 'A' }]);
    expect(fromFormSlots(rows)).toEqual({ schedule: [subEvent('2026-12-20', 'A', [{ from: '16:00', to: '17:00' }])], error: null });
  });

  it('fromFormSlots skips empty rows unless every row is required', () => {
    expect(fromFormSlots([emptyFormSlot()])).toEqual({ schedule: [], error: null });
    expect(fromFormSlots([emptyFormSlot()], { requireAll: true }).error).toMatch(/من فضلك اختر التاريخ/);
  });

  it('fromFormSlots reports dates too early and times the wrong way round', () => {
    const early = toFormSlots([{ date: '2026-12-01', from: '16:00', to: '17:00' }]);
    expect(fromFormSlots(early, { minDate: '2026-12-10' }).error).toBeTruthy();
    expect(fromFormSlots(early, { minDate: '2026-12-10', allowedDates: ['2026-12-01'] }).error).toBeNull();
    const backwards = toFormSlots([{ date: '2026-12-20', from: '17:00', to: '16:00' }]);
    expect(fromFormSlots(backwards).error).toMatch(/وقت النهاية/);
  });

  it('rowIssues gives each row its own message', () => {
    const rows = [
      emptyFormSlot(),
      { ...emptyFormSlot(), date: '2026-12-20' },
      ...toFormSlots([{ date: '2026-12-20', from: '12:00', to: '00:30' }]),
      ...toFormSlots([{ date: '2026-12-20', from: '10:00', to: '11:00' }]),
    ];
    const issues = rowIssues(rows);
    expect(issues[0]).toBeNull();
    expect(issues[1]).toMatchObject({ kind: 'todo', part: 'time' });
    // 12:30 AM end: hints that noon is 12 PM.
    expect(issues[2]).toMatchObject({ kind: 'error', part: 'time' });
    expect(issues[2]?.message).toMatch(/12 PM/);
    expect(issues[3]).toBeNull();
    expect(rowIssues([{ ...emptyFormSlot(), date: '2026-12-01' }], { minDate: '2026-12-10' })[0]).toMatchObject({
      kind: 'error',
      part: 'date',
    });
  });
});
