import Link from 'next/link';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { ArrowIcon, BoxIcon, CalendarIcon, ClockIcon, FormIcon, GamesIcon, ListIcon, UserIcon, UsersIcon } from '@/components/icons';

const SECTIONS = [
  { href: '/calendar', title: 'Calendar', text: 'See approved events by month.', Icon: CalendarIcon },
  { href: '/pending', title: 'Events Pending', text: 'Review and approve new events.', Icon: ClockIcon },
  { href: '/events', title: 'Events', text: 'Approved and declined events, with their leaders.', Icon: ListIcon },
  { href: '/event-registration', title: 'Event Registration', text: 'Create a new event.', Icon: FormIcon },
  { href: '/event-management', title: 'One 99 Event Management', text: 'Add the games plan for an event.', Icon: GamesIcon },
  { href: '/conferences', title: 'Conferences', text: 'Conference days, their leader and events.', Icon: UsersIcon },
  { href: '/members', title: 'Members', text: 'Everyone on the ONE99 team list.', Icon: UserIcon },
];

// Admin only for now.
const ADMIN_SECTIONS = [
  { href: '/tools', title: 'Tools', text: 'Track sports ministry gear and game tools.', Icon: BoxIcon },
];

export default async function Home() {
  const admin = isAdmin(await getViewer());
  const sections = admin ? [...SECTIONS, ...ADMIN_SECTIONS] : SECTIONS;
  return (
    <section className="home">
      <div className="hero">
        <img src="/logo.svg" alt="" className="hero-logo" />
        <div>
          <h1>Welcome to ONE99 Sports Team</h1>
          <p>Plan and manage your sports team events.</p>
        </div>
      </div>

      <div className="home-grid">
        {sections.map(({ href, title, text, Icon }) => (
          <Link key={href} href={href} className="home-card">
            <span className="home-card-icon"><Icon size={24} /></span>
            <h2>{title}</h2>
            <p>{text}</p>
            <span className="home-card-go">Open <ArrowIcon size={16} /></span>
          </Link>
        ))}
      </div>
    </section>
  );
}
