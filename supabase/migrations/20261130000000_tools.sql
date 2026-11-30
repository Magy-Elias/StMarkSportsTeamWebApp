-- Tools: the sports ministry's gear and game tools (Tools page).
--   name      required
--   quantity  how many (optional, 0 or more)
--   in_stock  whether it's available right now
--   notes     condition, location, storage…
-- For now only the admin can see, add, edit or delete tools.

create table if not exists public.tools (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  quantity   integer check (quantity is null or quantity >= 0),
  in_stock   boolean not null default true,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists tools_set_updated_at on public.tools;
create trigger tools_set_updated_at
  before update on public.tools
  for each row execute function public.set_updated_at();

alter table public.tools enable row level security;

-- (Removed: team members could read tools. Only the admin for now.)
drop policy if exists "Members read tools" on public.tools;

drop policy if exists "Admin manages tools" on public.tools;
create policy "Admin manages tools"
  on public.tools for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());
