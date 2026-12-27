-- TRAIN: check after 20261219100000_train_data_model. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true and the numbers equal the expected ones written in the comments.
-- (The exercise counts are of the owner's 62 exercises, the ones with a Hevy name; the catalogue of TR-1.7 adds more later.)
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions')) as lenteles,                          -- 12
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions') and not rowsecurity) as be_rls,       -- 0
  (select count(*) from public.train_exercises where user_id is null and id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy')) as bendri_pratimai,                                         -- 62
  (select count(*) from public.train_exercise_aliases where user_id is null and source = 'hevy') as hevy_pavadinimai,             -- 62
  (select count(*) from public.train_exercises where user_id is null and kind = 'cardio' and id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy')) as kardio_pratimai,                     -- 4
  (select count(*) from (
     select e.id from public.train_exercises e
     left join public.train_exercise_muscles m on m.exercise_id = e.id and m.share = 1 and m.deleted_at is null
     where e.user_id is null and e.id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy') and e.kind <> 'cardio' group by e.id having count(m.id) = 1) x) as su_vienu_pagrindiniu_raumeniu,    -- 58
  (select count(*) from public.train_exercise_muscles where user_id is null and exercise_id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy')) as raumenu_eilutes,                                  -- 125
  (select count(*) from pg_policies where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions')) as taisykles,                      -- 36
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'train\_%'
     and grantee = 'anon') as anon_teises,                                                                                       -- 0
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'train\_%'
     and grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')) as trynimo_teises,                              -- 0
  (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name like 'train\_%'
     and grantee in ('anon', 'PUBLIC')) as anon_funkcijos,                                                                       -- 0
  (select count(*) from supabase_migrations.schema_migrations where version = '20261219100000') as istorijos_eilute,              -- 1
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v' and c.relname like 'train\_%\_live'
       and 'security_invoker=true' = any (c.reloptions)) as rodiniai,                                                            -- 4
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('train_save_workout', 'train_save_cardio', 'train_set_workout_deleted', 'train_set_cardio_deleted')) as funkcijos, -- 4
  (
    (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions')) = 12
    and (select count(*) from pg_tables where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions') and not rowsecurity) = 0
    and (select count(*) from public.train_exercises where user_id is null and id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy')) = 62
    and (select count(*) from public.train_exercise_aliases where user_id is null and source = 'hevy') = 62
    and (select count(*) from public.train_exercises where user_id is null and kind = 'cardio' and id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy')) = 4
    and (select count(*) from (
           select e.id from public.train_exercises e
           left join public.train_exercise_muscles m on m.exercise_id = e.id and m.share = 1 and m.deleted_at is null
           where e.user_id is null and e.id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy') and e.kind <> 'cardio' group by e.id having count(m.id) = 1) x) = 58
    and (select count(*) from public.train_exercise_muscles where user_id is null and exercise_id in (select exercise_id from public.train_exercise_aliases where user_id is null and source = 'hevy')) = 125
    and (select count(*) from pg_policies where schemaname = 'public' and tablename like 'train\_%' and tablename not in ('train_exercise_info', 'train_suggestions')) = 36
    and (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'train\_%' and grantee = 'anon') = 0
    and (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'train\_%'
           and grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')) = 0
    and (select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name like 'train\_%'
           and grantee in ('anon', 'PUBLIC')) = 0
    and (select count(*) from supabase_migrations.schema_migrations where version = '20261219100000') = 1
    and (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'v' and c.relname like 'train\_%\_live'
             and 'security_invoker=true' = any (c.reloptions)) = 4
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('train_save_workout', 'train_save_cardio', 'train_set_workout_deleted', 'train_set_cardio_deleted')) = 4
  ) as viskas_gerai;
