import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import ToolForm from '@/components/ToolForm';

export default async function NewToolPage() {
  const admin = isAdmin(await getViewer());
  return (
    <section className="page page-full page-spaced">
      <header className="page-header">
        <div>
          <h1>Tools</h1>
          <p className="muted">Track sports ministry gear and game tools.</p>
        </div>
      </header>
      {admin ? <ToolForm /> : <p className="error">Only the admin can add tools.</p>}
    </section>
  );
}
