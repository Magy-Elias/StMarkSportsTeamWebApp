import { describe, expect, it } from 'vitest';
import { buildAssignmentEmail, buildGamesChangedEmail, buildNewEventEmail, buildStatusEmail, buildUpdatedEmail } from './template';

const event = {
  id: 'e1',
  title: 'موتمر ابتدائي',
  status: 'approved',
  event_date: '2026-12-20',
  responsible_person: 'Mina',
  email: 'mina@example.com',
  schedule: [
    {
      date: '2026-12-20',
      title: 'Reflection 1',
      from: '18:00',
      to: '19:00',
      // Saved out of order: shown earliest first.
      times: [
        { from: '18:00', to: '19:00' },
        { from: '10:00', to: '11:30' },
      ],
    },
    { date: '2026-12-20', title: 'Reflection 2', from: '16:00', to: '17:00', times: [{ from: '16:00', to: '17:00' }] },
    // Saved before time slots.
    { date: '2026-12-21', from: '09:00', to: '10:00' },
  ],
};

describe('event details in emails', () => {
  it('lists every sub event with its goal and all its time slots', () => {
    const { text, html } = buildStatusEmail(event, 'https://site.test');
    expect(text).toContain('الحدث الفرعي 1: Reflection 1 — ');
    expect(text).toContain('10:00 AM – 11:30 AM, 6:00 PM – 7:00 PM');
    expect(text).toContain('الحدث الفرعي 2: Reflection 2 — ');
    expect(text).toContain('4:00 PM – 5:00 PM');
    // Older entry: its from / to is its one time slot, no goal.
    expect(text).toMatch(/الحدث الفرعي 3: [^—\n]*9:00 AM – 10:00 AM/);
    expect(html).toContain('10:00 AM – 11:30 AM, 6:00 PM – 7:00 PM');
  });

  it('shows the station name and each time slot’s area, escaped in the HTML', () => {
    const withPlaces = {
      ...event,
      schedule: [{ ...event.schedule[1], station: 'Station <A>', times: [{ from: '16:00', to: '17:00', area: 'Hall & 1' }] }],
    };
    const { text, html } = buildStatusEmail(withPlaces, '');
    expect(text).toContain('التاريخ والوقت: Station <A> · Reflection 2 — ');
    expect(text).toContain('4:00 PM – 5:00 PM (Hall & 1)');
    expect(html).toContain('Station &lt;A&gt; · Reflection 2');
    expect(html).toContain('(Hall &amp; 1)');
  });

  it('labels a single sub event as date and time', () => {
    const one = { ...event, schedule: [event.schedule[1]] };
    expect(buildStatusEmail(one, '').text).toContain('التاريخ والوقت: Reflection 2 — ');
  });

  it('shows the main date when there are no sub events', () => {
    expect(buildStatusEmail({ ...event, schedule: [] }, '').text).toContain('التاريخ: ');
  });

  it('escapes sub event goals in the HTML', () => {
    const risky = { ...event, schedule: [{ ...event.schedule[1], title: '<b>x</b>' }] };
    expect(buildNewEventEmail(risky, '').html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('updated email includes the sub events too', () => {
    const { text } = buildUpdatedEmail(event, { name: 'Peter', role: 'leader' }, ['الأحداث الفرعية'], '');
    expect(text).toContain('Reflection 2');
    expect(text).toContain('ما الذي تغيّر: الأحداث الفرعية');
  });
});

describe('assignment email', () => {
  const assignment = { name: 'Peter', role: 'leader' as const, leaders: ['Peter'], coLeaders: ['Mark'] };

  it('names the sub event the person leads, with all its time slots', () => {
    const { subject, text } = buildAssignmentEmail(event, { ...assignment, dayIndex: 0 }, 'https://site.test');
    expect(subject).toBe('ONE99 Sports Team | Leader: موتمر ابتدائي (Sub event 1)');
    expect(text).toMatch(/الحدث الفرعي: 1 · Reflection 1: .*10:00 AM – 11:30 AM, 6:00 PM – 7:00 PM/);
    expect(text).toContain('https://site.test/event-management?event=e1');
  });

  it('does not mention sub events when there is only one', () => {
    const one = { ...event, schedule: [event.schedule[0]] };
    const { subject, text } = buildAssignmentEmail(one, { ...assignment, dayIndex: 0 }, '');
    expect(subject).not.toContain('Sub event');
    expect(text).not.toContain('الحدث الفرعي:');
  });
});

describe('games changed email', () => {
  const games = [
    { name: 'Relay', leader: 'Mina', description: 'Teams of 4', tools: 'Cones', pdf_url: 'https://cdn.test/r.pdf', pdf_name: 'Relay rules.pdf', media_url: 'https://youtu.be/x' },
    { name: 'Tag', leader: null, description: null, tools: null },
  ];
  const info = {
    dayIndex: 1,
    by: 'Peter',
    changes: [
      { action: 'added' as const, name: 'Relay' },
      { action: 'deleted' as const, name: 'Old game' },
    ],
    games,
  };

  it('says who changed what, on which sub event', () => {
    const { subject, text } = buildGamesChangedEmail(event, info, 'https://site.test');
    expect(subject).toBe('ONE99 Sports Team | Games updated: موتمر ابتدائي (Sub event 2)');
    expect(text).toContain('قام Peter بتحديث ألعاب حدث «موتمر ابتدائي» (الحدث الفرعي 2).');
    expect(text).toContain('- أُضيفت (Added): Relay');
    expect(text).toContain('- حُذفت (Deleted): Old game');
    expect(text).toMatch(/الحدث الفرعي 2: Reflection 2 — .*4:00 PM – 5:00 PM/);
    expect(text).toContain('Event Management: https://site.test/event-management?event=e1');
  });

  it('lists the sub event’s games now, with the PDF and image / video links', () => {
    const { text, html } = buildGamesChangedEmail(event, info, '');
    expect(text).toContain('الألعاب الآن (2):');
    expect(text).toContain('  قائد اللعبة: Mina');
    expect(text).toContain('  ملف PDF: Relay rules.pdf: https://cdn.test/r.pdf');
    expect(text).toContain('  صورة / فيديو: https://youtu.be/x');
    expect(html).toContain('href="https://cdn.test/r.pdf"');
    expect(html).toContain('href="https://youtu.be/x"');
  });

  it('escapes names and never links to something that is not a web address', () => {
    const risky = {
      ...info,
      by: '<i>P</i>',
      changes: [{ action: 'edited' as const, name: '<b>x</b>' }],
      games: [{ name: 'A', media_url: 'javascript:alert(1)' }],
    };
    const { html } = buildGamesChangedEmail(event, risky, '');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('&lt;i&gt;P&lt;/i&gt;');
    expect(html).not.toContain('javascript:');
  });

  it('says when no games are left', () => {
    const { text } = buildGamesChangedEmail(event, { ...info, games: [] }, '');
    expect(text).toContain('الألعاب الآن (0):');
  });
});
