-- TRAIN: check after 20261219300000_train_history_and_routines. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name in ('train_routines', 'train_exercise_settings')
     and column_name in ('revision', 'last_change_id')) as stulpeliai,                                                          -- 4
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('train_save_routine', 'train_set_routine_archived', 'train_save_exercise_settings',
       'train_require_routine_function')) as funkcijos,                                                                          -- 4
  (select count(*) from pg_trigger where not tgisinternal and tgname in ('train_routines_only_by_function',
     'train_routine_exercises_only_by_function', 'train_exercise_settings_only_by_function')) as apsaugos,                       -- 3
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'train_history_summary' and c.relkind = 'v'
       and coalesce(c.reloptions::text, '') like '%security_invoker=true%') as istorijos_rodinys,                                -- 1
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_history_summary'
     and grantee in ('anon', 'PUBLIC')) as rodinys_anon,                                                                         -- 0
  (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('train_workouts_day', 'train_cardio_day')) as dienos_indeksai, -- 2
  (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name like 'train\_%'
     and grantee in ('anon', 'PUBLIC')) as anon_funkcijos,                                                                       -- 0
  (select count(*) from supabase_migrations.schema_migrations where version = '20261219300000') as istorijos_eilute,             -- 1
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions') and not rowsecurity) as be_rls,       -- 0
  (
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name in ('train_routines', 'train_exercise_settings')
       and column_name in ('revision', 'last_change_id')) = 4
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('train_save_routine', 'train_set_routine_archived', 'train_save_exercise_settings',
             'train_require_routine_function')) = 4
    and (select count(*) from pg_trigger where not tgisinternal and tgname in ('train_routines_only_by_function',
           'train_routine_exercises_only_by_function', 'train_exercise_settings_only_by_function')) = 3
    and (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname = 'train_history_summary' and c.relkind = 'v'
             and coalesce(c.reloptions::text, '') like '%security_invoker=true%') = 1
    and (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_history_summary'
           and grantee in ('anon', 'PUBLIC')) = 0
    and (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('train_workouts_day', 'train_cardio_day')) = 2
    and (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name like 'train\_%'
           and grantee in ('anon', 'PUBLIC')) = 0
    and (select count(*) from supabase_migrations.schema_migrations where version = '20261219300000') = 1
    and (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions') and not rowsecurity) = 0
  ) as viskas_gerai;
