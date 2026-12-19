-- TRAIN: check after 20261219400000_train_last_sets. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true. The function only reads: it changes nothing.
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'train_last_sets') as funkcija,                                  -- 1
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'train_last_sets' and not p.prosecdef) as invoker,               -- 1 (not security definer)
  (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name = 'train_last_sets'
     and grantee in ('anon', 'PUBLIC')) as anon_teises,                                                          -- 0
  (select count(*) from supabase_migrations.schema_migrations where version = '20261219400000') as istorijos_eilute, -- 1
  (
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'train_last_sets') = 1
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'train_last_sets' and not p.prosecdef) = 1
    and (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name = 'train_last_sets'
           and grantee in ('anon', 'PUBLIC')) = 0
    and (select count(*) from supabase_migrations.schema_migrations where version = '20261219400000') = 1
  ) as viskas_gerai;
