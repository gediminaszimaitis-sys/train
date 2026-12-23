-- TRAIN: check after 20261223100000_train_workout_original_span. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true. It only reads: it changes nothing.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'train_workouts'
     and column_name in ('original_started_at', 'original_ended_at')) as stulpeliai,                              -- 2
  (select count(*) from pg_trigger where tgrelid = 'public.train_workouts'::regclass and tgname = 'train_workouts_remember_span'
     and not tgisinternal) as trigeris,                                                                           -- 1
  (select count(*) from supabase_migrations.schema_migrations where version = '20261223100000') as istorijos_eilute, -- 1
  (
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'train_workouts'
       and column_name in ('original_started_at', 'original_ended_at')) = 2
    and (select count(*) from pg_trigger where tgrelid = 'public.train_workouts'::regclass and tgname = 'train_workouts_remember_span'
           and not tgisinternal) = 1
    and (select count(*) from supabase_migrations.schema_migrations where version = '20261223100000') = 1
  ) as viskas_gerai;
