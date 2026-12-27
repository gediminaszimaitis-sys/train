-- TRAIN: check after 20261219200000_train_import_support. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'train_imports'
     and column_name = 'continues_import_id') as stulpelis,                                                                     -- 1
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('train_undo_import', 'train_hevy_summary', 'train_schema_version', 'train_data_counts')) as funkcijos, -- 4
  (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name like 'train\_%'
     and grantee in ('anon', 'PUBLIC')) as anon_funkcijos,                                                                      -- 0
  (select count(*) from supabase_migrations.schema_migrations where version = '20261219200000') as istorijos_eilute,             -- 1
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions') and not rowsecurity) as be_rls,       -- 0
  (
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'train_imports' and column_name = 'continues_import_id') = 1
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('train_undo_import', 'train_hevy_summary', 'train_schema_version', 'train_data_counts')) = 4
    and (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name like 'train\_%'
           and grantee in ('anon', 'PUBLIC')) = 0
    and (select count(*) from supabase_migrations.schema_migrations where version = '20261219200000') = 1
    and (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions') and not rowsecurity) = 0
  ) as viskas_gerai;
