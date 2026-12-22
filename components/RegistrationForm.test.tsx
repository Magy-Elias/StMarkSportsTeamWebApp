import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import RegistrationForm, { ENFORCE_MIN_DAYS_AHEAD, type Day, type Values } from '@/components/RegistrationForm';

// ---- mocks: router, Supabase and the email helpers ------------------------

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const db = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  error: null as null | { code?: string; message: string },
}));
vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    from: () => ({
      insert: (row: unknown) => {
        db.insert(row);
        return Promise.resolve({ error: db.error });
      },
      update: (row: unknown) => {
        db.update(row);
        return {
          eq: (col: string, val: string) => {
            db.eq(col, val);
            return Promise.resolve({ error: db.error });
          },
        };
      },
    }),
  },
}));

const notify = vi.hoisted(() => ({ notifyTeamOfSubmission: vi.fn(), sendEventUpdatedEmails: vi.fn() }));
vi.mock('@/lib/notify', () => notify);

beforeEach(() => {
  vi.clearAllMocks();
  db.error = null;
});

// ---- helpers --------------------------------------------------------------

// Far enough ahead to pass the "at least 2 weeks from today" rule.
const D1 = '2099-03-10';
const D2 = '2099-03-11';

const subEvents = () => Array.from(document.querySelectorAll<HTMLFieldSetElement>('fieldset.reg-day'));
const slotRows = (sub: HTMLElement) => Array.from(sub.querySelectorAll<HTMLElement>('.reg-slot'));
const change = (el: Element | null, value: string) => fireEvent.change(el!, { target: { value } });
const submit = () => screen.getByRole('button', { name: /submit registration|save changes/i });

/** Fills in steps 1 and 2. */
function fillDetails() {
  fireEvent.click(screen.getByRole('radio', { name: /conference/i }));
  change(screen.getByPlaceholderText('e.g. Youth meeting – Grade 5'), 'موتمر ابتدائي');
  change(screen.getByPlaceholderText('e.g. Sports Day'), 'Sports Day');
  change(screen.getByPlaceholderText('e.g. Church hall'), 'Hall');
  change(screen.getByPlaceholderText('What do you hope to achieve overall?'), 'Fun');
  change(screen.getByPlaceholderText('0'), '40');
  change(screen.getByPlaceholderText('Full name'), 'Mina');
  change(screen.getByPlaceholderText('+971 5X XXX XXXX'), '+971 50 000 0000');
  change(screen.getByPlaceholderText('name@example.com'), 'mina@example.com');
}

/** Fills a sub event's goal and date. */
function fillSub(i: number, goal: string, date: string) {
  const sub = subEvents()[i];
  change(within(sub).getByPlaceholderText('e.g. Reflection 1'), goal);
  change(sub.querySelector('input[type="date"]'), date);
}

/** Sets a time slot's From / To. */
function setSlot(i: number, k: number, from: string, to: string) {
  const [f, t] = slotRows(subEvents()[i])[k].querySelectorAll('input[type="time"]');
  change(f, from);
  change(t, to);
}

// ---- tests ----------------------------------------------------------------

