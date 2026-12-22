'use client';

import { createContext, useCallback, useContext, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

// Shows a loader inside the page area as soon as a link is clicked, until the
// next page (or tab) has loaded its data. Without it the old page stays on
// screen with no sign that anything is happening.
//
// Every same-site link click in the app goes through here (see the click
// listener below), so pages don't need to do anything. Code that navigates
// itself (e.g. the date filter) can call useNavigate(). Links marked
// data-shallow only change the address (the page updates itself).

type Nav = {
  /** Address being opened, while it loads; null when nothing is loading. */
  pendingHref: string | null;
  navigate: (href: string) => void;
};

const NavContext = createContext<Nav>({ pendingHref: null, navigate: () => {} });

export const useNavigate = () => useContext(NavContext).navigate;
/** Address being opened, so menus and tabs can highlight it right away. */
export const usePendingHref = () => useContext(NavContext).pendingHref;

export default function NavigationProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [target, setTarget] = useState<string | null>(null);

  const navigate = useCallback(
    (href: string) => {
      setTarget(href);
      startTransition(() => router.push(href));
    },
    [router],
  );

  // Catch clicks on links to pages of this site and open them through navigate().
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a || !a.href || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin) return;
      // Same page (or just a #section on it): leave it to the browser.
      if (url.pathname === location.pathname && url.search === location.search) return;
      e.preventDefault();
      const href = url.pathname + url.search + url.hash;
      // data-shallow: the page shows the new address itself, from data it already
      // has (e.g. the Events tabs), so just change the address. No loading.
      if (a.hasAttribute('data-shallow')) window.history.pushState(null, '', href);
      else navigate(href);
    };
    // Capture phase: runs before Next's <Link>, which then sees the click is handled.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [navigate]);

  const pendingHref = isPending ? target : null;

  return <NavContext.Provider value={{ pendingHref, navigate }}>{children}</NavContext.Provider>;
}

/** The page area: hides the old page and shows a loader while the next one loads. */
export function NavContent({ children }: { children: React.ReactNode }) {
  const loading = usePendingHref() !== null;
  return (
    <>
      <div className={`nav-content${loading ? ' is-loading' : ''}`} aria-busy={loading || undefined}>
        {children}
      </div>
      <div className="nav-loader" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <span className="sr-only">Loading…</span>
      </div>
    </>
  );
}
