-- TR-1.4: "what I did last time", read only. For each exercise: the sets of its latest FINISHED workout, so the workout
-- screen can show them before and during the workout, also offline (the phone downloads them for all the owner's exercises).
-- The earlier migrations are applied and stay as they are; this one only adds a function.
--
-- security invoker: row level security of the tables still applies, so another user's rows are never seen. It reads only
-- the *_live views (deleted workouts, exercises and sets are not shown), only workouts with status 'done' (an active or
-- unsent workout is never "last time"), and every set of that workout of that exercise, warm-ups included (set_type tells
-- them apart; the phone decides what to show). A workout where the exercise has no live set does not count.
-- p_exercise_ids null = all exercises of the user. The phone's own not-yet-sent workout is newer than anything here;
-- that is decided on the phone.

create function public.train_last_sets(p_exercise_ids uuid[] default null)
returns table (
  exercise_id uuid, workout_id uuid, workout_exercise_id uuid, local_date date, started_at timestamptz, exercise_position integer,
  set_position integer, set_type text, weight_kg numeric, reps integer, duration_s integer, rpe numeric, completed_at timestamptz
)
language sql stable security invoker set search_path = public, pg_temp as $$
  with s as (
    select we.exercise_id, w.id as workout_id, we.id as workout_exercise_id, w.local_date, w.started_at, we.position as exercise_position,
           st.position as set_position, st.set_type, st.weight_kg, st.reps, st.duration_s, st.rpe, st.completed_at
    from public.train_sets_live st
    join public.train_workout_exercises_live we on we.id = st.workout_exercise_id and we.user_id = st.user_id
    join public.train_workouts_live w on w.id = we.workout_id and w.user_id = we.user_id
    where w.status = 'done'
      and w.user_id = auth.uid()
      and (p_exercise_ids is null or we.exercise_id = any (p_exercise_ids))
  ), latest as (
    select distinct on (s.exercise_id) s.exercise_id, s.workout_id
    from s order by s.exercise_id, s.started_at desc, s.workout_id desc
  )
  select s.exercise_id, s.workout_id, s.workout_exercise_id, s.local_date, s.started_at, s.exercise_position,
         s.set_position, s.set_type, s.weight_kg, s.reps, s.duration_s, s.rpe, s.completed_at
  from s join latest l on l.exercise_id = s.exercise_id and l.workout_id = s.workout_id
  order by s.exercise_id, s.exercise_position, s.set_position, s.workout_exercise_id
$$;

revoke execute on function public.train_last_sets(uuid[]) from public, anon, authenticated;
grant execute on function public.train_last_sets(uuid[]) to authenticated, service_role;
