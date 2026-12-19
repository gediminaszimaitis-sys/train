-- TR-1.2 support: unfinished imports that continue, undoing an import, totals for the post-import check, row counts for the backup.
-- The earlier migration (20261219100000) is applied and stays as it is; this one only adds.

-- An import that finishes an earlier, interrupted one (possibly with a newer file) points at it.
alter table public.train_imports add column continues_import_id uuid;
alter table public.train_imports add constraint train_imports_continues_fk
  foreign key (user_id, continues_import_id) references public.train_imports (user_id, id);
alter table public.train_imports add constraint train_imports_not_self check (continues_import_id is distinct from id);

-- Undo an import and everything it continues. Workouts the owner changed afterwards (revision > 1) stay unless
-- p_include_edited is true; workouts the owner deleted by hand are not touched. Safe to repeat.
create function public.train_undo_import(p_import_id uuid, p_include_edited boolean default false) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  chain uuid[];
  n_workouts integer;
  n_cardio integer;
  n_kept integer;
  n_open integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  perform set_config('train.save', 'on', true);
  if not exists (select 1 from public.train_imports where id = p_import_id and user_id = uid) then
    return jsonb_build_object('result', 'not_found');
  end if;
  with recursive c(id, depth) as (
    select i.id, 0 from public.train_imports i where i.id = p_import_id and i.user_id = uid
    union
    select i.id, c.depth + 1 from public.train_imports i join c on i.id = (
      select p.continues_import_id from public.train_imports p where p.id = c.id and p.user_id = uid)
    where i.user_id = uid and c.depth < 100
  )
  select array_agg(id) into chain from c;

  select count(*) into n_open from public.train_imports where user_id = uid and id = any (chain) and undone_at is null;
  select count(*) into n_kept from public.train_workouts
    where user_id = uid and import_id = any (chain) and deleted_at is null and revision > 1 and not p_include_edited;
  if n_open = 0 and n_kept = 0 and not exists (
    select 1 from public.train_workouts where user_id = uid and import_id = any (chain) and deleted_at is null) then
    return jsonb_build_object('result', 'already_undone');
  end if;

  update public.train_workouts set deleted_at = now(), deleted_by = 'import', revision = revision + 1
  where user_id = uid and import_id = any (chain) and deleted_at is null and (p_include_edited or revision = 1);
  get diagnostics n_workouts = row_count;

  update public.train_cardio set deleted_at = now(), deleted_by = 'import', revision = revision + 1
  where user_id = uid and import_id = any (chain) and deleted_at is null
    and (workout_id is null or workout_id in (
      select id from public.train_workouts where user_id = uid and import_id = any (chain) and deleted_by = 'import'));
  get diagnostics n_cardio = row_count;

  update public.train_imports set undone_at = now() where user_id = uid and id = any (chain) and undone_at is null;
  return jsonb_build_object('result', 'undone', 'workouts', n_workouts, 'cardio', n_cardio, 'kept_edited', n_kept);
end $$;

-- Totals over the live data of the given Hevy keys: compared on the phone with what the file promised.
create function public.train_hevy_summary(p_keys text[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with w as (
    select id from public.train_workouts_live where source = 'hevy' and external_key = any (p_keys)
  ), e as (
    select we.id from public.train_workout_exercises_live we where we.workout_id in (select id from w)
  ), s as (
    select * from public.train_sets_live where workout_exercise_id in (select id from e)
  ), c as (
    select * from public.train_cardio_live where workout_id in (select id from w)
  )
  select jsonb_build_object(
    'workouts', (select count(*) from w),
    'exercises', (select count(*) from e),
    'sets', (select count(*) from s),
    'cardio', (select count(*) from c),
    'sum_reps', (select coalesce(sum(reps), 0)::text from s),
    'sum_weight_kg', (select coalesce(sum(weight_kg), 0)::text from s),
    'sum_set_duration_s', (select coalesce(sum(duration_s), 0)::text from s),
    'sum_cardio_duration_s', (select coalesce(sum(duration_s), 0)::text from c),
    'sum_cardio_distance_m', (select coalesce(sum(distance_m), 0)::text from c));
$$;

-- The newest migration the database knows about (the backup file records it).
create function public.train_schema_version() returns text
language sql stable security definer set search_path = '' as $$
  select max(version) from supabase_migrations.schema_migrations;
$$;

-- How many rows the signed-in user has in each table, deleted ones counted separately. The backup compares its own
-- row counts with these before it says the copy is ready (a plain read returns at most 1000 rows).
create function public.train_data_counts() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t jsonb := '{}'::jsonb;
  tbl text;
  total bigint;
  gone bigint;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  foreach tbl in array array['train_exercises', 'train_exercise_muscles', 'train_exercise_aliases', 'train_exercise_settings',
    'train_routines', 'train_routine_exercises', 'train_imports', 'train_workouts', 'train_workout_exercises', 'train_sets', 'train_cardio']
  loop
    execute format('select count(*) from public.%I where user_id = $1', tbl) into total using uid;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = tbl and column_name = 'deleted_at') then
      execute format('select count(*) from public.%I where user_id = $1 and deleted_at is not null', tbl) into gone using uid;
    elsif tbl = 'train_imports' then
      execute 'select count(*) from public.train_imports where user_id = $1 and undone_at is not null' into gone using uid;
    else
      gone := 0;
    end if;
    t := t || jsonb_build_object(tbl, jsonb_build_object('total', total, 'deleted', gone));
  end loop;
  return jsonb_build_object('schema_version', public.train_schema_version(), 'tables', t);
end $$;

revoke execute on function public.train_undo_import(uuid, boolean), public.train_hevy_summary(text[]),
  public.train_schema_version(), public.train_data_counts() from public, anon, authenticated;
grant execute on function public.train_undo_import(uuid, boolean), public.train_hevy_summary(text[]),
  public.train_schema_version(), public.train_data_counts() to authenticated, service_role;
