-- TR-1.3 (part A): what the history screens read, and safe saving of routines and exercise settings.
-- The earlier migrations are applied and stay as they are; this one only adds (and guards three tables).
--
-- 1. train_history_summary: one row per workout and per cardio record that is not inside a workout, for the list,
--    the calendar and the search. It is built on the *_live views, so deleted workouts (and everything in them) never show.
--    No new index: train_workouts_day and train_cardio_day (user_id, local_date) already exist.
-- 2. Routines and exercise settings get a revision, and are written only by functions (like workouts are).

-- ---------------------------------------------------------------- revision for routines and settings

alter table public.train_routines
  add column revision integer not null default 1 check (revision >= 1),
  add column last_change_id uuid;
alter table public.train_exercise_settings
  add column revision integer not null default 1 check (revision >= 1),
  add column last_change_id uuid;

-- ---------------------------------------------------------------- only the functions write

-- A direct insert or update from the app is refused: it would skip the revision check. The functions below switch the
-- guard off for their own transaction only (the setting lasts until the end of the transaction).
create function public.train_require_routine_function() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('train.save_routine', true) is distinct from 'on' then
    raise exception 'Use train_save_routine / train_set_routine_archived / train_save_exercise_settings to change routines and settings'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger train_routines_only_by_function before insert or update on public.train_routines
  for each row execute function public.train_require_routine_function();
create trigger train_routine_exercises_only_by_function before insert or update on public.train_routine_exercises
  for each row execute function public.train_require_routine_function();
create trigger train_exercise_settings_only_by_function before insert or update on public.train_exercise_settings
  for each row execute function public.train_require_routine_function();

revoke execute on function public.train_require_routine_function() from public, anon, authenticated;

-- ---------------------------------------------------------------- saving a routine
-- { change_id, base_revision, routine: { id, name, position }, exercises: [ { id, exercise_id, position, sets, superset_group, note } ] }
-- "exercises" is the WHOLE list: an exercise that is not in it is marked deleted (deleted_at), and one sent again comes back.
-- A missing or non-list "exercises" is an error, never "remove everything". Send [] for a routine with no exercises.
-- "sets" may be null (unknown), e.g. when an exercise had only warm-up sets; it is never turned into 0.
--
-- Answer: { result, revision, last_change_id }
--   saved      written (revision went up by one)
--   duplicate  this exact change (change_id) was already written; nothing changed. A lost answer is therefore never a
--              conflict with itself: the phone sends the same change again and gets "duplicate".
--   conflict   base_revision is not the server's revision; nothing changed (the owner decides)
--   archived   the routine is archived; restore it first

