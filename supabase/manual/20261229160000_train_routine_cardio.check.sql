-- TRAIN: check after 20261229160000_train_routine_cardio. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true. It only reads: it changes nothing.
select
  (select count(*) from pg_trigger where tgrelid = 'public.train_routine_exercises'::regclass and tgname = 'train_routine_exercises_exercise'
     and not tgisinternal and substring(tgargs from 1 for 3) = 'any'::bytea) as vartu_trigeris_any,                      -- 1
  (select count(*) from pg_trigger where tgrelid = 'public.train_routine_exercises'::regclass and tgname = 'train_routine_exercises_cardio_sets'
     and not tgisinternal) as serijos_trigeris,                                                                     -- 1
  (select count(*) from supabase_migrations.schema_migrations where version = '20261229160000') as istorijos_eilute, -- 1
  (
    (select count(*) from pg_trigger where tgrelid = 'public.train_routine_exercises'::regclass and tgname = 'train_routine_exercises_exercise'
       and not tgisinternal and substring(tgargs from 1 for 3) = 'any'::bytea) = 1
    and (select count(*) from pg_trigger where tgrelid = 'public.train_routine_exercises'::regclass and tgname = 'train_routine_exercises_cardio_sets'
           and not tgisinternal) = 1
    and (select count(*) from supabase_migrations.schema_migrations where version = '20261229160000') = 1
  ) as viskas_gerai;
