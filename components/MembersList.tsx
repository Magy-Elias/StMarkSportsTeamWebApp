'use client';

import { useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, MailIcon, UsersIcon } from '@/components/icons';

const PAGE_SIZE = 20;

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

/** The team list as cards (Admin first, then Members), 20 per page, with a search box (name or email). */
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
  const [page, setPage] = useState(1);
  const q = query.trim().toLowerCase();
  const shown = q ? members.filter((m) => `${m.full_name} ${m.email}`.toLowerCase().includes(q)) : members;

  // Admins first, then everyone else; pages are cut from that order.
  const ordered = GROUPS.flatMap(({ role }) => shown.filter((m) => m.role === role));
  const pageCount = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const onPage = ordered.slice(start, start + PAGE_SIZE);

  function goTo(next: number) {
    setPage(next);
    window.scrollTo({ top: 0 });
  }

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
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
          placeholder="Search by name or email…"
          aria-label="Search members"
        />
      </div>
      {shown.length === 0 ? (
        <p className="muted">No one matches “{query}”.</p>
      ) : (
        GROUPS.map(({ role, title }) => {
          const list = onPage.filter((m) => m.role === role);
          if (!list.length) return null;
          return (
            <section key={role} className="members-group" aria-labelledby={`members-${role}`}>
              <h2 id={`members-${role}`}>
                {title} <span className="tab-count">{shown.filter((m) => m.role === role).length}</span>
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
      {pageCount > 1 && (
        <nav className="bar-pager events-pager" aria-label="Members pages">
          <span className="bar-pager-info" aria-live="polite">
            {start + 1}–{start + onPage.length} of {ordered.length} · Page {current} of {pageCount}
          </span>
          <span className="bar-pager-buttons">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => goTo(current - 1)} disabled={current === 1}>
              <ChevronLeftIcon size={16} /> Previous
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => goTo(current + 1)} disabled={current === pageCount}>
              Next <ChevronRightIcon size={16} />
            </button>
          </span>
        </nav>
      )}
    </>
  );
}
