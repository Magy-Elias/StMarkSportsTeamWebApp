import type { Viewer } from '@/lib/roles';

// proxy.ts already looks up who is logged in (session + team list) on every
// page request. It passes the result to the page in this request header, so
// the layout and pages don't repeat the same Supabase lookups. The proxy
// always removes any copy of this header sent by the browser.

export const VIEWER_HEADER = 'x-one99-viewer';

/** "null" when logged out, otherwise the viewer as URI-encoded JSON (names may be Arabic). */
export const encodeViewer = (v: Viewer | null) => (v ? encodeURIComponent(JSON.stringify(v)) : 'null');

/** The viewer from the header; undefined if it's missing or broken (look it up instead). */
export function decodeViewer(value: string | null): Viewer | null | undefined {
  if (value === null) return undefined;
  if (value === 'null') return null;
  try {
    const v = JSON.parse(decodeURIComponent(value)) as Partial<Viewer>;
    if (typeof v.email !== 'string' || typeof v.id !== 'string' || typeof v.member !== 'boolean') return undefined;
    return { id: v.id, email: v.email, name: String(v.name ?? v.email), role: v.role === 'admin' ? 'admin' : 'user', member: v.member };
  } catch {
    return undefined;
  }
}
