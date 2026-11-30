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
    expect(screen.getByText('10:00 AM – 11:00 AM, 6:00 PM – 7:00 PM')).toBeInTheDocument();
    expect(screen.getByText('4:00 PM – 5:00 PM')).toBeInTheDocument();
    expect(screen.getByText(/Reflection 1 —/)).toBeInTheDocument();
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
