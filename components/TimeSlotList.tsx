import { formatRange, sortedTimes, type TimeRange } from '@/lib/schedule';
import { ClockIcon } from '@/components/icons';

/**
 * A sub event's time slots, one per line, earliest first, each followed by its
 * area: "3:00 PM – 4:00 PM · Hall 1".
 */
export default function TimeSlotList({ times, icons = false, className }: { times: TimeRange[]; icons?: boolean; className?: string }) {
  return (
    <ul className={`time-slots${className ? ` ${className}` : ''}`} aria-label="Time slots">
      {sortedTimes(times).map((t, k) => (
        <li key={k} className="time-slot">
          {icons && <ClockIcon size={16} />}
          <span dir="ltr" className="time-slot-range">{formatRange(t)}</span>
          {t.area && ' '}
          {t.area && (
            <span className="time-slot-area" dir="auto">
              <span aria-hidden="true">·</span> {t.area}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