describe('Event Registration: sub events', () => {
  it('starts with one sub event that has one time slot (3:00 – 4:00 PM)', () => {
    render(<RegistrationForm />);
    expect(screen.getByRole('heading', { name: 'Sub events' })).toBeInTheDocument();
    expect(subEvents()).toHaveLength(1);
    expect(subEvents()[0].querySelector('.reg-day-pill')).toHaveTextContent('Sub event 1');
    const [from, to] = slotRows(subEvents()[0])[0].querySelectorAll('input');
    expect(from).toHaveValue('15:00');
    expect(to).toHaveValue('16:00');
    // Only one slot: no remove button.
    expect(screen.queryByRole('button', { name: /remove time slot/i })).not.toBeInTheDocument();
  });

  it('adds and removes sub events with the stepper (1 to 30)', () => {
    render(<RegistrationForm />);
    const more = screen.getByRole('button', { name: 'One more sub event' });
    const fewer = screen.getByRole('button', { name: 'One sub event fewer' });
    expect(fewer).toBeDisabled();
    for (let n = 0; n < 5; n++) fireEvent.click(more);
    expect(subEvents()).toHaveLength(6);
    expect(more).toBeEnabled();
    for (let n = 0; n < 30; n++) fireEvent.click(more);
    expect(subEvents()).toHaveLength(30);
    expect(screen.getByLabelText('Number of sub events')).toHaveTextContent('30');
    expect(more).toBeDisabled();
    fireEvent.click(fewer);
    expect(subEvents()).toHaveLength(29);
  });

  it('adds time slots to one sub event only, up to 6, and removes the right one', () => {
    render(<RegistrationForm />);
    fireEvent.click(screen.getByRole('button', { name: 'One more sub event' }));
    const [first, second] = subEvents();
    const add = within(first).getByRole('button', { name: /add time slot/i });
    fireEvent.click(add);
    fireEvent.click(add);
    expect(slotRows(first)).toHaveLength(3);
    expect(slotRows(second)).toHaveLength(1);

    setSlot(0, 0, '09:00', '10:00');
    setSlot(0, 1, '11:00', '12:00');
    setSlot(0, 2, '13:00', '14:00');
    fireEvent.click(within(first).getByRole('button', { name: 'Remove time slot 2' }));
    expect(slotRows(first).map((r) => (r.querySelector('input') as HTMLInputElement).value)).toEqual(['09:00', '13:00']);

    for (let n = 0; n < 4; n++) fireEvent.click(within(first).getByRole('button', { name: /add time slot/i }));
    expect(slotRows(first)).toHaveLength(6);
    expect(within(first).queryByRole('button', { name: /add time slot/i })).not.toBeInTheDocument();
  });

  it('shows an error when a time slot ends before it starts, and blocks submitting', () => {
    render(<RegistrationForm />);
    fillDetails();
    fillSub(0, 'Reflection 1', D1);
    fireEvent.click(screen.getByRole('button', { name: /add time slot/i }));
    setSlot(0, 1, '12:00', '11:00');
    expect(screen.getByRole('alert')).toHaveTextContent('The end time must be after the start time.');
    expect(slotRows(subEvents()[0])[1].querySelectorAll('input')[1]).toHaveAttribute('aria-invalid', 'true');
    expect(submit()).toBeDisabled();
    setSlot(0, 1, '12:00', '13:00');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it.skipIf(!ENFORCE_MIN_DAYS_AHEAD)('rejects dates less than 2 weeks away', () => {
    render(<RegistrationForm />);
    fillSub(0, 'Reflection 1', '2000-01-01');
    expect(screen.getByRole('alert')).toHaveTextContent('Events must be at least 2 weeks from today.');
  });

  it('needs a goal, a date and full time slots before submitting', () => {
    render(<RegistrationForm />);
    fillDetails();
    expect(submit()).toBeDisabled();
    expect(screen.getByText(/Still needed: sub events/)).toBeInTheDocument();
    fillSub(0, 'Reflection 1', D1);
    expect(submit()).toBeEnabled();
    setSlot(0, 0, '', '16:00');
    expect(submit()).toBeDisabled();
  });

  it('submits sub events (same date allowed) with all their time slots', async () => {
    render(<RegistrationForm />);
    fillDetails();
    fireEvent.click(screen.getByRole('button', { name: 'One more sub event' }));
    fireEvent.click(screen.getByRole('button', { name: 'One more sub event' }));
    // Entered out of date order, two on the same date.
    fillSub(0, 'Reflection 1', D2);
    fillSub(1, 'Reflection 2', D1);
    fillSub(2, 'Reflection 3', D1);
    setSlot(0, 0, '09:00', '10:00');
    fireEvent.click(within(subEvents()[0]).getByRole('button', { name: /add time slot/i }));
    setSlot(0, 1, '18:00', '19:00');

    fireEvent.click(submit());
    await waitFor(() => expect(db.insert).toHaveBeenCalledTimes(1));
    const row = db.insert.mock.calls[0][0];
    expect(row).toMatchObject({
      status: 'pending',
      category: 'conference',
      title: 'موتمر ابتدائي',
      participants_count: 40,
      // The earliest sub event's date, not the first one entered.
      event_date: D1,
    });
    expect(row.schedule).toEqual([
      {
        date: D2,
        title: 'Reflection 1',
        from: '09:00',
        to: '10:00',
        times: [
          { from: '09:00', to: '10:00' },
          { from: '18:00', to: '19:00' },
        ],
      },
      { date: D1, title: 'Reflection 2', from: '15:00', to: '16:00', times: [{ from: '15:00', to: '16:00' }] },
      { date: D1, title: 'Reflection 3', from: '15:00', to: '16:00', times: [{ from: '15:00', to: '16:00' }] },
    ]);
    expect(notify.notifyTeamOfSubmission).toHaveBeenCalledWith(row.id);
    expect(router.replace).toHaveBeenCalledWith(`/event-registration/submitted?id=${row.id}`);
  });

  it('saves the station name and each time slot’s area (both optional)', async () => {
    render(<RegistrationForm />);
    fillDetails();
    fillSub(0, 'Reflection 1', D1);
    const sub = subEvents()[0];
    // Station Name comes before Goal.
    const station = within(sub).getByPlaceholderText('e.g. Station 1');
    const goal = within(sub).getByPlaceholderText('e.g. Reflection 1');
    expect(station.compareDocumentPosition(goal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    change(station, '  Station A ');
    fireEvent.click(within(sub).getByRole('button', { name: /add time slot/i }));
    const [area1, area2] = slotRows(sub).map((r) => within(r).getByPlaceholderText('e.g. Hall 1'));
    change(area1, 'Hall 1');
    change(area2, '   ');
    fireEvent.click(submit());
    await waitFor(() => expect(db.insert).toHaveBeenCalledTimes(1));
    expect(db.insert.mock.calls[0][0].schedule).toEqual([
      {
        date: D1,
        station: 'Station A',
        title: 'Reflection 1',
        from: '15:00',
        to: '16:00',
        times: [
          { from: '15:00', to: '16:00', area: 'Hall 1' },
          { from: '15:00', to: '16:00' },
        ],
      },
    ]);
  });

  it('shows the save error and stays on the form', async () => {
    db.error = { message: 'boom' };
    render(<RegistrationForm />);
    fillDetails();
    fillSub(0, 'Reflection 1', D1);
    fireEvent.click(submit());
    await waitFor(() => expect(screen.getByText(/boom/)).toBeInTheDocument());
    expect(router.replace).not.toHaveBeenCalled();
    expect(submit()).toBeEnabled();
  });
});

describe('Edit event: sub events', () => {
  const values: Values = {
    category: 'conference',
    title: 'موتمر ابتدائي',
    day_name: 'Sports Day',
    location: 'Hall',
    general_goal: 'Fun',
    participants_count: '40',
    responsible_person: 'Mina',
    phone: '+971 50 000 0000',
    email: 'mina@example.com',
    remarks: '',
  };
  // Dates in the past stay allowed when editing.
  const days: Day[] = [
    {
      date: '2020-05-01',
      station: '',
      title: 'Reflection 1',
      times: [
        { from: '10:00', to: '11:00' },
        { from: '12:00', to: '13:00' },
      ],
    },
    { date: '2020-05-01', station: 'Station B', title: 'Reflection 2', times: [{ from: '16:00', to: '17:00', area: 'Hall 1' }] },
  ];

  it('starts filled in with every sub event and time slot', () => {
    render(<RegistrationForm edit={{ id: 'e1', values, days }} />);
    expect(subEvents()).toHaveLength(2);
    expect(slotRows(subEvents()[0])).toHaveLength(2);
    expect(slotRows(subEvents()[1])).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('shows the saved station name and areas', () => {
    render(<RegistrationForm edit={{ id: 'e1', values, days }} />);
    expect(within(subEvents()[1]).getByPlaceholderText('e.g. Station 1')).toHaveValue('Station B');
    expect(within(slotRows(subEvents()[1])[0]).getByPlaceholderText('e.g. Hall 1')).toHaveValue('Hall 1');
  });

  it('saves without changes and sends no update email', async () => {
    render(<RegistrationForm edit={{ id: 'e1', values, days }} />);
    fireEvent.click(submit());
    await waitFor(() => expect(db.update).toHaveBeenCalledTimes(1));
    expect(db.eq).toHaveBeenCalledWith('id', 'e1');
    expect(db.update.mock.calls[0][0].schedule).toHaveLength(2);
    expect(notify.sendEventUpdatedEmails).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/events/e1');
  });

  it('adding a time slot counts as a change to the sub events', async () => {
    render(<RegistrationForm edit={{ id: 'e1', values, days }} />);
    fireEvent.click(within(subEvents()[1]).getByRole('button', { name: /add time slot/i }));
    fireEvent.click(submit());
    await waitFor(() => expect(db.update).toHaveBeenCalledTimes(1));
    expect(db.update.mock.calls[0][0].schedule[1].times).toEqual([
      { from: '16:00', to: '17:00', area: 'Hall 1' },
      { from: '15:00', to: '16:00' },
    ]);
    expect(notify.sendEventUpdatedEmails).toHaveBeenCalledWith('e1', [expect.any(String)]);
  });
});