create function public.train_save_routine(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r jsonb := p -> 'routine';
  rid uuid;
  change uuid;
  base integer;
  rname text;
  cur public.train_routines%rowtype;
  new_rev integer;
  ex jsonb;
  ord integer;
  eid uuid;
  cnt integer;
  ids uuid[] := '{}';
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if r is null or jsonb_typeof(r) <> 'object' then
    raise exception 'The routine is missing' using errcode = '22023';
  end if;
  rid := public.train_uuid(r, 'id');
  change := public.train_uuid(p, 'change_id');
  base := public.train_num(p, 'base_revision')::integer;
  rname := public.train_txt(r, 'name');
  if rid is null or change is null then
    raise exception 'The routine id and change_id are required' using errcode = '22023';
  end if;
  if rname is null then
    raise exception 'The routine needs a name' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'exercises') is distinct from 'array' then
    raise exception 'exercises must be a list (use [] for none)' using errcode = '22023';
  end if;
  for ex in select value from jsonb_array_elements(p -> 'exercises') loop
    if jsonb_typeof(ex) is distinct from 'object' then
      raise exception 'every exercise must be an object' using errcode = '22023';
    end if;
    if public.train_uuid(ex, 'id') is null or public.train_uuid(ex, 'exercise_id') is null then
      raise exception 'Every routine exercise needs an id and an exercise_id' using errcode = '22023';
    end if;
  end loop;
  perform set_config('train.save_routine', 'on', true);

  select * into cur from public.train_routines where id = rid and user_id = uid for update;
  if found then
    if cur.last_change_id = change then
      return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    if cur.archived_at is not null then
      return jsonb_build_object('result', 'archived', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    if base is distinct from cur.revision then
      return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
    end if;
    update public.train_routines set
      name = rname,
      position = coalesce(public.train_num(r, 'position')::integer, cur.position),
      revision = cur.revision + 1,
      last_change_id = change
    where id = rid and user_id = uid
    returning revision into new_rev;
  else
    if base is not null then
      -- The phone thinks the routine exists on the server, but it does not: nothing to build on.
      return jsonb_build_object('result', 'conflict', 'revision', null, 'last_change_id', null);
    end if;
    begin
      insert into public.train_routines (id, user_id, name, position, revision, last_change_id)
      values (rid, uid, rname, coalesce(public.train_num(r, 'position')::integer, 0), 1, change)
      returning revision into new_rev;
    exception when unique_violation then
      -- Two sends of the same change arriving together: the second one finds the first already written.
      select * into cur from public.train_routines where id = rid and user_id = uid;
      if found and cur.last_change_id = change then
        return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
      end if;
      raise exception 'This routine id is already taken' using errcode = '23505';
    end;
  end if;

  for ex, ord in
    select e.value, e.ordinality::integer - 1 from jsonb_array_elements(p -> 'exercises') with ordinality as e(value, ordinality)
  loop
    eid := public.train_uuid(ex, 'id');
    if eid = any (ids) then
      raise exception 'Routine exercise record % is sent twice', eid using errcode = '22023';
    end if;
    insert into public.train_routine_exercises (id, user_id, routine_id, exercise_id, position, sets, superset_group, note)
    values (eid, uid, rid, public.train_uuid(ex, 'exercise_id'), coalesce(public.train_num(ex, 'position')::integer, ord),
            public.train_num(ex, 'sets')::integer, public.train_num(ex, 'superset_group')::integer, public.train_txt(ex, 'note'))
    on conflict (id) do update set
      exercise_id = excluded.exercise_id, position = excluded.position, sets = excluded.sets,
      superset_group = excluded.superset_group, note = excluded.note, deleted_at = null
    where public.train_routine_exercises.user_id = uid and public.train_routine_exercises.routine_id = rid;
    get diagnostics cnt = row_count;
    if cnt = 0 then
      raise exception 'Routine exercise record % belongs to another routine', eid using errcode = '42501';
    end if;
    ids := ids || eid;
  end loop;
  update public.train_routine_exercises set deleted_at = now()
  where user_id = uid and routine_id = rid and deleted_at is null and id <> all (ids);

  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', change);
end $$;

-- Archive (p_archived = true) or restore a routine. Both check the revision, like every other change.
create function public.train_set_routine_archived(p_id uuid, p_base_revision integer, p_change_id uuid, p_archived boolean)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.train_routines%rowtype;
  new_rev integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if p_change_id is null or p_archived is null then
    raise exception 'change_id and p_archived are required' using errcode = '22023';
  end if;
  perform set_config('train.save_routine', 'on', true);
  select * into cur from public.train_routines where id = p_id and user_id = uid for update;
  if not found then
    return jsonb_build_object('result', 'not_found', 'revision', null, 'last_change_id', null);
  end if;
  if cur.last_change_id = p_change_id then
    return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
  end if;
  if p_base_revision is distinct from cur.revision then
    return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
  end if;
  update public.train_routines set
    archived_at = case when p_archived then coalesce(archived_at, now()) else null end,
    revision = revision + 1, last_change_id = p_change_id
  where id = p_id and user_id = uid returning revision into new_rev;
  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', p_change_id);
end $$;

-- ---------------------------------------------------------------- saving exercise settings
-- { change_id, base_revision, settings: { exercise_id, rep_min, rep_max, target_rpe, rest_s, button_step_kg, step_kg } }
-- One row per owner and exercise. The data is the WHOLE row: an empty or missing value is "use the default" (null,
-- never 0), and button_step_kg falls back to its default 1.25. So saving all-empty values is the way back to the defaults.
-- Answer: { result, revision, last_change_id } with saved / duplicate / conflict as for routines.
-- The first save of an exercise has base_revision null; if a row already exists (another phone made it) that is a conflict.

create function public.train_save_exercise_settings(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s jsonb := p -> 'settings';
  xid uuid;
  change uuid;
  base integer;
  cur public.train_exercise_settings%rowtype;
  new_rev integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if s is null or jsonb_typeof(s) <> 'object' then
    raise exception 'The settings are missing' using errcode = '22023';
  end if;
  xid := public.train_uuid(s, 'exercise_id');
  change := public.train_uuid(p, 'change_id');
  base := public.train_num(p, 'base_revision')::integer;
  if xid is null or change is null then
    raise exception 'The exercise_id and change_id are required' using errcode = '22023';
  end if;
  perform set_config('train.save_routine', 'on', true);

  select * into cur from public.train_exercise_settings where user_id = uid and exercise_id = xid for update;
  if found then
    if cur.last_change_id = change then
      return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    if base is distinct from cur.revision then
      return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
    end if;
    update public.train_exercise_settings set
      rep_min = public.train_num(s, 'rep_min')::integer,
      rep_max = public.train_num(s, 'rep_max')::integer,
      target_rpe = public.train_num(s, 'target_rpe'),
      rest_s = public.train_num(s, 'rest_s')::integer,
      button_step_kg = coalesce(public.train_num(s, 'button_step_kg'), 1.25),
      step_kg = public.train_num(s, 'step_kg'),
      revision = cur.revision + 1,
      last_change_id = change
    where id = cur.id
    returning revision into new_rev;
  else
    if base is not null then
      return jsonb_build_object('result', 'conflict', 'revision', null, 'last_change_id', null);
    end if;
    begin
      insert into public.train_exercise_settings (user_id, exercise_id, rep_min, rep_max, target_rpe, rest_s, button_step_kg, step_kg,
                                                  revision, last_change_id)
      values (uid, xid, public.train_num(s, 'rep_min')::integer, public.train_num(s, 'rep_max')::integer,
              public.train_num(s, 'target_rpe'), public.train_num(s, 'rest_s')::integer,
              coalesce(public.train_num(s, 'button_step_kg'), 1.25), public.train_num(s, 'step_kg'), 1, change)
      returning revision into new_rev;
    exception when unique_violation then
      select * into cur from public.train_exercise_settings where user_id = uid and exercise_id = xid;
      if found and cur.last_change_id = change then
        return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
      end if;
      return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
    end;
  end if;
  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', change);
end $$;

revoke execute on function public.train_save_routine(jsonb), public.train_set_routine_archived(uuid, integer, uuid, boolean),
  public.train_save_exercise_settings(jsonb) from public, anon, authenticated;
grant execute on function public.train_save_routine(jsonb), public.train_set_routine_archived(uuid, integer, uuid, boolean),
  public.train_save_exercise_settings(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------- the history list
-- One row per workout, and one per cardio record that is NOT inside a workout (cardio inside a workout is part of that
-- workout's row: counted in cardio_count and its exercise is in exercise_ids, but it is not listed a second time).
-- kind: 'workout' | 'cardio'. Read it with the order (local_date desc, started_at desc, id): stable, so paging by
-- 1000 neither skips nor repeats a row. Names are not here: exercise_ids point to the exercise list the phone keeps.
--   duration_s       workout: ended_at - started_at (null while it is still going); cardio: its own duration
--   working_sets     sets that are not warm-up sets (a set without weight or reps is still a set: nothing is guessed)
--   has_pain         some exercise of the workout was marked as hurting
--   rpe              workout: session RPE; cardio: its RPE (null when not given)
-- security_invoker: row level security of the tables still applies, so nobody sees another user's rows.
-- The name does not end in _live on purpose: the check of migration 20261219100000 counts the four "train_%_live" views.

create view public.train_history_summary with (security_invoker = true) as
  select
    'workout'::text as kind,
    w.id,
    w.local_date,
    w.started_at,
    w.ended_at,
    w.status,
    w.name,
    w.note,
    case when w.ended_at is null then null else extract(epoch from (w.ended_at - w.started_at))::integer end as duration_s,
    w.source,
    w.revision,
    w.session_rpe as rpe,
    x.exercise_count,
    x.exercise_ids || coalesce(c.exercise_ids, '{}'::uuid[]) as exercise_ids,
    coalesce(s.set_count, 0) as set_count,
    coalesce(s.working_sets, 0) as working_sets,
    coalesce(c.cardio_count, 0) as cardio_count,
    x.has_pain,
    null::text as cardio_type,
    null::numeric as distance_m,
    null::integer as avg_hr
  from public.train_workouts_live w
  cross join lateral (
    select count(*)::integer as exercise_count,
           coalesce(array_agg(e.exercise_id order by e.position, e.id), '{}'::uuid[]) as exercise_ids,
           coalesce(bool_or(e.pain), false) as has_pain
    from public.train_workout_exercises_live e
    where e.workout_id = w.id and e.user_id = w.user_id
  ) x
  left join lateral (
    select count(*)::integer as set_count, count(*) filter (where st.set_type <> 'warmup')::integer as working_sets
    from public.train_sets_live st
    where st.workout_exercise_id in (select e.id from public.train_workout_exercises_live e where e.workout_id = w.id and e.user_id = w.user_id)
  ) s on true
  left join lateral (
    select count(*)::integer as cardio_count, array_agg(cd.exercise_id order by cd.started_at, cd.id) as exercise_ids
    from public.train_cardio_live cd
    where cd.workout_id = w.id and cd.user_id = w.user_id
  ) c on true
  union all
  select
    'cardio'::text,
    cd.id,
    cd.local_date,
    cd.started_at,
    case when cd.duration_s is null then null else cd.started_at + make_interval(secs => cd.duration_s) end,
    'done'::text,
    null::text,
    null::text,
    cd.duration_s,
    cd.source,
    cd.revision,
    cd.rpe,
    0,
    array[cd.exercise_id],
    0,
    0,
    0,
    false,
    cd.type,
    cd.distance_m,
    cd.avg_hr
  from public.train_cardio_live cd
  where cd.workout_id is null;

revoke all on public.train_history_summary from anon, authenticated;
grant select on public.train_history_summary to authenticated, service_role;
