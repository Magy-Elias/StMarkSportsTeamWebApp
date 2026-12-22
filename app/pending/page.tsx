import { redirect } from 'next/navigation';

// Events Pending is now a tab of the Events page. Kept so old links (e.g. in emails) still work.
export default function Pending() {
  redirect('/events?tab=pending');
}
