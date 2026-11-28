import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { Role, Viewer } from '@/lib/roles';

/**
 * The logged-in account and its role from the team list (server only), or
 * null when logged out. Cached per request, so the layout and the page share
 * one lookup.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';

  const { data: row } = await supabase.from('users').select('id, full_name, role').eq('email', email).maybeSingle();

  return {
    id: row?.id ?? '',
    email,
    name: row?.full_name || email,
    role: (row?.role as Role) ?? 'user',
    member: Boolean(row),
  };
});
