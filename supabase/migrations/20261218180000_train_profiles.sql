-- TR-0.4: the first user table, so that sign-in and row level security can be tested end to end.
-- More TRAIN tables come in TR-1.1.
create table public.train_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  timezone text not null default 'Europe/Vilnius',
  created_at timestamptz not null default now()
);

alter table public.train_profiles enable row level security;

-- Explicit grants: new tables are not exposed to the Data API automatically (config: auto_expose_new_tables = false).
-- No delete for the app: removal is not part of the app.
revoke all on public.train_profiles from anon, authenticated;
grant select, insert, update on public.train_profiles to authenticated;
grant all on public.train_profiles to service_role;

create policy train_profiles_select_own on public.train_profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy train_profiles_insert_own on public.train_profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy train_profiles_update_own on public.train_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
