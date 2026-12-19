-- TR-1.1: TRAIN data model for stage 1 (exercises, routines, workouts, sets, cardio, imports).
-- Rules in short:
--   * Every table has row level security. The app has no DELETE right anywhere: removal is a deleted_at mark, so it can be undone.
--   * Shared exercises (user_id is null) are readable by everybody who is signed in and changeable by nobody but a migration.
--   * Workouts, their exercises, sets and cardio change only through train_save_workout and friends (revision, conflicts, retries).
--   * Unknown is null, never 0.

-- ---------------------------------------------------------------- helpers

create function public.train_set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function public.train_txt(j jsonb, k text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select nullif(btrim(j ->> k), '')
$$;

-- A number from JSON; an empty text is null, "7,5" is 7.5.
create function public.train_num(j jsonb, k text) returns numeric
language sql immutable parallel safe set search_path = '' as $$
  select nullif(replace(btrim(j ->> k), ',', '.'), '')::numeric
$$;

create function public.train_ts(j jsonb, k text) returns timestamptz
language sql immutable parallel safe set search_path = '' as $$
  select nullif(btrim(j ->> k), '')::timestamptz
$$;

create function public.train_uuid(j jsonb, k text) returns uuid
language sql immutable parallel safe set search_path = '' as $$
  select nullif(btrim(j ->> k), '')::uuid
$$;

-- The local day is always counted in Europe/Vilnius.
create function public.train_local_date(ts timestamptz) returns date
language sql immutable parallel safe set search_path = '' as $$
  select (ts at time zone 'Europe/Vilnius')::date
$$;

-- ---------------------------------------------------------------- exercises

create table public.train_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade, -- null = shared exercise
  name_lt text not null check (btrim(name_lt) <> ''),
  kind text not null check (kind in ('strength', 'time', 'cardio')),
  load_kind text not null check (load_kind in ('external', 'per_hand', 'bodyweight', 'assisted', 'none')),
  equipment text,
  step_kg numeric(6, 3) check (step_kg > 0 and step_kg <= 100),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'cardio') = (load_kind = 'none'))
);
create unique index train_exercises_shared_name on public.train_exercises (lower(name_lt)) where user_id is null;
create index train_exercises_user on public.train_exercises (user_id);

-- Muscles of an exercise: share 1 = main muscle, 0.5 = helping muscle. A cardio exercise has none.
create table public.train_exercise_muscles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade, -- always the same as the exercise's
  exercise_id uuid not null references public.train_exercises (id) on delete cascade,
  muscle text not null check (muscle in (
    'abs', 'back', 'biceps', 'calves', 'chest', 'forearms', 'front_delt', 'glutes', 'hamstrings', 'hip_flexors',
    'lower_back', 'obliques', 'quads', 'rear_delt', 'side_delt', 'traps', 'triceps')),
  share numeric(2, 1) not null check (share in (1, 0.5)),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index train_exercise_muscles_one_muscle on public.train_exercise_muscles (exercise_id, muscle) where deleted_at is null;
create unique index train_exercise_muscles_one_main on public.train_exercise_muscles (exercise_id) where share = 1 and deleted_at is null;
create index train_exercise_muscles_exercise on public.train_exercise_muscles (exercise_id);

-- Other names of an exercise (Hevy names, names the owner linked by hand). user_id null = shared name.
create table public.train_exercise_aliases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  source text not null check (source in ('hevy', 'manual')),
  external_name text not null check (btrim(external_name) <> ''),
  exercise_id uuid not null references public.train_exercises (id) on delete cascade,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index train_exercise_aliases_one_name on public.train_exercise_aliases
  (coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), source, lower(external_name)) where deleted_at is null;
create index train_exercise_aliases_exercise on public.train_exercise_aliases (exercise_id);

create table public.train_exercise_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.train_exercises (id),
  rep_min integer check (rep_min >= 1 and rep_min <= 1000),
  rep_max integer check (rep_max >= 1 and rep_max <= 1000),
  target_rpe numeric(3, 1) check (target_rpe >= 1 and target_rpe <= 10 and target_rpe * 2 = round(target_rpe * 2)),
  rest_s integer check (rest_s >= 0 and rest_s <= 3600),
  button_step_kg numeric(5, 3) not null default 1.25 check (button_step_kg >= 0.5 and button_step_kg <= 10),
  step_kg numeric(6, 3) check (step_kg > 0 and step_kg <= 100), -- owner's override of train_exercises.step_kg
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, exercise_id),
  check (rep_max is null or rep_min is null or rep_max >= rep_min)
);

-- ---------------------------------------------------------------- routines
-- Order is the position number, but positions do not have to be unique: moving, swapping and bringing a removed
-- exercise back must never be blocked by a row that is already removed. Read in the order (position, created_at, id).

create table public.train_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  position integer not null default 0 check (position >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.train_routine_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  routine_id uuid not null,
  exercise_id uuid not null references public.train_exercises (id),
  position integer not null default 0 check (position >= 0),
  sets integer check (sets >= 1 and sets <= 50),
  superset_group integer check (superset_group >= 1),
  note text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, routine_id) references public.train_routines (user_id, id)
);
create index train_routine_exercises_routine on public.train_routine_exercises (routine_id);

-- ---------------------------------------------------------------- imports (the import itself is TR-1.2)

create table public.train_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('hevy')),
  file_hash text not null check (btrim(file_hash) <> ''),
  counts jsonb,
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
-- The same file may be imported again only after the earlier import of it was undone.
create unique index train_imports_one_live_file on public.train_imports (user_id, source, file_hash) where undone_at is null;

-- ---------------------------------------------------------------- workouts

create table public.train_workouts (
  id uuid primary key, -- made on the phone, so a repeated send updates the same row
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text,
  status text not null check (status in ('active', 'done')),
  started_at timestamptz not null,
  ended_at timestamptz,
  local_date date not null,
  routine_id uuid,
  session_rpe numeric(3, 1) check (session_rpe >= 1 and session_rpe <= 10 and session_rpe * 2 = round(session_rpe * 2)),
  note text,
  source text not null default 'train' check (source in ('train', 'hevy')),
  external_key text,
  import_id uuid,
  revision integer not null default 1 check (revision >= 1),
  last_change_id uuid,
  deleted_at timestamptz,
  deleted_by text check (deleted_by in ('owner', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, routine_id) references public.train_routines (user_id, id),
  foreign key (user_id, import_id) references public.train_imports (user_id, id),
  check (ended_at is null or ended_at >= started_at),
  check (status <> 'done' or ended_at is not null),
  check ((deleted_at is null) = (deleted_by is null))
);
-- One workout per external key. A workout that the import-undo removed (deleted_by = 'import') frees its key, so the
-- same file can be imported again; one the owner deleted by hand keeps it, so the import does not bring it back.
create unique index train_workouts_external_key on public.train_workouts (user_id, source, external_key)
  where external_key is not null and deleted_by is distinct from 'import';
create index train_workouts_day on public.train_workouts (user_id, local_date);

create table public.train_workout_exercises (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id uuid not null,
  exercise_id uuid not null references public.train_exercises (id),
  position integer not null default 0 check (position >= 0),
  superset_group integer check (superset_group >= 1),
  note text,
  pain boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, workout_id) references public.train_workouts (user_id, id)
);
create index train_workout_exercises_workout on public.train_workout_exercises (workout_id);
create index train_workout_exercises_exercise on public.train_workout_exercises (user_id, exercise_id);

create table public.train_sets (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_exercise_id uuid not null,
  position integer not null default 0 check (position >= 0),
  set_type text not null default 'normal' check (set_type in ('warmup', 'normal', 'drop', 'failure')),
  weight_kg numeric(7, 3) check (weight_kg >= 0 and weight_kg <= 1000),
  reps integer check (reps >= 0 and reps <= 1000),
  duration_s integer check (duration_s >= 0),
  rpe numeric(3, 1) check (rpe >= 1 and rpe <= 10 and rpe * 2 = round(rpe * 2)),
  completed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, workout_exercise_id) references public.train_workout_exercises (user_id, id)
);
create index train_sets_exercise on public.train_sets (workout_exercise_id);

