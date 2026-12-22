'use client';

import Link from 'next/link';
import { CalendarIcon, CheckIcon, ClockIcon, CloseIcon } from '@/components/icons';

export type EventsTab = 'pending' | 'upcoming' | 'completed' | 'declined';

const TABS: { tab: EventsTab; href: string; label: string; Icon: typeof ClockIcon }[] = [
  { tab: 'pending', href: '/events?tab=pending', label: 'Pending Events', Icon: ClockIcon },
  { tab: 'upcoming', href: '/events', label: 'Upcoming Events', Icon: CalendarIcon },
  { tab: 'completed', href: '/events?tab=completed', label: 'Completed Events', Icon: CheckIcon },
  { tab: 'declined', href: '/events?tab=declined', label: 'Declined Events', Icon: CloseIcon },
];

/** The Events page's tabs. They switch in the browser, with no loading (see EventsView). */
export default function EventsTabs({ active, counts }: { active: EventsTab; counts: Record<EventsTab, number> }) {
  return (
    <nav className="tabs" aria-label="Event status">
      {TABS.map(({ tab, href, label, Icon }) => (
        <Link
          key={tab}
          href={href}
          data-shallow
          className={`tab${active === tab ? ' is-active' : ''}`}
          aria-current={active === tab ? 'page' : undefined}
        >
          <Icon size={17} /> {label} <span className="tab-count">{counts[tab]}</span>
        </Link>
      ))}
    </nav>
  );
}
