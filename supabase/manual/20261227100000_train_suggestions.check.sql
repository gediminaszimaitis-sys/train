-- TRAIN: check after 20261227100000_train_suggestions. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true. It only reads: it changes nothing.
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'train_suggestions') as lentele, -- 1
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'train_suggestions' and not rowsecurity) as be_rls, -- 0
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'train_suggestions') as taisykles, -- 3
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_suggestions' and grantee in ('anon', 'PUBLIC')) as anon_teises, -- 0
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_suggestions' and grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')) as trynimo_teises, -- 0
  (select count(*) from pg_trigger where tgrelid = to_regclass('public.train_suggestions') and not tgisinternal and tgname in ('train_suggestions_updated', 'train_suggestions_exercise', 'train_suggestions_only_by_function', 'train_suggestions_unchanged')) as trigeriai, -- 4
  (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'train_suggestions' and indexname in ('train_suggestions_one_open', 'train_suggestions_one_per_workout', 'train_suggestions_by_exercise')) as indeksai, -- 3
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('train_save_suggestion', 'train_decide_suggestion', 'train_reps_ok')) as funkcijos, -- 3
  (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name in ('train_save_suggestion', 'train_decide_suggestion', 'train_reps_ok') and grantee in ('anon', 'PUBLIC')) as anon_funkcijos, -- 0
  (select count(*) from supabase_migrations.schema_migrations where version = '20261227100000') as istorijos_eilute, -- 1
  (
    (select count(*) from pg_tables where schemaname = 'public' and tablename = 'train_suggestions') = 1
    and (select count(*) from pg_tables where schemaname = 'public' and tablename = 'train_suggestions' and not rowsecurity) = 0
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'train_suggestions') = 3
    and (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_suggestions' and grantee in ('anon', 'PUBLIC')) = 0
    and (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_suggestions' and grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')) = 0
    and (select count(*) from pg_trigger where tgrelid = to_regclass('public.train_suggestions') and not tgisinternal and tgname in ('train_suggestions_updated', 'train_suggestions_exercise', 'train_suggestions_only_by_function', 'train_suggestions_unchanged')) = 4
    and (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'train_suggestions' and indexname in ('train_suggestions_one_open', 'train_suggestions_one_per_workout', 'train_suggestions_by_exercise')) = 3
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('train_save_suggestion', 'train_decide_suggestion', 'train_reps_ok')) = 3
    and (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name in ('train_save_suggestion', 'train_decide_suggestion', 'train_reps_ok') and grantee in ('anon', 'PUBLIC')) = 0
    and (select count(*) from supabase_migrations.schema_migrations where version = '20261227100000') = 1
  ) as viskas_gerai;
