import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/env';

// Pages anyone can open without logging in.
const PUBLIC_PATHS = ['/login', '/event-registration'];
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

  if (!loggedIn) return isPublic(pathname) ? response : redirectTo('/login');

  // Logged in: only emails on the team list (public.users) get into the app.
  // (Event Registration stays open to everyone.)
  if (pathname.startsWith('/event-registration')) return response;
  const email = String(data!.claims.email ?? '').toLowerCase();
  const { data: member, error } = await supabase.from('users').select('id').eq('email', email).maybeSingle();
  // If the team list can't be read (e.g. its migration hasn't been run yet),
  // don't lock everyone out: the database rules still apply.
  const onTeam = error ? true : Boolean(member);

  if (!onTeam) return pathname === NO_ACCESS ? response : redirectTo(NO_ACCESS);
  if (pathname === '/login' || pathname === NO_ACCESS) return redirectTo('/');

  return response;
}

export const config = {
  // Run on every page, but skip Next.js internals and static files in /public.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
