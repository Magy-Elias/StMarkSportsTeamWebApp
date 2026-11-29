import { notFound } from 'next/navigation';
import EventForm from '@/components/EventForm';
import { CATEGORY_FIELD, FORM1_FIELDS } from '@/components/form1Fields';

// The registration fields plus the category (admin only).
const EDIT_FIELDS = [CATEGORY_FIELD, ...FORM1_FIELDS];
import { createClient } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';

// Edit an event's Form 1 details. Requires login (see proxy.ts).
export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isAdmin(await getViewer())) {
    return <p className="error">Only the admin can edit events.</p>;
  }
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('events')
    .select(EDIT_FIELDS.map((f) => f.name).join(', '))
    .eq('id', id)
    .maybeSingle();

  if (error) return <p className="error">Could not load event: {error.message}</p>;
  if (!data) notFound();

  const row = data as unknown as Record<string, unknown>;
  const initialValues = Object.fromEntries(
    EDIT_FIELDS.map((f) => {
      const v = row[f.name];
      if (v == null) return [f.name, ''];
      return [f.name, typeof v === 'object' ? JSON.stringify(v) : String(v)];
    }),
  );

  return (
    <EventForm
      title="تعديل الحدث"
      fields={EDIT_FIELDS}
      dir="rtl"
      submitLabel="Save changes"
      eventId={id}
      initialValues={initialValues}
    />
  );
}
