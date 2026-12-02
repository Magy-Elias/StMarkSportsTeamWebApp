import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import EventDetailsTable from '@/components/EventDetailsTable';
import { subEvent } from '@/lib/schedule';

describe('EventDetailsTable', () => {
  it('shows one row per sub event with its goal and all time slots', () => {
    render(
      <EventDetailsTable
        event={{
          title: 'موتمر ابتدائي',
          event_date: '2026-12-20',
          schedule: [
            subEvent('2026-12-20', 'Reflection 1', [
              { from: '18:00', to: '19:00' },
              { from: '10:00', to: '11:00' },
            ]),
            subEvent('2026-12-20', 'Reflection 2', [{ from: '16:00', to: '17:00' }]),
          ],
        }}
      />,
    );
    expect(screen.getByText('الحدث الفرعي 1')).toBeInTheDocument();
    expect(screen.getByText('الحدث الفرعي 2')).toBeInTheDocument();
    // One time slot per line, earliest first.
    const [first, second] = screen.getAllByRole('list', { name: 'Time slots' });
    expect(Array.from(first.querySelectorAll('li'), (li) => li.textContent)).toEqual(['10:00 AM – 11:00 AM', '6:00 PM – 7:00 PM']);
    expect(Array.from(second.querySelectorAll('li'), (li) => li.textContent)).toEqual(['4:00 PM – 5:00 PM']);
    expect(screen.getByText(/Reflection 1 —/)).toBeInTheDocument();
  });

  it('shows the station name and each time slot’s area', () => {
    render(
      <EventDetailsTable
        event={{
          title: 'A',
          event_date: '2026-12-20',
          schedule: [
            subEvent('2026-12-20', 'Reflection 1', [
              { from: '10:00', to: '11:00', area: 'Hall 1' },
              { from: '12:00', to: '13:00' },
            ], 'Station A'),
          ],
        }}
      />,
    );
    expect(screen.getByText('اسم المحطة:')).toBeInTheDocument();
    expect(screen.getByText('Station A')).toBeInTheDocument();
    const slots = screen.getByRole('list', { name: 'Time slots' }).querySelectorAll('li');
    expect(slots[0]).toHaveTextContent('10:00 AM – 11:00 AM · Hall 1');
    expect(slots[1]).toHaveTextContent(/^12:00 PM – 1:00 PM$/);
  });

  it('labels a single sub event as date and time, and reads older entries', () => {
    render(<EventDetailsTable event={{ title: 'A', event_date: '2026-12-20', schedule: [{ date: '2026-12-20', from: '09:00', to: '10:00' }] }} />);
    expect(screen.getByText('التاريخ والوقت')).toBeInTheDocument();
    expect(screen.getByText('9:00 AM – 10:00 AM')).toBeInTheDocument();
  });

  it('shows just the date when there are no sub events', () => {
    render(<EventDetailsTable event={{ title: 'A', event_date: '2026-12-20', schedule: [] }} />);
    expect(screen.getByText('التاريخ')).toBeInTheDocument();
  });
});