-- Cardio: inside a workout (workout_id set) or on its own (workout_id null).
create table public.train_cardio (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id uuid,
  exercise_id uuid not null references public.train_exercises (id),
  type text check (type in ('easy', 'tempo', 'interval', 'long')),
  started_at timestamptz not null,
  local_date date not null,
  duration_s integer check (duration_s >= 0),
  distance_m numeric(9, 1) check (distance_m >= 0),
  avg_hr integer check (avg_hr >= 30 and avg_hr <= 250),
  max_hr integer check (max_hr >= 30 and max_hr <= 250),
  rpe numeric(3, 1) check (rpe >= 1 and rpe <= 10 and rpe * 2 = round(rpe * 2)),
  source text not null default 'train' check (source in ('train', 'hevy')),
  external_key text,
  import_id uuid,
  revision integer not null default 1 check (revision >= 1),
  last_change_id uuid,
  deleted_at timestamptz,
  deleted_by text check (deleted_by in ('owner', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, workout_id) references public.train_workouts (user_id, id),
  foreign key (user_id, import_id) references public.train_imports (user_id, id),
  check (avg_hr is null or max_hr is null or max_hr >= avg_hr),
  check ((deleted_at is null) = (deleted_by is null))
);
create unique index train_cardio_external_key on public.train_cardio (user_id, source, external_key)
  where external_key is not null and deleted_by is distinct from 'import';
create index train_cardio_day on public.train_cardio (user_id, local_date);
create index train_cardio_workout on public.train_cardio (workout_id);

-- ---------------------------------------------------------------- guards (triggers)

create trigger train_exercises_updated before update on public.train_exercises for each row execute function public.train_set_updated_at();
create trigger train_exercise_muscles_updated before update on public.train_exercise_muscles for each row execute function public.train_set_updated_at();
create trigger train_exercise_aliases_updated before update on public.train_exercise_aliases for each row execute function public.train_set_updated_at();
create trigger train_exercise_settings_updated before update on public.train_exercise_settings for each row execute function public.train_set_updated_at();
create trigger train_routines_updated before update on public.train_routines for each row execute function public.train_set_updated_at();
create trigger train_routine_exercises_updated before update on public.train_routine_exercises for each row execute function public.train_set_updated_at();
create trigger train_imports_updated before update on public.train_imports for each row execute function public.train_set_updated_at();
create trigger train_workouts_updated before update on public.train_workouts for each row execute function public.train_set_updated_at();
create trigger train_workout_exercises_updated before update on public.train_workout_exercises for each row execute function public.train_set_updated_at();
create trigger train_sets_updated before update on public.train_sets for each row execute function public.train_set_updated_at();
create trigger train_cardio_updated before update on public.train_cardio for each row execute function public.train_set_updated_at();

-- A record may use only a shared exercise or the owner's own. Argument: which exercise kinds are allowed
-- ('lifting' = strength or time, 'cardio', 'any'). Checked here, not with a key, because shared exercises have no user_id.
create function public.train_check_exercise_access() returns trigger
language plpgsql set search_path = '' as $$
declare
  ex public.train_exercises%rowtype;
begin
  select * into ex from public.train_exercises where id = new.exercise_id;
  if not found then
    raise exception 'Exercise % is not available', new.exercise_id using errcode = '42501';
  end if;
  if ex.user_id is not null and ex.user_id is distinct from new.user_id then
    raise exception 'Exercise % belongs to somebody else', new.exercise_id using errcode = '42501';
  end if;
  if tg_argv[0] = 'lifting' and ex.kind = 'cardio' then
    raise exception 'A cardio exercise cannot be used here' using errcode = '23514';
  end if;
  if tg_argv[0] = 'cardio' and ex.kind <> 'cardio' then
    raise exception 'Only a cardio exercise can be used here' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger train_workout_exercises_exercise before insert or update of exercise_id, user_id on public.train_workout_exercises
  for each row execute function public.train_check_exercise_access('lifting');
create trigger train_routine_exercises_exercise before insert or update of exercise_id, user_id on public.train_routine_exercises
  for each row execute function public.train_check_exercise_access('lifting');
create trigger train_exercise_settings_exercise before insert or update of exercise_id, user_id on public.train_exercise_settings
  for each row execute function public.train_check_exercise_access('any');
create trigger train_cardio_exercise before insert or update of exercise_id, user_id on public.train_cardio
  for each row execute function public.train_check_exercise_access('cardio');

-- A name belongs to the owner or is shared, and a shared name only points to a shared exercise.
create function public.train_check_alias_access() returns trigger
language plpgsql set search_path = '' as $$
declare
  ex public.train_exercises%rowtype;
begin
  select * into ex from public.train_exercises where id = new.exercise_id;
  if not found then
    raise exception 'Exercise % is not available', new.exercise_id using errcode = '42501';
  end if;
  if ex.user_id is not null and ex.user_id is distinct from new.user_id then
    raise exception 'Exercise % belongs to somebody else', new.exercise_id using errcode = '42501';
  end if;
  if new.user_id is null and ex.user_id is not null then
    raise exception 'A shared name cannot point to a personal exercise' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger train_exercise_aliases_exercise before insert or update of exercise_id, user_id on public.train_exercise_aliases
  for each row execute function public.train_check_alias_access();

-- Muscles always belong to the same owner as their exercise (so nobody can give a shared exercise muscles).
create function public.train_check_muscle_owner() returns trigger
language plpgsql set search_path = '' as $$
declare
  ex public.train_exercises%rowtype;
begin
  select * into ex from public.train_exercises where id = new.exercise_id;
  if not found or ex.user_id is distinct from new.user_id then
    raise exception 'Muscles must belong to the owner of the exercise' using errcode = '42501';
  end if;
  if ex.kind = 'cardio' then
    raise exception 'A cardio exercise has no muscles' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger train_exercise_muscles_owner before insert or update of exercise_id, user_id on public.train_exercise_muscles
  for each row execute function public.train_check_muscle_owner();

-- Workout data is written only by train_save_workout, train_save_cardio and the delete / restore functions below,
-- because only they check the revision. A direct write from the app is refused.
create function public.train_require_save_function() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('train.save', true) is distinct from 'on' then
    raise exception 'Use train_save_workout / train_save_cardio to change workout data' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger train_workouts_only_by_function before insert or update on public.train_workouts
  for each row execute function public.train_require_save_function();
create trigger train_workout_exercises_only_by_function before insert or update on public.train_workout_exercises
  for each row execute function public.train_require_save_function();
create trigger train_sets_only_by_function before insert or update on public.train_sets
  for each row execute function public.train_require_save_function();
create trigger train_cardio_only_by_function before insert or update on public.train_cardio
  for each row execute function public.train_require_save_function();

-- ---------------------------------------------------------------- rights and row level security

alter table public.train_exercises enable row level security;
alter table public.train_exercise_muscles enable row level security;
alter table public.train_exercise_aliases enable row level security;
alter table public.train_exercise_settings enable row level security;
alter table public.train_routines enable row level security;
alter table public.train_routine_exercises enable row level security;
alter table public.train_imports enable row level security;
alter table public.train_workouts enable row level security;
alter table public.train_workout_exercises enable row level security;
alter table public.train_sets enable row level security;
alter table public.train_cardio enable row level security;

revoke all on public.train_exercises, public.train_exercise_muscles, public.train_exercise_aliases, public.train_exercise_settings,
  public.train_routines, public.train_routine_exercises, public.train_imports, public.train_workouts,
  public.train_workout_exercises, public.train_sets, public.train_cardio from anon, authenticated;
-- No delete for the app on any table.
grant select, insert, update on public.train_exercises, public.train_exercise_muscles, public.train_exercise_aliases,
  public.train_exercise_settings, public.train_routines, public.train_routine_exercises, public.train_imports,
  public.train_workouts, public.train_workout_exercises, public.train_sets, public.train_cardio to authenticated;
grant all on public.train_exercises, public.train_exercise_muscles, public.train_exercise_aliases, public.train_exercise_settings,
  public.train_routines, public.train_routine_exercises, public.train_imports, public.train_workouts,
  public.train_workout_exercises, public.train_sets, public.train_cardio to service_role;

-- Shared rows (user_id null) can be read, never written, by the app.
create policy train_exercises_select on public.train_exercises for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy train_exercises_insert on public.train_exercises for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy train_exercises_update on public.train_exercises for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy train_exercise_muscles_select on public.train_exercise_muscles for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy train_exercise_muscles_insert on public.train_exercise_muscles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy train_exercise_muscles_update on public.train_exercise_muscles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy train_exercise_aliases_select on public.train_exercise_aliases for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy train_exercise_aliases_insert on public.train_exercise_aliases for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy train_exercise_aliases_update on public.train_exercise_aliases for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Tables that are only the owner's.
do $$
declare
  t text;
begin
  foreach t in array array[
    'train_exercise_settings', 'train_routines', 'train_routine_exercises', 'train_imports',
    'train_workouts', 'train_workout_exercises', 'train_sets', 'train_cardio'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- saving workouts
-- All four functions run with the signed-in user's own rights (security invoker), so row level security applies in them
-- too. The user is always auth.uid(); a user_id in the data is ignored.
--
-- Answer: { result, revision, last_change_id }
--   saved      the change was written (revision went up by one)
--   duplicate  this exact change (change_id) was already written earlier; nothing changed
--   conflict   base_revision is not the server's revision; nothing changed. revision and last_change_id tell the phone
--              what is on the server: if last_change_id is a change this phone sent and has not seen confirmed, the
--              answer to it was lost and the phone simply sends again with base_revision = revision.
--   deleted    the workout is deleted; restore it first
--   not_found / not_restorable   for delete and restore

create function public.train_save_workout(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  w jsonb := p -> 'workout';
  wid uuid;
  change uuid;
  base integer;
  cur public.train_workouts%rowtype;
  started timestamptz;
  new_rev integer;
  ex jsonb;
  st jsonb;
  cd jsonb;
  ord integer;
  sord integer;
  cnt integer;
  eid uuid;
  exercise_ids uuid[] := '{}';
  all_set_ids uuid[] := '{}';
  cardio_ids uuid[] := '{}';
  sid uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if w is null or jsonb_typeof(w) <> 'object' then
    raise exception 'The workout is missing' using errcode = '22023';
  end if;
  wid := public.train_uuid(w, 'id');
  change := public.train_uuid(p, 'change_id');
  base := public.train_num(p, 'base_revision')::integer;
  started := public.train_ts(w, 'started_at');
  if wid is null or change is null or started is null then
    raise exception 'The workout id, change_id and started_at are required' using errcode = '22023';
  end if;
  -- The data holds the whole workout, so a missing list would mean "everything was removed". It is refused instead:
  -- exercises and cardio must be lists, and so must the sets of every exercise. An empty list [] is allowed.
  if jsonb_typeof(p -> 'exercises') is distinct from 'array' then
    raise exception 'exercises must be a list (use [] for none)' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'cardio') is distinct from 'array' then
    raise exception 'cardio must be a list (use [] for none)' using errcode = '22023';
  end if;
  for ex in select value from jsonb_array_elements(p -> 'exercises') loop
    if jsonb_typeof(ex) is distinct from 'object' then
      raise exception 'every exercise must be an object' using errcode = '22023';
    end if;
    if jsonb_typeof(ex -> 'sets') is distinct from 'array' then
      raise exception 'the sets of an exercise must be a list (use [] for none)' using errcode = '22023';
    end if;
  end loop;
  perform set_config('train.save', 'on', true);

  select * into cur from public.train_workouts where id = wid and user_id = uid for update;
  if found then
    if cur.last_change_id = change then
      return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    if cur.deleted_at is not null then
      return jsonb_build_object('result', 'deleted', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    if base is distinct from cur.revision then
      return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
    end if;
    update public.train_workouts set
      name = public.train_txt(w, 'name'),
      status = w ->> 'status',
      started_at = started,
      ended_at = public.train_ts(w, 'ended_at'),
      local_date = public.train_local_date(started),
      routine_id = public.train_uuid(w, 'routine_id'),
      session_rpe = public.train_num(w, 'session_rpe'),
      note = public.train_txt(w, 'note'),
      revision = cur.revision + 1,
      last_change_id = change
    where id = wid and user_id = uid
    returning revision into new_rev;
  else
    if base is not null then
      -- The phone thinks the workout exists on the server, but it does not: nothing to build on.
      return jsonb_build_object('result', 'conflict', 'revision', null, 'last_change_id', null);
    end if;
    begin
      insert into public.train_workouts (id, user_id, name, status, started_at, ended_at, local_date, routine_id, session_rpe, note,
                                         source, external_key, import_id, revision, last_change_id)
      values (wid, uid, public.train_txt(w, 'name'), w ->> 'status', started, public.train_ts(w, 'ended_at'),
              public.train_local_date(started), public.train_uuid(w, 'routine_id'), public.train_num(w, 'session_rpe'),
              public.train_txt(w, 'note'), coalesce(public.train_txt(w, 'source'), 'train'), public.train_txt(w, 'external_key'),
              public.train_uuid(w, 'import_id'), 1, change)
      returning revision into new_rev;
    exception when unique_violation then
      -- Two sends of the same change arriving together: the second one finds the first already written.
      select * into cur from public.train_workouts where id = wid and user_id = uid;
      if found and cur.last_change_id = change then
        return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
      end if;
      raise exception 'This workout id or external key is already taken' using errcode = '23505';
    end;
  end if;

  -- Exercises and their sets: the data holds the whole workout; what is missing from it is marked deleted.
  for ex, ord in
    select e.value, e.ordinality::integer - 1 from jsonb_array_elements(p -> 'exercises') with ordinality as e(value, ordinality)
  loop
    eid := public.train_uuid(ex, 'id');
    if eid is null then
      raise exception 'Every exercise needs an id' using errcode = '22023';
    end if;
    if eid = any (exercise_ids) then
      raise exception 'Exercise record % is sent twice', eid using errcode = '22023';
    end if;
    insert into public.train_workout_exercises (id, user_id, workout_id, exercise_id, position, superset_group, note, pain)
    values (eid, uid, wid, public.train_uuid(ex, 'exercise_id'), coalesce(public.train_num(ex, 'position')::integer, ord),
            public.train_num(ex, 'superset_group')::integer, public.train_txt(ex, 'note'), coalesce((ex ->> 'pain')::boolean, false))
    on conflict (id) do update set
      exercise_id = excluded.exercise_id, position = excluded.position, superset_group = excluded.superset_group,
      note = excluded.note, pain = excluded.pain, deleted_at = null
    where public.train_workout_exercises.user_id = uid and public.train_workout_exercises.workout_id = wid;
    get diagnostics cnt = row_count;
    if cnt = 0 then
      raise exception 'Exercise record % belongs to another workout', eid using errcode = '42501';
    end if;
    exercise_ids := exercise_ids || eid;

    for st, sord in
      select s.value, s.ordinality::integer - 1 from jsonb_array_elements(ex -> 'sets') with ordinality as s(value, ordinality)
    loop
      sid := public.train_uuid(st, 'id');
      if sid is null then
        raise exception 'Every set needs an id' using errcode = '22023';
      end if;
      if sid = any (all_set_ids) then
        raise exception 'Set record % is sent twice', sid using errcode = '22023';
      end if;
      -- A set may move to another exercise of the same workout (an exercise replaced after sets were marked), but a
      -- set of another workout or another user never joins this one: the earlier record must be this user's and this workout's.
      insert into public.train_sets (id, user_id, workout_exercise_id, position, set_type, weight_kg, reps, duration_s, rpe, completed_at)
      values (sid, uid, eid, coalesce(public.train_num(st, 'position')::integer, sord),
              coalesce(public.train_txt(st, 'set_type'), 'normal'), public.train_num(st, 'weight_kg'),
              public.train_num(st, 'reps')::integer, public.train_num(st, 'duration_s')::integer, public.train_num(st, 'rpe'),
              public.train_ts(st, 'completed_at'))
      on conflict (id) do update set
        workout_exercise_id = excluded.workout_exercise_id,
        position = excluded.position, set_type = excluded.set_type, weight_kg = excluded.weight_kg, reps = excluded.reps,
        duration_s = excluded.duration_s, rpe = excluded.rpe, completed_at = excluded.completed_at, deleted_at = null
      where public.train_sets.user_id = uid
        and exists (select 1 from public.train_workout_exercises old
                    where old.id = public.train_sets.workout_exercise_id and old.user_id = uid and old.workout_id = wid);
      get diagnostics cnt = row_count;
      if cnt = 0 then
        raise exception 'Set record % belongs to another workout', sid using errcode = '42501';
      end if;
      all_set_ids := all_set_ids || sid;
    end loop;
  end loop;

  update public.train_workout_exercises set deleted_at = now()
  where user_id = uid and workout_id = wid and deleted_at is null and id <> all (exercise_ids);
  -- Every set of this workout that the data no longer holds, under any exercise, is marked deleted.
  update public.train_sets set deleted_at = now()
  where user_id = uid and deleted_at is null and id <> all (all_set_ids)
    and workout_exercise_id in (select id from public.train_workout_exercises where user_id = uid and workout_id = wid);

  -- Cardio inside the workout.
  for cd in select value from jsonb_array_elements(p -> 'cardio') loop
    if public.train_uuid(cd, 'id') = any (cardio_ids) then
      raise exception 'Cardio record % is sent twice', public.train_uuid(cd, 'id') using errcode = '22023';
    end if;
    insert into public.train_cardio (id, user_id, workout_id, exercise_id, type, started_at, local_date, duration_s, distance_m,
                                     avg_hr, max_hr, rpe, source, external_key, import_id, revision, last_change_id)
    values (public.train_uuid(cd, 'id'), uid, wid, public.train_uuid(cd, 'exercise_id'), public.train_txt(cd, 'type'),
            public.train_ts(cd, 'started_at'), public.train_local_date(public.train_ts(cd, 'started_at')),
            public.train_num(cd, 'duration_s')::integer, public.train_num(cd, 'distance_m'),
            public.train_num(cd, 'avg_hr')::integer, public.train_num(cd, 'max_hr')::integer, public.train_num(cd, 'rpe'),
            coalesce(public.train_txt(cd, 'source'), 'train'), public.train_txt(cd, 'external_key'), public.train_uuid(cd, 'import_id'),
            1, change)
    on conflict (id) do update set
      exercise_id = excluded.exercise_id, type = excluded.type, started_at = excluded.started_at, local_date = excluded.local_date,
      duration_s = excluded.duration_s, distance_m = excluded.distance_m, avg_hr = excluded.avg_hr, max_hr = excluded.max_hr,
      rpe = excluded.rpe, deleted_at = null, deleted_by = null,
      revision = public.train_cardio.revision + 1, last_change_id = change
    where public.train_cardio.user_id = uid and public.train_cardio.workout_id = wid;
    get diagnostics cnt = row_count;
    if cnt = 0 then
      raise exception 'Cardio record % belongs to somebody else', public.train_uuid(cd, 'id') using errcode = '42501';
    end if;
    cardio_ids := cardio_ids || public.train_uuid(cd, 'id');
  end loop;
  update public.train_cardio set deleted_at = now(), deleted_by = 'owner', revision = revision + 1, last_change_id = change
  where user_id = uid and workout_id = wid and deleted_at is null and id <> all (cardio_ids);

  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', change);
end $$;

-- Delete (p_deleted = true) or restore a whole workout. Only the mark changes; everything inside stays as it was.
create function public.train_set_workout_deleted(p_id uuid, p_base_revision integer, p_change_id uuid, p_deleted boolean)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.train_workouts%rowtype;
  new_rev integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  perform set_config('train.save', 'on', true);
  select * into cur from public.train_workouts where id = p_id and user_id = uid for update;
  if not found then
    return jsonb_build_object('result', 'not_found', 'revision', null, 'last_change_id', null);
  end if;
  if cur.last_change_id = p_change_id then
    return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
  end if;
  if p_base_revision is distinct from cur.revision then
    return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
  end if;
  if p_deleted then
    update public.train_workouts set deleted_at = coalesce(deleted_at, now()), deleted_by = coalesce(deleted_by, 'owner'),
      revision = revision + 1, last_change_id = p_change_id
    where id = p_id and user_id = uid returning revision into new_rev;
  else
    if cur.deleted_by = 'import' then
      return jsonb_build_object('result', 'not_restorable', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    update public.train_workouts set deleted_at = null, deleted_by = null, revision = revision + 1, last_change_id = p_change_id
    where id = p_id and user_id = uid returning revision into new_rev;
  end if;
  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', p_change_id);
end $$;

-- Cardio on its own (not part of a workout). { change_id, base_revision, cardio: {...} }
create function public.train_save_cardio(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c jsonb := p -> 'cardio';
  cid uuid;
  change uuid;
  base integer;
  cur public.train_cardio%rowtype;
  started timestamptz;
  new_rev integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if c is null or jsonb_typeof(c) <> 'object' then
    raise exception 'The cardio record is missing' using errcode = '22023';
  end if;
  cid := public.train_uuid(c, 'id');
  change := public.train_uuid(p, 'change_id');
  base := public.train_num(p, 'base_revision')::integer;
  started := public.train_ts(c, 'started_at');
  if cid is null or change is null or started is null then
    raise exception 'The cardio id, change_id and started_at are required' using errcode = '22023';
  end if;
  if public.train_uuid(c, 'workout_id') is not null then
    raise exception 'Cardio inside a workout is saved with the workout' using errcode = '22023';
  end if;
  perform set_config('train.save', 'on', true);

  select * into cur from public.train_cardio where id = cid and user_id = uid for update;
  if found then
    if cur.workout_id is not null then
      raise exception 'This cardio record belongs to a workout' using errcode = '22023';
    end if;
    if cur.last_change_id = change then
      return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    if cur.deleted_at is not null then
      return jsonb_build_object('result', 'deleted', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    if base is distinct from cur.revision then
      return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
    end if;
    update public.train_cardio set
      exercise_id = public.train_uuid(c, 'exercise_id'), type = public.train_txt(c, 'type'), started_at = started,
      local_date = public.train_local_date(started), duration_s = public.train_num(c, 'duration_s')::integer,
      distance_m = public.train_num(c, 'distance_m'), avg_hr = public.train_num(c, 'avg_hr')::integer,
      max_hr = public.train_num(c, 'max_hr')::integer, rpe = public.train_num(c, 'rpe'),
      revision = cur.revision + 1, last_change_id = change
    where id = cid and user_id = uid
    returning revision into new_rev;
  else
    if base is not null then
      return jsonb_build_object('result', 'conflict', 'revision', null, 'last_change_id', null);
    end if;
    begin
      insert into public.train_cardio (id, user_id, workout_id, exercise_id, type, started_at, local_date, duration_s, distance_m,
                                       avg_hr, max_hr, rpe, source, external_key, import_id, revision, last_change_id)
      values (cid, uid, null, public.train_uuid(c, 'exercise_id'), public.train_txt(c, 'type'), started,
              public.train_local_date(started), public.train_num(c, 'duration_s')::integer, public.train_num(c, 'distance_m'),
              public.train_num(c, 'avg_hr')::integer, public.train_num(c, 'max_hr')::integer, public.train_num(c, 'rpe'),
              coalesce(public.train_txt(c, 'source'), 'train'), public.train_txt(c, 'external_key'), public.train_uuid(c, 'import_id'),
              1, change)
      returning revision into new_rev;
    exception when unique_violation then
      select * into cur from public.train_cardio where id = cid and user_id = uid;
      if found and cur.last_change_id = change then
        return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
      end if;
      raise exception 'This cardio id or external key is already taken' using errcode = '23505';
    end;
  end if;
  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', change);
end $$;

create function public.train_set_cardio_deleted(p_id uuid, p_base_revision integer, p_change_id uuid, p_deleted boolean)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.train_cardio%rowtype;
  new_rev integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  perform set_config('train.save', 'on', true);
  select * into cur from public.train_cardio where id = p_id and user_id = uid for update;
  if not found then
    return jsonb_build_object('result', 'not_found', 'revision', null, 'last_change_id', null);
  end if;
  if cur.last_change_id = p_change_id then
    return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
  end if;
  if p_base_revision is distinct from cur.revision then
    return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'updated_at', cur.updated_at);
  end if;
  if p_deleted then
    update public.train_cardio set deleted_at = coalesce(deleted_at, now()), deleted_by = coalesce(deleted_by, 'owner'),
      revision = revision + 1, last_change_id = p_change_id
    where id = p_id and user_id = uid returning revision into new_rev;
  else
    if cur.deleted_by = 'import' then
      return jsonb_build_object('result', 'not_restorable', 'revision', cur.revision, 'last_change_id', cur.last_change_id);
    end if;
    update public.train_cardio set deleted_at = null, deleted_by = null, revision = revision + 1, last_change_id = p_change_id
    where id = p_id and user_id = uid returning revision into new_rev;
  end if;
  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', p_change_id);
end $$;

revoke execute on function public.train_save_workout(jsonb), public.train_set_workout_deleted(uuid, integer, uuid, boolean),
  public.train_save_cardio(jsonb), public.train_set_cardio_deleted(uuid, integer, uuid, boolean) from public, anon, authenticated;
grant execute on function public.train_save_workout(jsonb), public.train_set_workout_deleted(uuid, integer, uuid, boolean),
  public.train_save_cardio(jsonb), public.train_set_cardio_deleted(uuid, integer, uuid, boolean) to authenticated, service_role;

-- Helpers are for signed-in users only (the functions above call them with the caller's rights); trigger functions for nobody.
revoke execute on function public.train_txt(jsonb, text), public.train_num(jsonb, text), public.train_ts(jsonb, text),
  public.train_uuid(jsonb, text), public.train_local_date(timestamptz) from public, anon;
grant execute on function public.train_txt(jsonb, text), public.train_num(jsonb, text), public.train_ts(jsonb, text),
  public.train_uuid(jsonb, text), public.train_local_date(timestamptz) to authenticated, service_role;
revoke execute on function public.train_set_updated_at(), public.train_check_exercise_access(), public.train_check_alias_access(),
  public.train_check_muscle_owner(), public.train_require_save_function() from public, anon, authenticated;

-- ---------------------------------------------------------------- what is shown
-- Deleting a workout marks only the workout, so that restoring brings everything back as it was. The rows inside stay
-- unmarked, therefore EVERYTHING that lists, counts or draws workouts, sets or cardio reads these views (never the tables):
-- a row that was removed, and everything inside a deleted workout (cardio included), is not shown and not counted.
-- security_invoker: row level security of the tables still applies.

create view public.train_workouts_live with (security_invoker = true) as
  select w.* from public.train_workouts w where w.deleted_at is null;

create view public.train_workout_exercises_live with (security_invoker = true) as
  select we.* from public.train_workout_exercises we
  where we.deleted_at is null
    and exists (select 1 from public.train_workouts w where w.id = we.workout_id and w.user_id = we.user_id and w.deleted_at is null);

create view public.train_sets_live with (security_invoker = true) as
  select s.* from public.train_sets s
  join public.train_workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
  join public.train_workouts w on w.id = we.workout_id and w.user_id = we.user_id
  where s.deleted_at is null and we.deleted_at is null and w.deleted_at is null;

-- Cardio on its own (no workout) or inside a workout that is not deleted.
create view public.train_cardio_live with (security_invoker = true) as
  select c.* from public.train_cardio c
  where c.deleted_at is null
    and (c.workout_id is null
         or exists (select 1 from public.train_workouts w where w.id = c.workout_id and w.user_id = c.user_id and w.deleted_at is null));

revoke all on public.train_workouts_live, public.train_workout_exercises_live, public.train_sets_live, public.train_cardio_live from anon, authenticated;
grant select on public.train_workouts_live, public.train_workout_exercises_live, public.train_sets_live, public.train_cardio_live to authenticated, service_role;

-- ---------------------------------------------------------------- starting exercises (shared)

-- seed:begin (generated by scripts/make-exercise-seed.mjs from data/train/pratimai.csv; do not edit by hand)
insert into public.train_exercises (id, user_id, name_lt, kind, load_kind, equipment, step_kg) values
  ('7336766f-913e-58c6-9fcc-f4937f60a3ac', null, 'Štangos spaudimas gulint', 'strength', 'external', 'barbell', 2.5),
  ('93eb6e7c-6628-57cc-bfd2-ccf5afc4e732', null, 'Hantelių spaudimas gulint', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('4813fe69-4191-518d-a1cf-fd2a03b0e3f7', null, 'Štangos trauka pasilenkus', 'strength', 'external', 'barbell', 2.5),
  ('e7cf33f6-e902-531a-bc39-dd6a4e375d99', null, 'Bicepso lenkimas su štanga', 'strength', 'external', 'barbell', 2.5),
  ('29beba89-b9cc-59a0-97ca-3626e3a94c4b', null, 'Bicepso lenkimas su lynu', 'strength', 'external', 'cable', 2.5),
  ('99161588-a848-5400-a962-35c63ed3ad9c', null, 'Bicepso lenkimas su hanteliais', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('7b5e6d94-73d2-5962-b2cd-fc662501414e', null, 'Rankų suvedimas su lynais', 'strength', 'external', 'cable', 2.5),
  ('c411cb05-ffb0-58ac-862a-f2108f3f51c7', null, 'Liemens sukimas su lynu iš apačios', 'strength', 'external', 'cable', 2.5),
  ('40c7dade-51e2-5512-bafe-3eb4683c2fac', null, 'Atsispaudimai lygiagretėse su pagalba (krūtinei)', 'strength', 'assisted', 'machine', 7),
  ('ac0bbb8c-d4d2-570e-abc5-f3c5795523e1', null, 'Rankų suvedimas su guma', 'strength', 'external', 'band', 5),
  ('54100852-08f2-50ef-bf2b-cac6a2ef025b', null, 'Rankų suvedimas treniruokliu', 'strength', 'external', 'machine', 5),
  ('30ac3aab-8c9a-5442-be83-558db06c02cc', null, 'Krūtinės spaudimas su guma', 'strength', 'external', 'band', 5),
  ('222706b4-aac0-50a4-b57a-278be5944503', null, 'Krūtinės spaudimas treniruokliu', 'strength', 'external', 'machine', 5),
  ('9c99fdbb-e2c7-5a1b-8309-75aab3d3a047', null, 'Hantelių trauka atsirėmus į suolą', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('f1fdeb20-c271-5717-b46b-ec089f513f70', null, 'Pilvo lenkimas treniruokliu', 'strength', 'external', 'machine', 5),
  ('52c4c426-119f-50a2-a3af-9d7f07009f3e', null, 'Dviratis', 'cardio', 'none', 'none', null),
  ('9d8d92ce-0fb4-5235-80f7-b35a5847416d', null, 'Kabėjimas ant skersinio', 'time', 'bodyweight', 'bodyweight', null),
  ('9905bb19-022e-5bbb-a29e-526087cb068f', null, 'Mirties trauka su aukštu traukimu', 'strength', 'external', 'barbell', 2.5),
  ('3cb111d6-a973-524b-960b-a34886fa3e59', null, 'Pilvo lenkimas ant nuožulnaus suolo', 'strength', 'bodyweight', 'bodyweight', 2.5),
  ('41b93c15-1f0c-58c4-96ce-9f7150a24eca', null, 'Hantelio trauka viena ranka', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('ee658d1d-b44f-5845-8722-2ab74d2eca0f', null, 'Bicepso lenkimas su EZ štanga', 'strength', 'external', 'barbell', 2.5),
  ('1ae54a76-e790-5cbb-9af3-5361afb6d516', null, 'Plaktuko lenkimas su hanteliais', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('31bac0f0-ed8b-5ae0-b915-3c20b25c7c38', null, 'Kojų kėlimas kabant', 'strength', 'bodyweight', 'bodyweight', null),
  ('5afa0105-2f78-555b-ab76-720df171fb00', null, 'Hantelių spaudimas ant nuožulnaus suolo', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('73cb0b78-a5bf-5166-840a-87fa4a96a258', null, 'JM spaudimas su štanga', 'strength', 'external', 'barbell', 2.5),
  ('6eeb7209-f2c1-55f8-94c1-c60812a91b82', null, 'Kelių kėlimas lygiagretėse', 'strength', 'bodyweight', 'bodyweight', null),
  ('12e352b0-e2e5-52bc-aa5f-960c7d6f87d8', null, 'Viršutinio bloko trauka žemyn', 'strength', 'external', 'cable', 5),
  ('5487f3dc-eeb1-5ba2-86e6-342890c439c8', null, 'Hantelių kėlimas į šonus', 'strength', 'per_hand', 'dumbbell', 1),
  ('54a21ec0-f417-54e9-ab1e-ae4f9186ff3e', null, 'Kojų tiesimas treniruokliu', 'strength', 'external', 'machine', 5),
  ('0ad4341b-683a-5178-80a4-7aa16006f3a4', null, 'Kojų spaudimas treniruokliu', 'strength', 'external', 'machine', 10),
  ('593dc8f3-6a70-56f5-8d92-2c23194db6c4', null, 'Horizontalus kojų spaudimas', 'strength', 'external', 'machine', 10),
  ('221ed197-ad0d-5d15-9e59-d585e508f522', null, 'Kojų kėlimas lygiagretėse', 'strength', 'bodyweight', 'bodyweight', null),
  ('b7a34126-dafb-5d22-95c8-565c4e4f9a93', null, 'Rankų suvedimas su lynais iš apačios', 'strength', 'external', 'cable', 2.5),
  ('5db8b78d-e428-568b-b8e6-1337c2818fb8', null, 'Įtūpstai su hanteliais', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('dca72fa7-4c25-5601-97a4-90c75b903e78', null, 'Štangos spaudimas virš galvos', 'strength', 'external', 'barbell', 2.5),
  ('64363fdd-7b07-564d-b511-7176b269c634', null, 'Tricepso tiesimas virš galvos su lynu', 'strength', 'external', 'cable', 2.5),
  ('d11a0025-7155-5bbe-ae6d-62d992443a99', null, 'Lenta', 'time', 'bodyweight', 'bodyweight', null),
  ('180ad861-eed1-55c7-9df0-93e09448320b', null, 'Bicepso lenkimas ant Skoto suolo', 'strength', 'external', 'barbell', 2.5),
  ('79be3292-676f-5e11-afde-18125f005fd4', null, 'Prisitraukimai su pagalba', 'strength', 'assisted', 'machine', 7),
  ('7de461b4-97d1-54e6-9c4e-db799492d374', null, 'Atsispaudimai', 'strength', 'bodyweight', 'bodyweight', null),
  ('b8e57e18-013b-582c-8e46-f021e50fa386', null, 'Galinių deltinių skėtimas treniruokliu', 'strength', 'external', 'machine', 5),
  ('62e455c8-0868-58fe-9dc7-1bf264c34d19', null, 'Rumuniška trauka su hanteliais', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('d766098b-7ab1-50eb-8bc5-5344e3aea702', null, 'Trauka žemyn tiesiomis rankomis su virve', 'strength', 'external', 'cable', 2.5),
  ('4f565d22-81b7-54d8-af14-c6393bafd0f6', null, 'Bėgimas', 'cardio', 'none', 'none', null),
  ('b73eda6e-075b-5cdf-b1f2-537c4029f964', null, 'Horizontali bloko trauka plačia rankena', 'strength', 'external', 'cable', 5),
  ('ebf6cce9-838c-5a07-8c2d-dc52bb7e5bbb', null, 'Horizontali bloko trauka V rankena', 'strength', 'external', 'cable', 5),
  ('d8685535-4b19-5850-8f2e-6f82c0d53bff', null, 'Blauzdų kėlimas sėdint', 'strength', 'external', 'machine', 5),
  ('7091c56f-4765-52c6-99b0-6d960ba91b08', null, 'Bicepso lenkimas ant nuožulnaus suolo', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('df5c1fc4-a13d-536f-b9fe-28d9c6083eb1', null, 'Kojų lenkimas sėdint', 'strength', 'external', 'machine', 5),
  ('12661547-75e7-5110-a5d5-242af3eedd34', null, 'Hantelių spaudimas virš galvos', 'strength', 'per_hand', 'dumbbell', 2.5),
  ('bacea595-36fb-52d0-aea0-44d268f7cafd', null, 'Pečių spaudimas diskiniu treniruokliu', 'strength', 'external', 'machine', 5),
  ('bf0d5f3f-f582-5f2d-b444-cf31c0bdce3b', null, 'Pečių gūžčiojimas Smito treniruokliu', 'strength', 'external', 'machine', 5),
  ('a690bdf4-87a7-5c56-8789-1f5b92b697a7', null, 'Tricepso tiesimas viena ranka su hanteliu', 'strength', 'per_hand', 'dumbbell', 2),
  ('b60ed138-a5cd-5793-a8de-a21df4d3f83f', null, 'Prancūziškas spaudimas su štanga', 'strength', 'external', 'barbell', 2.5),
  ('f7045801-772f-51d4-9c92-3da4c42e6633', null, 'Greitėjimai', 'cardio', 'none', 'none', null),
  ('838d7545-13ec-5e39-9f10-8e4521e2cc84', null, 'Pritūpimai su štanga', 'strength', 'external', 'barbell', 2.5),
  ('4d17f530-89ea-5bb1-a924-e3fc261cb6f3', null, 'Atsispaudimai lygiagretėse (tricepsui)', 'strength', 'bodyweight', 'bodyweight', null),
  ('de5f1887-19dc-5445-a134-5de0565a8de1', null, 'Tricepso tiesimas žemyn', 'strength', 'external', 'cable', 2.5),
  ('59488480-d900-561b-8121-ec32cb33d235', null, 'Tricepso tiesimas žemyn su virve', 'strength', 'external', 'cable', 2.5),
  ('6b8caf4e-13df-583f-a28f-c602abdb09a4', null, 'Štangos trauka prie smakro', 'strength', 'external', 'barbell', 2.5),
  ('bfe9df55-2502-5980-bfcd-9ecb134be828', null, 'Ėjimas', 'cardio', 'none', 'none', null),
  ('f91e972b-897d-5443-a74b-0ddd103061a6', null, 'Tricepso spaudimas plačiomis alkūnėmis', 'strength', 'per_hand', 'dumbbell', 2.5);

insert into public.train_exercise_muscles (id, user_id, exercise_id, muscle, share) values
  ('ab659bf3-f83b-5048-9828-83fa9d3a4c3b', null, '7336766f-913e-58c6-9fcc-f4937f60a3ac', 'chest', 1),
  ('15699ec8-dde8-58f9-a62f-4b688a6e99c8', null, '7336766f-913e-58c6-9fcc-f4937f60a3ac', 'triceps', 0.5),
  ('a7e47e65-6787-5f98-a07e-07b00de459bf', null, '7336766f-913e-58c6-9fcc-f4937f60a3ac', 'front_delt', 0.5),
  ('1bef37b9-b594-5cb3-abdd-40515e2ceaa0', null, '93eb6e7c-6628-57cc-bfd2-ccf5afc4e732', 'chest', 1),
  ('941727e5-7a6a-5422-adba-d9b4203a4ae5', null, '93eb6e7c-6628-57cc-bfd2-ccf5afc4e732', 'triceps', 0.5),
  ('36cb6a61-71ee-5716-9e16-e75f53b2fb80', null, '93eb6e7c-6628-57cc-bfd2-ccf5afc4e732', 'front_delt', 0.5),
  ('b4f265b1-a585-5ea1-ad86-b7835547e1ed', null, '4813fe69-4191-518d-a1cf-fd2a03b0e3f7', 'back', 1),
  ('46b90252-5468-51ec-a4b7-833f6aa46572', null, '4813fe69-4191-518d-a1cf-fd2a03b0e3f7', 'biceps', 0.5),
  ('8c7f0f16-e5ff-58c8-a89f-a0861be98ec1', null, '4813fe69-4191-518d-a1cf-fd2a03b0e3f7', 'rear_delt', 0.5),
  ('782e3e45-1a03-5052-bf52-00ce897a20e6', null, 'e7cf33f6-e902-531a-bc39-dd6a4e375d99', 'biceps', 1),
  ('ff1eab2b-e75a-52db-8785-6a06fa6b7dcf', null, 'e7cf33f6-e902-531a-bc39-dd6a4e375d99', 'forearms', 0.5),
  ('3da413df-9372-5327-ae4b-da771342e68b', null, '29beba89-b9cc-59a0-97ca-3626e3a94c4b', 'biceps', 1),
  ('09a50137-9d89-5c56-b5db-2cec99a9e296', null, '29beba89-b9cc-59a0-97ca-3626e3a94c4b', 'forearms', 0.5),
  ('5fab5fd1-347d-50a5-a416-08fed9d40abc', null, '99161588-a848-5400-a962-35c63ed3ad9c', 'biceps', 1),
  ('481d19d7-1594-5d87-ae82-2e77bcaa6ea1', null, '99161588-a848-5400-a962-35c63ed3ad9c', 'forearms', 0.5),
  ('e056178b-cc9a-57f3-9ae9-ebba8b89bc54', null, '7b5e6d94-73d2-5962-b2cd-fc662501414e', 'chest', 1),
  ('d24c20ad-8234-5d12-9f96-9029b2854bde', null, '7b5e6d94-73d2-5962-b2cd-fc662501414e', 'front_delt', 0.5),
  ('12e05bf5-15fb-5f9c-8f55-e8f3db8301a2', null, 'c411cb05-ffb0-58ac-862a-f2108f3f51c7', 'obliques', 1),
  ('a4023ec9-3f3a-5b80-a9e6-45b7113d0ad7', null, 'c411cb05-ffb0-58ac-862a-f2108f3f51c7', 'abs', 0.5),
  ('746417a6-2aa7-59f7-b850-4996247881ab', null, '40c7dade-51e2-5512-bafe-3eb4683c2fac', 'chest', 1),
  ('c73d7fff-2ff0-5def-8ddd-6a4de3ab008e', null, '40c7dade-51e2-5512-bafe-3eb4683c2fac', 'triceps', 0.5),
  ('8768f5ad-f904-5724-a76b-0e1f8ae5d10f', null, '40c7dade-51e2-5512-bafe-3eb4683c2fac', 'front_delt', 0.5),
  ('6975566b-5baa-55fc-93cf-454fbeab6a97', null, 'ac0bbb8c-d4d2-570e-abc5-f3c5795523e1', 'chest', 1),
  ('d208b3c2-8aff-5bae-86ef-6126f9ce9804', null, 'ac0bbb8c-d4d2-570e-abc5-f3c5795523e1', 'front_delt', 0.5),
  ('8318199c-1ed4-5263-9fa4-4870454070f2', null, '54100852-08f2-50ef-bf2b-cac6a2ef025b', 'chest', 1),
  ('8d0e67fc-b2fc-5bd3-acbf-edfc4d2e164e', null, '54100852-08f2-50ef-bf2b-cac6a2ef025b', 'front_delt', 0.5),
  ('db11bd86-7d28-5d19-a50b-1c5ab27eec72', null, '30ac3aab-8c9a-5442-be83-558db06c02cc', 'chest', 1),
  ('f4506702-be66-52f5-a06d-2293848316a1', null, '30ac3aab-8c9a-5442-be83-558db06c02cc', 'triceps', 0.5),
  ('a1b23702-b7d6-5aef-be6f-3cf97eb9037a', null, '30ac3aab-8c9a-5442-be83-558db06c02cc', 'front_delt', 0.5),
  ('3665fc05-9b8b-5985-a423-0d46fb211f0c', null, '222706b4-aac0-50a4-b57a-278be5944503', 'chest', 1),
  ('f35fab88-bf90-586f-ab3e-b2ebfd23ec93', null, '222706b4-aac0-50a4-b57a-278be5944503', 'triceps', 0.5),
  ('79291fdd-da10-589a-b37c-9a6901c87dde', null, '222706b4-aac0-50a4-b57a-278be5944503', 'front_delt', 0.5),
  ('04db6bef-3d8a-5b51-b961-31a3bf0e4c26', null, '9c99fdbb-e2c7-5a1b-8309-75aab3d3a047', 'back', 1),
  ('6da8c243-9f83-5296-8297-58db3895e770', null, '9c99fdbb-e2c7-5a1b-8309-75aab3d3a047', 'biceps', 0.5),
  ('755481e4-c00c-5e21-8285-bf68c1f300e7', null, '9c99fdbb-e2c7-5a1b-8309-75aab3d3a047', 'rear_delt', 0.5),
  ('1899ecac-ba83-5259-9941-381bde5cdc74', null, 'f1fdeb20-c271-5717-b46b-ec089f513f70', 'abs', 1),
  ('34041e2b-e3ed-5adb-9265-ed1944b79c83', null, '9d8d92ce-0fb4-5235-80f7-b35a5847416d', 'forearms', 1),
  ('b319d553-6aa4-51df-b78a-9446168cf327', null, '9d8d92ce-0fb4-5235-80f7-b35a5847416d', 'back', 0.5),
  ('7ed8852a-5b4d-5f2a-a3c8-c4d46ccf7094', null, '9905bb19-022e-5bbb-a29e-526087cb068f', 'traps', 1),
  ('8dbec826-0583-550f-9f2d-032b5be5cc74', null, '9905bb19-022e-5bbb-a29e-526087cb068f', 'glutes', 0.5),
  ('f1c86920-4d14-5399-964f-fbc562b2a1a0', null, '9905bb19-022e-5bbb-a29e-526087cb068f', 'hamstrings', 0.5),
  ('504ad734-37e5-5812-8c75-5ed7c16a9cf1', null, '9905bb19-022e-5bbb-a29e-526087cb068f', 'side_delt', 0.5),
  ('46f85e1c-c458-5e34-91ee-04cd94645c6e', null, '3cb111d6-a973-524b-960b-a34886fa3e59', 'abs', 1),
  ('67786dce-2aad-57ed-98d2-be77e3712810', null, '41b93c15-1f0c-58c4-96ce-9f7150a24eca', 'back', 1),
  ('281743b0-037e-5927-beeb-0203b80dd27d', null, '41b93c15-1f0c-58c4-96ce-9f7150a24eca', 'biceps', 0.5),
  ('f4039d9d-e4d6-5eee-9ab2-aa5173196ab7', null, '41b93c15-1f0c-58c4-96ce-9f7150a24eca', 'rear_delt', 0.5),
  ('73148438-e629-5db9-ba03-7d1ff23a4c69', null, 'ee658d1d-b44f-5845-8722-2ab74d2eca0f', 'biceps', 1),
  ('c115c755-163a-52c8-8968-ff328715ec59', null, 'ee658d1d-b44f-5845-8722-2ab74d2eca0f', 'forearms', 0.5),
  ('b93fa042-f055-5e8f-9b99-7eca32919b73', null, '1ae54a76-e790-5cbb-9af3-5361afb6d516', 'biceps', 1),
  ('898230da-edf6-5046-8417-a21e55706356', null, '1ae54a76-e790-5cbb-9af3-5361afb6d516', 'forearms', 0.5),
  ('f9242fbd-de07-547d-9a1b-aa713e17d923', null, '31bac0f0-ed8b-5ae0-b915-3c20b25c7c38', 'abs', 1),
  ('7abf16b0-46ed-5501-8a13-4d8460654e6f', null, '31bac0f0-ed8b-5ae0-b915-3c20b25c7c38', 'hip_flexors', 0.5),
  ('70c25f21-24b3-5c3f-9ad6-2aa82a5c01ff', null, '5afa0105-2f78-555b-ab76-720df171fb00', 'chest', 1),
  ('fe841316-bd55-530e-bc3e-5839916a41d6', null, '5afa0105-2f78-555b-ab76-720df171fb00', 'triceps', 0.5),
  ('a13c633c-840e-522a-a0ad-7b9136181d7a', null, '5afa0105-2f78-555b-ab76-720df171fb00', 'front_delt', 0.5),
  ('db42123c-d58a-5ccd-bb39-927e9808b9b7', null, '73cb0b78-a5bf-5166-840a-87fa4a96a258', 'triceps', 1),
  ('e1d9bf06-9a09-5405-8ff1-16365cec5256', null, '73cb0b78-a5bf-5166-840a-87fa4a96a258', 'chest', 0.5),
  ('11a39b57-4aa9-5751-9c15-bd567458c6de', null, '6eeb7209-f2c1-55f8-94c1-c60812a91b82', 'abs', 1),
  ('645cae48-7f70-529c-b767-0c9e282443f7', null, '6eeb7209-f2c1-55f8-94c1-c60812a91b82', 'hip_flexors', 0.5),
  ('238a6d60-93e0-53f3-82cf-21178aca0439', null, '12e352b0-e2e5-52bc-aa5f-960c7d6f87d8', 'back', 1),
  ('018592cc-db6d-57dd-baac-57975373b772', null, '12e352b0-e2e5-52bc-aa5f-960c7d6f87d8', 'biceps', 0.5),
  ('53d2b7de-7563-5b22-b669-7815a2e856fe', null, '5487f3dc-eeb1-5ba2-86e6-342890c439c8', 'side_delt', 1),
  ('8132b81a-2af2-5575-be8f-c363edec3efc', null, '54a21ec0-f417-54e9-ab1e-ae4f9186ff3e', 'quads', 1),
  ('83824475-3e53-557c-812e-5f7baa657e4d', null, '0ad4341b-683a-5178-80a4-7aa16006f3a4', 'quads', 1),
  ('d68b0632-e553-54b8-80e3-490712730f64', null, '0ad4341b-683a-5178-80a4-7aa16006f3a4', 'glutes', 0.5),
  ('7f37aee4-38dc-5f53-9786-4f2aa0479757', null, '593dc8f3-6a70-56f5-8d92-2c23194db6c4', 'quads', 1),
  ('7d15791a-8340-525f-8706-50c36c520a0b', null, '593dc8f3-6a70-56f5-8d92-2c23194db6c4', 'glutes', 0.5),
  ('371c2c30-77a3-5d75-8be2-906081a61929', null, '221ed197-ad0d-5d15-9e59-d585e508f522', 'abs', 1),
  ('673da310-3627-5486-af8b-f398b08048fc', null, '221ed197-ad0d-5d15-9e59-d585e508f522', 'hip_flexors', 0.5),
  ('7a1045af-1e00-588b-b7dd-f01c4d9eee28', null, 'b7a34126-dafb-5d22-95c8-565c4e4f9a93', 'chest', 1),
  ('51053edc-bc75-55b9-ba7f-cd45ca67a897', null, 'b7a34126-dafb-5d22-95c8-565c4e4f9a93', 'front_delt', 0.5),
  ('f90ed5e9-3316-5a79-b754-ad2ddbd0a0d3', null, '5db8b78d-e428-568b-b8e6-1337c2818fb8', 'quads', 1),
  ('8a17617d-1e0b-5eae-bcb8-a9aa123198d2', null, '5db8b78d-e428-568b-b8e6-1337c2818fb8', 'glutes', 0.5),
  ('94575652-fabe-5060-b312-f7ea1e10c3ab', null, '5db8b78d-e428-568b-b8e6-1337c2818fb8', 'hamstrings', 0.5),
  ('9ac2b8b1-c2e1-5e36-88c9-7f410b2f1377', null, 'dca72fa7-4c25-5601-97a4-90c75b903e78', 'front_delt', 1),
  ('6533be9f-0ebf-56d8-9bde-584e1a8d1623', null, 'dca72fa7-4c25-5601-97a4-90c75b903e78', 'triceps', 0.5),
  ('338cb4da-06f3-50ba-9d04-eb49de4b49a9', null, 'dca72fa7-4c25-5601-97a4-90c75b903e78', 'side_delt', 0.5),
  ('51ed41dc-43cf-5217-8d67-82b61d5a4e93', null, '64363fdd-7b07-564d-b511-7176b269c634', 'triceps', 1),
  ('6a181160-486a-5ca7-b8a3-3ee45481e146', null, 'd11a0025-7155-5bbe-ae6d-62d992443a99', 'abs', 1),
  ('f87900dd-b8ed-57b8-88be-8c6f9f6d5cbf', null, 'd11a0025-7155-5bbe-ae6d-62d992443a99', 'obliques', 0.5),
  ('ec30919a-20ab-5b61-a521-a32118a50ea1', null, '180ad861-eed1-55c7-9df0-93e09448320b', 'biceps', 1),
  ('5002b754-0982-5f22-8843-74c70dfa9fe4', null, '180ad861-eed1-55c7-9df0-93e09448320b', 'forearms', 0.5),
  ('fd15c18a-e923-5198-8f53-49f1fcdf6f67', null, '79be3292-676f-5e11-afde-18125f005fd4', 'back', 1),
  ('1c94a9d0-2eae-5d65-9854-60f20d1d3d75', null, '79be3292-676f-5e11-afde-18125f005fd4', 'biceps', 0.5),
  ('9ab11ffa-bb5d-5412-8fd8-d4694829f082', null, '7de461b4-97d1-54e6-9c4e-db799492d374', 'chest', 1),
  ('1dd0ca78-78fa-5692-bfaa-14daf77de9a6', null, '7de461b4-97d1-54e6-9c4e-db799492d374', 'triceps', 0.5),
  ('71c8927a-7f9f-53a7-98ad-30159843df8e', null, '7de461b4-97d1-54e6-9c4e-db799492d374', 'front_delt', 0.5),
  ('5f7eb9bf-8cba-5d95-81b9-34788e8733a8', null, 'b8e57e18-013b-582c-8e46-f021e50fa386', 'rear_delt', 1),
  ('4af2a497-ccbe-5ece-8ac5-22a90edf3e8d', null, 'b8e57e18-013b-582c-8e46-f021e50fa386', 'back', 0.5),
  ('7f1ffae6-250b-5996-8b39-f0030fa0d119', null, '62e455c8-0868-58fe-9dc7-1bf264c34d19', 'hamstrings', 1),
  ('74946060-c606-5c9d-b4ec-94077102bd8b', null, '62e455c8-0868-58fe-9dc7-1bf264c34d19', 'glutes', 0.5),
  ('62231908-3ff3-5c29-b653-361cdbbbc40c', null, '62e455c8-0868-58fe-9dc7-1bf264c34d19', 'lower_back', 0.5),
  ('97f12b40-728b-596b-95ca-e3a40b7a1b7e', null, 'd766098b-7ab1-50eb-8bc5-5344e3aea702', 'back', 1),
  ('cb316dd1-488c-57d0-8fef-55e9d6b042f6', null, 'b73eda6e-075b-5cdf-b1f2-537c4029f964', 'back', 1),
  ('1d210603-0628-5ac6-9bf2-8bb674a0fc82', null, 'b73eda6e-075b-5cdf-b1f2-537c4029f964', 'biceps', 0.5),
  ('3659412d-d558-507d-a401-984062bb61ad', null, 'b73eda6e-075b-5cdf-b1f2-537c4029f964', 'rear_delt', 0.5),
  ('e7cbd122-37cc-55f4-bb10-da03a1a3b5b1', null, 'ebf6cce9-838c-5a07-8c2d-dc52bb7e5bbb', 'back', 1),
  ('09c17235-92ea-5f07-9d6f-a37f2e6564f6', null, 'ebf6cce9-838c-5a07-8c2d-dc52bb7e5bbb', 'biceps', 0.5),
  ('89a6d129-fa0a-5bfa-b7c8-c4654a8a356e', null, 'ebf6cce9-838c-5a07-8c2d-dc52bb7e5bbb', 'rear_delt', 0.5),
  ('d1ab2195-9a29-583b-bfbe-47708dccaad2', null, 'd8685535-4b19-5850-8f2e-6f82c0d53bff', 'calves', 1),
  ('37e8a5bf-f68a-525a-9a2a-5c4f9f265ef8', null, '7091c56f-4765-52c6-99b0-6d960ba91b08', 'biceps', 1),
  ('d686add6-61ac-592a-aba6-064b8cb1f363', null, '7091c56f-4765-52c6-99b0-6d960ba91b08', 'forearms', 0.5),
  ('130ae308-2150-56b4-851e-fd85983d80ce', null, 'df5c1fc4-a13d-536f-b9fe-28d9c6083eb1', 'hamstrings', 1),
  ('48d122ba-7da0-56b2-a518-a3839ad4625b', null, '12661547-75e7-5110-a5d5-242af3eedd34', 'front_delt', 1),
  ('c21351d7-3579-590d-b399-0560d70cfe71', null, '12661547-75e7-5110-a5d5-242af3eedd34', 'triceps', 0.5),
  ('2266c11b-90d7-573d-983d-d14a7519c11c', null, '12661547-75e7-5110-a5d5-242af3eedd34', 'side_delt', 0.5),
  ('c3ef210a-3dda-56af-83ee-5961b23612be', null, 'bacea595-36fb-52d0-aea0-44d268f7cafd', 'front_delt', 1),
  ('5f97665d-0abf-58e7-aca5-1e5816fba9fd', null, 'bacea595-36fb-52d0-aea0-44d268f7cafd', 'triceps', 0.5),
  ('8ed3e362-b879-5df5-a5d0-a2a4417cd724', null, 'bacea595-36fb-52d0-aea0-44d268f7cafd', 'side_delt', 0.5),
  ('f116f58c-07e1-54fa-bcc9-3adbe8c6a0e3', null, 'bf0d5f3f-f582-5f2d-b444-cf31c0bdce3b', 'traps', 1),
  ('9b9c2762-3687-5ff8-bc03-3971da71df8e', null, 'a690bdf4-87a7-5c56-8789-1f5b92b697a7', 'triceps', 1),
  ('3e62b0d1-7444-5640-bfc8-c64be4de2d0a', null, 'b60ed138-a5cd-5793-a8de-a21df4d3f83f', 'triceps', 1),
  ('79b2f349-8574-5b83-b2da-874a6a6a5f6c', null, '838d7545-13ec-5e39-9f10-8e4521e2cc84', 'quads', 1),
  ('50972222-94a4-5597-b0b6-998b25b01ce1', null, '838d7545-13ec-5e39-9f10-8e4521e2cc84', 'glutes', 0.5),
  ('ba87ece0-4fde-5216-9601-1053e8c2b2bc', null, '838d7545-13ec-5e39-9f10-8e4521e2cc84', 'lower_back', 0.5),
  ('fab1f5f8-d60c-5335-8766-6a38fe8cb085', null, '4d17f530-89ea-5bb1-a924-e3fc261cb6f3', 'triceps', 1),
  ('711e52c1-8b59-53bd-866b-844bcf1117a4', null, '4d17f530-89ea-5bb1-a924-e3fc261cb6f3', 'chest', 0.5),
  ('9d181240-19be-553a-8775-898131aa08c9', null, '4d17f530-89ea-5bb1-a924-e3fc261cb6f3', 'front_delt', 0.5),
  ('2e94e660-d667-50c9-b569-6202754ab868', null, 'de5f1887-19dc-5445-a134-5de0565a8de1', 'triceps', 1),
  ('bb807136-0aeb-5395-b595-0839c5eab9f9', null, '59488480-d900-561b-8121-ec32cb33d235', 'triceps', 1),
  ('3fac0439-7c0d-53d3-af38-951799525f8a', null, '6b8caf4e-13df-583f-a28f-c602abdb09a4', 'side_delt', 1),
  ('60eff321-60b8-594a-808a-bfdead10e894', null, '6b8caf4e-13df-583f-a28f-c602abdb09a4', 'traps', 0.5),
  ('ca913bf2-9947-54e0-9f5d-88ae79e406be', null, '6b8caf4e-13df-583f-a28f-c602abdb09a4', 'biceps', 0.5),
  ('6798675c-1449-5373-b8a0-573a7f839051', null, 'f91e972b-897d-5443-a74b-0ddd103061a6', 'triceps', 1),
  ('cf056368-a9d1-5f3d-ab01-661b06709c0c', null, 'f91e972b-897d-5443-a74b-0ddd103061a6', 'chest', 0.5);

insert into public.train_exercise_aliases (id, user_id, source, external_name, exercise_id) values
  ('37f4bcc7-ec66-5e2f-b734-edf2f303341a', null, 'hevy', 'Bench Press (Barbell)', '7336766f-913e-58c6-9fcc-f4937f60a3ac'),
  ('cda6185d-f6bd-50bf-a90d-4fee0b2b91ee', null, 'hevy', 'Bench Press (Dumbbell)', '93eb6e7c-6628-57cc-bfd2-ccf5afc4e732'),
  ('2145bd1e-a014-52b1-9d36-33ce8a377f16', null, 'hevy', 'Bent Over Row (Barbell)', '4813fe69-4191-518d-a1cf-fd2a03b0e3f7'),
  ('0f9af36f-69b9-57b5-adbf-f6517ff1fd1e', null, 'hevy', 'Bicep Curl (Barbell)', 'e7cf33f6-e902-531a-bc39-dd6a4e375d99'),
  ('f492901a-2c38-5f2d-8157-6b40517da1af', null, 'hevy', 'Bicep Curl (Cable)', '29beba89-b9cc-59a0-97ca-3626e3a94c4b'),
  ('2b86f0af-2ffa-5c35-9abe-e8f664a705cc', null, 'hevy', 'Bicep Curl (Dumbbell)', '99161588-a848-5400-a962-35c63ed3ad9c'),
  ('26f218cd-929b-5378-8472-a26693d28d89', null, 'hevy', 'Cable Fly Crossovers', '7b5e6d94-73d2-5962-b2cd-fc662501414e'),
  ('cbd7a1ca-8ba2-5146-b8b7-f352781dec48', null, 'hevy', 'Cable Twist (Down to up)', 'c411cb05-ffb0-58ac-862a-f2108f3f51c7'),
  ('d1b3ae8c-52d1-5836-82df-b13dbb7116ef', null, 'hevy', 'Chest Dip (Assisted)', '40c7dade-51e2-5512-bafe-3eb4683c2fac'),
  ('34b9488b-0f1c-550b-9401-07233cd8642c', null, 'hevy', 'Chest Fly (Band)', 'ac0bbb8c-d4d2-570e-abc5-f3c5795523e1'),
  ('a8f0bbc0-331c-501f-906d-6d752ce8f00a', null, 'hevy', 'Chest Fly (Machine)', '54100852-08f2-50ef-bf2b-cac6a2ef025b'),
  ('5601bbdc-07ab-54f5-81b5-814f4529d6b3', null, 'hevy', 'Chest Press (Band)', '30ac3aab-8c9a-5442-be83-558db06c02cc'),
  ('c2957082-9f50-502a-8ba9-5204bdc096c5', null, 'hevy', 'Chest Press (Machine)', '222706b4-aac0-50a4-b57a-278be5944503'),
  ('14b41dd9-63b4-50f8-99a7-0d412198dba2', null, 'hevy', 'Chest Supported Incline Row (Dumbbell)', '9c99fdbb-e2c7-5a1b-8309-75aab3d3a047'),
  ('e322194e-923a-5b77-ac65-4604265ed86d', null, 'hevy', 'Crunch (Machine)', 'f1fdeb20-c271-5717-b46b-ec089f513f70'),
  ('2f997e98-5e43-5a50-a5b5-614c294c443b', null, 'hevy', 'Cycling', '52c4c426-119f-50a2-a3af-9d7f07009f3e'),
  ('b0823995-b032-57f5-8d75-c61145d38edc', null, 'hevy', 'Dead Hang', '9d8d92ce-0fb4-5235-80f7-b35a5847416d'),
  ('08b03065-d41d-5cc8-bbc1-8bfee07599d7', null, 'hevy', 'Deadlift High Pull', '9905bb19-022e-5bbb-a29e-526087cb068f'),
  ('762251da-a99b-5f84-a708-698c0e053390', null, 'hevy', 'Decline Crunch', '3cb111d6-a973-524b-960b-a34886fa3e59'),
  ('1ed46d56-543d-5ae2-8e24-130570cdf1e9', null, 'hevy', 'Dumbbell Row', '41b93c15-1f0c-58c4-96ce-9f7150a24eca'),
  ('8ad5c3cb-2b33-5793-b821-fd4eeba71b68', null, 'hevy', 'EZ Bar Biceps Curl', 'ee658d1d-b44f-5845-8722-2ab74d2eca0f'),
  ('1698655a-93a1-5ec4-b13f-872f6d19c110', null, 'hevy', 'Hammer Curl (Dumbbell)', '1ae54a76-e790-5cbb-9af3-5361afb6d516'),
  ('36b09020-cba4-52c6-8e7b-a181d0a7dce0', null, 'hevy', 'Hanging Leg Raise', '31bac0f0-ed8b-5ae0-b915-3c20b25c7c38'),
  ('8d54543a-2015-5ef3-809e-af846cd396cd', null, 'hevy', 'Incline Bench Press (Dumbbell)', '5afa0105-2f78-555b-ab76-720df171fb00'),
  ('78a7c8fc-3c4a-5003-8a30-3779be29287a', null, 'hevy', 'JM Press (Barbell)', '73cb0b78-a5bf-5166-840a-87fa4a96a258'),
  ('cbc31f33-9f28-5a9d-a5ba-5eb89010ccd6', null, 'hevy', 'Knee Raise Parallel Bars', '6eeb7209-f2c1-55f8-94c1-c60812a91b82'),
  ('9d529be0-012c-5a26-a334-b35a107c9133', null, 'hevy', 'Lat Pulldown (Cable)', '12e352b0-e2e5-52bc-aa5f-960c7d6f87d8'),
  ('bef37b0a-60c9-5b5e-8aa5-3614ed2650cd', null, 'hevy', 'Lateral Raise (Dumbbell)', '5487f3dc-eeb1-5ba2-86e6-342890c439c8'),
  ('00a23a19-3358-59ab-9211-b84bc34b2ee4', null, 'hevy', 'Leg Extension (Machine)', '54a21ec0-f417-54e9-ab1e-ae4f9186ff3e'),
  ('2a60f793-5a3d-5a87-8bf5-44470a91bd18', null, 'hevy', 'Leg Press (Machine)', '0ad4341b-683a-5178-80a4-7aa16006f3a4'),
  ('7c8293e2-2b99-54e2-b305-778fde436a9e', null, 'hevy', 'Leg Press Horizontal (Machine)', '593dc8f3-6a70-56f5-8d92-2c23194db6c4'),
  ('3ebdd039-a496-585c-9ef0-09d722432635', null, 'hevy', 'Leg Raise Parallel Bars', '221ed197-ad0d-5d15-9e59-d585e508f522'),
  ('92edd6d5-35f0-52e4-afe7-2eae3321d455', null, 'hevy', 'Low Cable Fly Crossovers', 'b7a34126-dafb-5d22-95c8-565c4e4f9a93'),
  ('88b33511-0463-522e-b90f-3d21b8216e3e', null, 'hevy', 'Lunge (Dumbbell)', '5db8b78d-e428-568b-b8e6-1337c2818fb8'),
  ('2da539f9-1ba1-59ba-b057-5ff5a35339c9', null, 'hevy', 'Overhead Press (Barbell)', 'dca72fa7-4c25-5601-97a4-90c75b903e78'),
  ('0a5418f2-5498-5fcf-aefb-eca54b2f3559', null, 'hevy', 'Overhead Triceps Extension (Cable)', '64363fdd-7b07-564d-b511-7176b269c634'),
  ('d1b4781e-c193-532b-bac9-ced7f8edfec5', null, 'hevy', 'Plank', 'd11a0025-7155-5bbe-ae6d-62d992443a99'),
  ('77bf0f3f-fab0-5a7f-9675-e84d6352b3e2', null, 'hevy', 'Preacher Curl (Barbell)', '180ad861-eed1-55c7-9df0-93e09448320b'),
  ('2d3713a7-6cd1-56aa-bd02-07cae63d8cce', null, 'hevy', 'Pull Up (Assisted)', '79be3292-676f-5e11-afde-18125f005fd4'),
  ('9ce19a97-4231-58cd-8616-a108e2034b4e', null, 'hevy', 'Push Up', '7de461b4-97d1-54e6-9c4e-db799492d374'),
  ('c93b5036-13df-5917-beb6-13b554f84290', null, 'hevy', 'Rear Delt Reverse Fly (Machine)', 'b8e57e18-013b-582c-8e46-f021e50fa386'),
  ('44f4c557-0e3e-568f-bde5-1dfabcc2d0c0', null, 'hevy', 'Romanian Deadlift (Dumbbell)', '62e455c8-0868-58fe-9dc7-1bf264c34d19'),
  ('05e48084-0c80-55fb-b92e-42e966cbf54d', null, 'hevy', 'Rope Straight Arm Pulldown', 'd766098b-7ab1-50eb-8bc5-5344e3aea702'),
  ('b5a59c43-6b93-50ce-b16b-3b6586a26489', null, 'hevy', 'Running', '4f565d22-81b7-54d8-af14-c6393bafd0f6'),
  ('b2cf4476-efa7-55d0-9dbe-cf56f8ff7c77', null, 'hevy', 'Seated Cable Row - Bar Grip', 'b73eda6e-075b-5cdf-b1f2-537c4029f964'),
  ('33a3c9df-f039-56c7-bf23-02eb945c3fd6', null, 'hevy', 'Seated Cable Row - V Grip (Cable)', 'ebf6cce9-838c-5a07-8c2d-dc52bb7e5bbb'),
  ('dddd261b-a07d-55bb-9682-528c6b828b86', null, 'hevy', 'Seated Calf Raise', 'd8685535-4b19-5850-8f2e-6f82c0d53bff'),
  ('306cdc95-6377-5471-b9f2-47772138cf19', null, 'hevy', 'Seated Incline Curl (Dumbbell)', '7091c56f-4765-52c6-99b0-6d960ba91b08'),
  ('3d6c2f33-5888-5cbd-aa49-0bdefe29a3b0', null, 'hevy', 'Seated Leg Curl (Machine)', 'df5c1fc4-a13d-536f-b9fe-28d9c6083eb1'),
  ('c6e7f0aa-5c13-5bee-8013-05a3c11cee55', null, 'hevy', 'Shoulder Press (Dumbbell)', '12661547-75e7-5110-a5d5-242af3eedd34'),
  ('849e60db-332d-5f74-826e-479995fcbeed', null, 'hevy', 'Shoulder Press (Machine Plates)', 'bacea595-36fb-52d0-aea0-44d268f7cafd'),
  ('35fadfbe-94a4-5b25-9804-15dca268923a', null, 'hevy', 'Shrug (Smith Machine)', 'bf0d5f3f-f582-5f2d-b444-cf31c0bdce3b'),
  ('de61d7d8-f62c-5f15-a040-57c2e78d8f83', null, 'hevy', 'Single Arm Tricep Extension (Dumbbell)', 'a690bdf4-87a7-5c56-8789-1f5b92b697a7'),
  ('61199084-d3cc-5164-a0e0-33a305240bcc', null, 'hevy', 'Skullcrusher (Barbell)', 'b60ed138-a5cd-5793-a8de-a21df4d3f83f'),
  ('6430050c-f5e4-5991-8338-884ea94d7a61', null, 'hevy', 'Sprints', 'f7045801-772f-51d4-9c92-3da4c42e6633'),
  ('bc534d0c-68ad-536f-a4f9-486c07849d37', null, 'hevy', 'Squat (Barbell)', '838d7545-13ec-5e39-9f10-8e4521e2cc84'),
  ('e2608b01-227f-5db3-ad72-ae281ed8ea22', null, 'hevy', 'Triceps Dip', '4d17f530-89ea-5bb1-a924-e3fc261cb6f3'),
  ('c1c9b30a-45b9-5642-bd6e-b7de6a31db89', null, 'hevy', 'Triceps Pushdown', 'de5f1887-19dc-5445-a134-5de0565a8de1'),
  ('c78509a7-5803-5d8d-99ec-78ae276218b1', null, 'hevy', 'Triceps Rope Pushdown', '59488480-d900-561b-8121-ec32cb33d235'),
  ('a60f7e94-9b12-59d7-9e87-468e17153c09', null, 'hevy', 'Upright Row (Barbell)', '6b8caf4e-13df-583f-a28f-c602abdb09a4'),
  ('07505872-e540-5629-ba81-8a60745873f4', null, 'hevy', 'Walking', 'bfe9df55-2502-5980-bfcd-9ecb134be828'),
  ('a544b32e-da95-5dd1-afad-7259b8f7bc19', null, 'hevy', 'Wide-Elbow Triceps Press (Dumbbell)', 'f91e972b-897d-5443-a74b-0ddd103061a6');
-- seed:end
