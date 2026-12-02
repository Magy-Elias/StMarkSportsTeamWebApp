import { notFound } from 'next/navigation';
import RegistrationForm, { type Day, type Values } from '@/components/RegistrationForm';
import { createClient } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/roles';
import { parseSchedule } from '@/lib/schedule';
import { getViewer } from '@/lib/viewer';

const COLUMNS =
  'category, title, day_name, location, general_goal, participants_count, responsible_person, phone, email, remarks, schedule, event_date';

// Edit an event (admin only): the same form as Event Registration, filled in.
export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isAdmin(await getViewer())) {
    return <p className="error">Only the admin can edit events.</p>;
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from('events').select(COLUMNS).eq('id', id).maybeSingle();

  if (error) return <p className="error">Could not load event: {error.message}</p>;
  if (!data) notFound();

  const text = (v: unknown) => (v == null ? '' : String(v));
  const values: Values = {
    category: text(data.category),
    title: text(data.title),
    day_name: text(data.day_name),
    location: text(data.location),
    general_goal: text(data.general_goal),
    participants_count: text(data.participants_count),
    responsible_person: text(data.responsible_person),
    phone: text(data.phone),
    email: text(data.email),
    remarks: text(data.remarks),
  };
  // Older events without sub events: one on the event's date, times to fill in.
  const saved = parseSchedule(data.schedule);
  const days: Day[] = saved.length
    ? saved.map((s) => ({ date: s.date, station: s.station ?? '', title: s.title ?? '', times: s.times.map((t) => ({ ...t, area: t.area ?? '' })) }))
    : [{ date: text(data.event_date), station: '', title: '', times: [{ from: '', to: '', area: '' }] }];

  return <RegistrationForm edit={{ id, values, days }} />;
}
