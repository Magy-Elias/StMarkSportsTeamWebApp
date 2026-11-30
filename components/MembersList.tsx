'use client';

import { useState } from 'react';
import { MailIcon, UsersIcon } from '@/components/icons';

const GROUPS = [
  { role: 'admin', title: 'Admin' },
  { role: 'user', title: 'Members' },
] as const;

export type Member = {
  id: string;
  full_name: string;
  email: string;
  role: 'admin' | 'user';
};

/** The team list as cards (Admin first, then Members), with a search box (name or email). */
export default function MembersList({
  members,
  myId,
  header,
}: {
  members: Member[];
  myId: string;
  /** Page title: stays at the top with the search box while the list scrolls. */
  header?: React.ReactNode;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? members.filter((m) => `${m.full_name} ${m.email}`.toLowerCase().includes(q)) : members;

  if (!members.length) {
    return (
      <>
        {header}
        <div className="empty-state">
          <UsersIcon size={28} />
          <p>
            No members yet. Add them to the <code>users</code> table in Supabase.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      {/* Title + search stay at the top; only the cards scroll. */}
      <div className="members-sticky">
        {header}
        <input
          type="search"
          className="members-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or email…"
          aria-label="Search members"
        />
      </div>
      {shown.length === 0 ? (
        <p className="muted">No one matches “{query}”.</p>
      ) : (
        // Admins first, then everyone else.
        GROUPS.map(({ role, title }) => {
          const list = shown.filter((m) => m.role === role);
          if (!list.length) return null;
          return (
            <section key={role} className="members-group" aria-labelledby={`members-${role}`}>
              <h2 id={`members-${role}`}>
                {title} <span className="tab-count">{list.length}</span>
              </h2>
              <ul className="members-grid">
                {list.map((m) => (
                  <li key={m.id} className="member-card">
                    <span className="sidebar-avatar member-avatar" aria-hidden="true">
                      {(m.full_name || m.email)[0]?.toUpperCase()}
                    </span>
                    <div className="member-info">
                      <strong dir="auto">
                        {m.full_name}
                        {m.id === myId && <span className="muted"> (you)</span>}
                      </strong>
                      <a href={`mailto:${m.email}`} className="member-email" dir="ltr">
                        <MailIcon size={14} /> {m.email}
                      </a>
                    </div>
                    <span className={`status-badge ${m.role === 'admin' ? 'approved' : 'category'} member-role`}>
                      {m.role === 'admin' ? 'Admin' : 'Member'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}
