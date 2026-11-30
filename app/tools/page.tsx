import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { TOOL_COLUMNS, type Tool } from '@/lib/tools';
import DeleteToolButton from '@/components/DeleteToolButton';
import { BoxIcon, CheckIcon, CloseIcon, EditIcon } from '@/components/icons';

// Tools: the sports ministry's gear and game tools. Admin only for now.
export default async function ToolsPage() {
  const admin = isAdmin(await getViewer());
  if (!admin) {
    return (
      <section className="page">
        <h1>Tools</h1>
        <p className="error">Only the admin can open this page.</p>
      </section>
    );
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from('tools').select(TOOL_COLUMNS).order('name');
  const tools = (data ?? []) as Tool[];
  const inStock = tools.filter((t) => t.in_stock).length;

  return (
    <section className="page page-full page-spaced">
      <header className="page-header">
        <div>
          <h1>Tools</h1>
          <p className="muted">Track sports ministry gear and game tools.</p>
        </div>
        {admin && (
          <Link href="/tools/new" className="btn btn-primary">+ Add tool</Link>
        )}
      </header>

      {error && <p className="error">Could not load tools: {error.message}</p>}

      {!error && tools.length === 0 ? (
        <div className="empty-state">
          <BoxIcon size={28} />
          <p>No tools yet.{admin ? ' Use “+ Add tool” to add the first one.' : ''}</p>
        </div>
      ) : (
        !error && (
          <>
            <p className="muted tools-summary">
              {tools.length} {tools.length === 1 ? 'tool' : 'tools'} · {inStock} in stock
            </p>
            <div className="leaders-table-wrap">
              <div className="leaders-scroll">
                <table className="leaders-table tools-table">
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Quantity</th>
                      <th scope="col">In stock</th>
                      <th scope="col">Description / notes</th>
                      {admin && <th scope="col"><span className="sr-only">Actions</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {tools.map((t) => (
                      <tr key={t.id}>
                        <td data-label="Name" dir="auto"><strong>{t.name}</strong></td>
                        <td data-label="Quantity">{t.quantity ?? <span className="muted">—</span>}</td>
                        <td data-label="In stock">
                          {t.in_stock ? (
                            <span className="status-badge completed"><CheckIcon size={14} /> In stock</span>
                          ) : (
                            <span className="status-badge declined"><CloseIcon size={14} /> Out of stock</span>
                          )}
                        </td>
                        <td data-label="Notes" dir="auto" className="tools-notes">{t.notes || <span className="muted">—</span>}</td>
                        {admin && (
                          <td data-label="Actions">
                            <div className="tools-actions">
                              <Link href={`/tools/${t.id}/edit`} className="btn btn-ghost btn-sm">
                                <EditIcon size={16} /> Edit
                              </Link>
                              <DeleteToolButton id={t.id} name={t.name} />
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
