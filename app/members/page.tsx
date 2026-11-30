import { createClient } from '@/lib/supabase/server';
import { getViewer } from '@/lib/viewer';
import MembersList, { type Member } from '@/components/MembersList';

// Members: everyone on the team list (the `users` table in Supabase).
// To add or remove someone, edit that table.
export default async function MembersPage() {
  const viewer = await getViewer();
  const supabase = await createClient();
  const { data, error } = await supabase.from('users').select('id, full_name, email, role').order('full_name');
  const members = (data ?? []) as Member[];
  const admins = members.filter((m) => m.role === 'admin').length;

  return (
    <section className="page page-full page-spaced">
      {error ? (
        <p className="error">Could not load members: {error.message}</p>
      ) : (
        <MembersList
          members={members}
          myId={viewer?.id ?? ''}
          header={
            <header className="page-header">
              <div>
                <h1>Members</h1>
                <p className="muted">
                  Everyone on the ONE99 team list · {members.length} {members.length === 1 ? 'member' : 'members'}
                  {admins ? ` (${admins} admin${admins > 1 ? 's' : ''})` : ''}
                </p>
              </div>
            </header>
          }
        />
      )}
    </section>
  );
}
