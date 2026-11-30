import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { TOOL_COLUMNS } from '@/lib/tools';
import ToolForm from '@/components/ToolForm';

export default async function EditToolPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isAdmin(await getViewer())) return <p className="error">Only the admin can edit tools.</p>;
  const supabase = await createClient();
  const { data, error } = await supabase.from('tools').select(TOOL_COLUMNS).eq('id', id).maybeSingle();
  if (error) return <p className="error">Could not load the tool: {error.message}</p>;
  if (!data) notFound();
  return (
    <section className="page page-full page-spaced">
      <header className="page-header">
        <div>
          <h1>Tools</h1>
          <p className="muted">Track sports ministry gear and game tools.</p>
        </div>
      </header>
      <ToolForm tool={data} />
    </section>
  );
}
