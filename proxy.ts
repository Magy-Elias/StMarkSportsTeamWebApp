import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/env';
import { VIEWER_HEADER, encodeViewer } from '@/lib/viewerHeader';
import type { Role, Viewer } from '@/lib/roles';

// Pages anyone can open without logging in.
// /reset-password: opened from the "Forgot password?" email, before you're signed in.
const PUBLIC_PATHS = ['/login', '/event-registration', '/reset-password'];
// Where logged-in accounts that aren't on the team list (public.users) end up.
const NO_ACCESS = '/no-access';

const isPublic = (pathname: string) =>
  PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Verifies the session and refreshes it if it has expired.
  const { data } = await supabase.auth.getClaims();
  const loggedIn = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = '';
    if (path === '/login') url.searchParams.set('next', pathname + search);
    const redirect = NextResponse.redirect(url);
    // Keep any refreshed session cookies.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  /**
   * Lets the page through, passing who is logged in (see lib/viewer.ts) so the
   * page doesn't look it up again. `undefined` = not known here: the page looks
   * it up itself. Any x-viewer header sent by the browser is always replaced.
   */
  const pass = (viewer: Viewer | null | undefined) => {
    const headers = new Headers(request.headers);
    headers.delete(VIEWER_HEADER);
    if (viewer !== undefined) headers.set(VIEWER_HEADER, encodeViewer(viewer));
    const next = NextResponse.next({ request: { headers } });
    // Keep any refreshed session cookies and headers from Supabase.
    response.cookies.getAll().forEach((c) => next.cookies.set(c));
    response.headers.forEach((value, key) => {
      if (!key.startsWith('x-middleware-')) next.headers.set(key, value);
    });
    return next;
  };

  if (!loggedIn) return isPublic(pathname) ? pass(null) : redirectTo('/login');

  // Logged in: only emails on the team list (public.users) get into the app.
  // (Event Registration stays open to everyone.)
  const email = String(data!.claims.email ?? '').toLowerCase();
  const { data: row, error } = await supabase.from('users').select('id, full_name, role').eq('email', email).maybeSingle();
  // If the team list can't be read (e.g. its migration hasn't been run yet),
  // don't lock everyone out: the database rules still apply.
  if (error) return pass(undefined);
  const viewer: Viewer = {
    id: row?.id ?? '',
    email,
    name: row?.full_name || email,
    role: (row?.role as Role) ?? 'user',
    member: Boolean(row),
  };
  if (pathname.startsWith('/event-registration')) return pass(viewer);

  if (!viewer.member) return pathname === NO_ACCESS ? pass(viewer) : redirectTo(NO_ACCESS);
  if (pathname === '/login' || pathname === NO_ACCESS) return redirectTo('/');

  return pass(viewer);
}

export const config = {
  // Run on every page, but skip Next.js internals and static files in /public.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
