// Roles (see supabase/migrations/20261129000000_team_list_and_roles.sql).
// The team list is the public.users table, filled in by the admin in Supabase:
//   admin: can do everything (approve/decline/edit/delete events, assign leaders)
//   user:  can view every page; can change games only on the event days where
//          they are the leader or co-leader

export type Role = 'admin' | 'user';

export type Viewer = {
  /** public.users id (what leaders are assigned by); '' when not on the team list. */
  id: string;
  email: string;
  name: string;
  role: Role;
  /** On the team list (public.users). Accounts that aren't see /no-access. */
  member: boolean;
};

export const isAdmin = (v: Viewer | null | undefined) => Boolean(v?.member && v.role === 'admin');
