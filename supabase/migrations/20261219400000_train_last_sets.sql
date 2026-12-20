-- TR-1.4: "what I did last time", read only. For each exercise: the sets of its latest FINISHED workout, so the workout
-- screen can show them before and during the workout, also offline (the phone downloads them for all the owner's exercises).
-- The earlier migrations are applied and stay as they are; this one only adds a function.
--
-- security invoker: row level security of the tables still applies, so another user's rows are never seen. It reads only
-- the *_live views (deleted workouts, exercises and sets are not shown), only workouts with status 'done' (an active or
-- unsent workout is never "last time"), and every set of that exercise in that workout, warm-ups included (set_type tells
-- them apart; the phone decides what to show). p_exercise_ids null = all exercises of the user.
-- The phone's own not-yet-sent workout is newer than anything here; that is decided on the phone.
--
-- enable_bitmapscan is off for this function only: on a database that has no statistics yet (a fresh or freshly imported
-- one) the planner otherwise combines two bitmap index scans once per workout and the call takes seconds; with it off
-- the same query takes tens of milliseconds with or without statistics (measured by scripts/measure-last-sets.mjs).

create function public.train_last_sets(p_exercise_ids uuid[] default null)
returns table (
  exercise_id uuid, workout_id uuid, workout_exercise_id uuid, local_date date, started_at timestamptz, exercise_position integer,
  set_position integer, set_type text, weight_kg numeric, reps integer, duration_s integer, rpe numeric, completed_at timestamptz
)
language sql stable security invoker set search_path = public, pg_temp set enable_bitmapscan = off as $$
  with c as (
    select we.exercise_id as ex_id, we.id as we_id, w.id as wid, w.local_date as ld, w.started_at as st, we.position as epos
    from public.train_workout_exercises_live we
    join public.train_workouts_live w on w.id = we.workout_id and w.user_id = we.user_id
    where we.user_id = auth.uid() and w.status = 'done' and (p_exercise_ids is null or we.exercise_id = any (p_exercise_ids))
  ), l as (
    select distinct on (ex_id) ex_id, wid from c order by ex_id, st desc, wid desc
  )
  select c.ex_id, c.wid, c.we_id, c.ld, c.st, c.epos, s.position, s.set_type, s.weight_kg, s.reps, s.duration_s, s.rpe, s.completed_at
  from c
  join l on l.ex_id = c.ex_id and l.wid = c.wid
  join public.train_sets_live s on s.workout_exercise_id = c.we_id
  order by c.ex_id, c.epos, s.position, c.we_id
$$;

revoke execute on function public.train_last_sets(uuid[]) from public, anon, authenticated;
grant execute on function public.train_last_sets(uuid[]) to authenticated, service_role;
