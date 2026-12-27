-- TR-2.2 PR 2: the weight suggestions the owner is asked about (S1). One row = one suggestion for one exercise, made by the
-- rule on the phone (src/train/domain/suggestion.ts) from the owner's last workout of that exercise.
--
-- Only adds: one table, its guards and two functions. Nothing that exists is changed or removed.
-- Rules in short:
--   * A suggestion takes effect only when the owner confirms it (accept / edit / reject). Until then it is only "proposed".
--   * The suggestion itself (exercise, workout it came from, rule version and code, weight, reps, facts) never changes after
--     it was written. Only the decision (status, final weight and reps) is written afterwards.
--   * Written only by train_save_suggestion and train_decide_suggestion: they check the revision, so a decision made on
--     another phone is never overwritten without asking (a "conflict" is answered instead), and a retry of a lost answer
--     with the same change_id is "duplicate", never a second row.
--   * Row level security: the owner sees and writes only own rows. A suggestion can point only at the owner's own workout
--     and at a shared or the owner's own exercise. The app has no DELETE right.
--   * Unknown is null, never 0: a suggestion for an exercise without a weight in kg (assisted, body weight) has no weight.

-- ---------------------------------------------------------------- the table

-- The reps of a suggestion: a non-empty list (at most 50 sets) of whole numbers 0-1000, none of them unknown.
create function public.train_reps_ok(r integer[]) returns boolean
language sql immutable set search_path = '' as $$
  select r is not null and cardinality(r) between 1 and 50 and array_ndims(r) = 1
    and not exists (select 1 from unnest(r) as x where x is null or x < 0 or x > 1000);
$$;

create table public.train_suggestions (
  id uuid primary key, -- made on the phone, so a repeated send is the same row
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.train_exercises (id),
  based_on_workout_id uuid not null, -- the workout the suggestion was made from (the owner's own: composite key below)
  rule_version text not null check (btrim(rule_version) <> ''),
  rule_code text not null check (rule_code in ('pain', 'break', 'below_range', 'missing_rpe', 'step_up', 'step_up_reps', 'more_reps', 'consolidate')),
  suggested_weight_kg numeric(7, 3) check (suggested_weight_kg >= 0 and suggested_weight_kg <= 1000), -- null: no weight in kg
  suggested_reps integer[] not null check (public.train_reps_ok(suggested_reps)),
  facts jsonb not null default '{}'::jsonb check (jsonb_typeof(facts) = 'object'), -- what the rule saw, so the reason can be told again
  advise_specialist boolean not null default false, -- pain was marked: the text advises to see a specialist
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'edited', 'rejected', 'superseded')),
  final_weight_kg numeric(7, 3) check (final_weight_kg >= 0 and final_weight_kg <= 1000), -- what the owner confirmed
  final_reps integer[] check (final_reps is null or public.train_reps_ok(final_reps)),
  decided_at timestamptz,
  revision integer not null default 1 check (revision >= 1),
  last_change_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, based_on_workout_id) references public.train_workouts (user_id, id),
  -- the owner's decision is written together: accepted / edited have final reps (and decided_at), the others have neither
  check ((status in ('accepted', 'edited', 'rejected')) = (decided_at is not null)),
  check ((status in ('accepted', 'edited')) = (final_reps is not null)),
  check (status in ('accepted', 'edited') or final_weight_kg is null)
);

-- One open question per exercise: a newer suggestion replaces the open one (the function marks it "superseded").
create unique index train_suggestions_one_open on public.train_suggestions (user_id, exercise_id) where status = 'proposed';
-- The same rule never asks the same thing twice about the same workout (a rejected suggestion does not come back).
create unique index train_suggestions_one_per_workout on public.train_suggestions (user_id, exercise_id, based_on_workout_id, rule_version);
create index train_suggestions_by_exercise on public.train_suggestions (user_id, exercise_id, created_at desc);

create trigger train_suggestions_updated before update on public.train_suggestions for each row execute function public.train_set_updated_at();
create trigger train_suggestions_exercise before insert or update of exercise_id, user_id on public.train_suggestions
  for each row execute function public.train_check_exercise_access('lifting');

-- ---------------------------------------------------------------- guards (triggers)

-- A direct write from the app is refused: it would skip the revision check. The functions switch the guard off for their
-- own transaction only (the setting lasts until the end of the transaction).
create function public.train_require_suggestion_function() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('train.save_suggestion', true) is distinct from 'on' then
    raise exception 'Use train_save_suggestion / train_decide_suggestion to change suggestions' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger train_suggestions_only_by_function before insert or update on public.train_suggestions
  for each row execute function public.train_require_suggestion_function();

-- What was suggested is never rewritten: not by the functions, not by anybody else.
create function public.train_suggestion_unchanged() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id or new.exercise_id is distinct from old.exercise_id
     or new.based_on_workout_id is distinct from old.based_on_workout_id or new.rule_version is distinct from old.rule_version
     or new.rule_code is distinct from old.rule_code or new.suggested_weight_kg is distinct from old.suggested_weight_kg
     or new.suggested_reps is distinct from old.suggested_reps or new.facts is distinct from old.facts
     or new.advise_specialist is distinct from old.advise_specialist or new.created_at is distinct from old.created_at then
    raise exception 'A suggestion cannot be rewritten' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger train_suggestions_unchanged before update on public.train_suggestions
  for each row execute function public.train_suggestion_unchanged();

-- ---------------------------------------------------------------- rights and row level security

alter table public.train_suggestions enable row level security;

revoke all on public.train_suggestions from anon, authenticated;
-- No delete for the app. insert / update are there only for the two functions below (they run with the owner's own rights).
grant select, insert, update on public.train_suggestions to authenticated;
grant all on public.train_suggestions to service_role;

create policy train_suggestions_select on public.train_suggestions for select to authenticated using (user_id = (select auth.uid()));
create policy train_suggestions_insert on public.train_suggestions for insert to authenticated with check (user_id = (select auth.uid()));
create policy train_suggestions_update on public.train_suggestions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- saving a new suggestion
-- { change_id, suggestion: { id, exercise_id, based_on_workout_id, rule_version, rule_code, weight_kg, reps: [..], facts, advise_specialist } }
-- "weight_kg" may be null (an exercise with no weight in kg); "reps" is a list of whole numbers, never turned into 0.
-- An open suggestion of the same exercise is marked "superseded" (the new one replaces it).
-- Answer: { result, revision, last_change_id, id, status }
--   saved      written
--   duplicate  this exact change (change_id) was already written; nothing changed
--   conflict   the id is already used by another change, or the same rule has already asked about this workout (id and status
--              of that suggestion are in the answer); nothing changed
--   stale      the exercise already has a suggestion made from a later workout; nothing changed

create function public.train_save_suggestion(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s jsonb := p -> 'suggestion';
  sid uuid;
  change uuid;
  xid uuid;
  wid uuid;
  ver text;
  code text;
  reps integer[];
  cur public.train_suggestions%rowtype;
  new_rev integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if s is null or jsonb_typeof(s) <> 'object' then
    raise exception 'The suggestion is missing' using errcode = '22023';
  end if;
  sid := public.train_uuid(s, 'id');
  change := public.train_uuid(p, 'change_id');
  xid := public.train_uuid(s, 'exercise_id');
  wid := public.train_uuid(s, 'based_on_workout_id');
  ver := public.train_txt(s, 'rule_version');
  code := public.train_txt(s, 'rule_code');
  if sid is null or change is null or xid is null or wid is null or ver is null or code is null then
    raise exception 'The id, change_id, exercise_id, based_on_workout_id, rule_version and rule_code are required' using errcode = '22023';
  end if;
  if jsonb_typeof(s -> 'reps') is distinct from 'array' then
    raise exception 'reps must be a list' using errcode = '22023';
  end if;
  -- a fractional or text value is an error here, never rounded
  select array_agg(e::integer order by ord) into reps from jsonb_array_elements_text(s -> 'reps') with ordinality as t(e, ord);
  perform set_config('train.save_suggestion', 'on', true);

  select * into cur from public.train_suggestions where id = sid and user_id = uid for update;
  if found then
    if cur.last_change_id = change then
      return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'id', cur.id, 'status', cur.status);
    end if;
    return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'id', cur.id, 'status', cur.status);
  end if;

  -- the same rule has asked about this workout already (also a lost answer whose retry came with a new id)
  select * into cur from public.train_suggestions
    where user_id = uid and exercise_id = xid and based_on_workout_id = wid and rule_version = ver;
  if found then
    return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'id', cur.id, 'status', cur.status);
  end if;

  -- an older workout never replaces a suggestion made from a later one (a phone that was offline sends late)
  if exists (
    select 1 from public.train_suggestions x
    join public.train_workouts xw on xw.id = x.based_on_workout_id and xw.user_id = x.user_id
    join public.train_workouts nw on nw.id = wid and nw.user_id = uid
    where x.user_id = uid and x.exercise_id = xid and xw.started_at > nw.started_at
  ) then
    return jsonb_build_object('result', 'stale', 'revision', null, 'last_change_id', null, 'id', sid, 'status', null);
  end if;

  update public.train_suggestions set status = 'superseded', revision = revision + 1, last_change_id = change
    where user_id = uid and exercise_id = xid and status = 'proposed';

  insert into public.train_suggestions (id, user_id, exercise_id, based_on_workout_id, rule_version, rule_code,
                                        suggested_weight_kg, suggested_reps, facts, advise_specialist, revision, last_change_id)
  values (sid, uid, xid, wid, ver, code, public.train_num(s, 'weight_kg'), reps, coalesce(s -> 'facts', '{}'::jsonb),
          coalesce((s ->> 'advise_specialist')::boolean, false), 1, change)
  returning revision into new_rev;
  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', change, 'id', sid, 'status', 'proposed');
exception when unique_violation then
  -- another call of the same owner wrote at the same moment: the id is taken, or the open place of this exercise is
  select * into cur from public.train_suggestions where id = sid and user_id = uid;
  if found and cur.last_change_id = change then
    return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'id', cur.id, 'status', cur.status);
  end if;
  select * into cur from public.train_suggestions where user_id = uid and exercise_id = xid and status = 'proposed';
  return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'id', cur.id, 'status', cur.status);
end $$;

-- ---------------------------------------------------------------- the owner's decision
-- { change_id, id, base_revision, decision: 'accept' | 'edit' | 'reject', final_weight_kg, final_reps: [..] }
-- accept: the suggested weight and reps become the final ones. edit: the owner's own weight (may be null) and reps are the
-- final ones. reject: no final values. Only an open ("proposed") suggestion can be decided.
-- Answer: { result, revision, last_change_id, status } with saved / duplicate / conflict as above, and
--   not_found  no such suggestion of this owner
-- A suggestion that was already decided (on another phone) or replaced is a conflict; the answer says its status. The owner decides again.

create function public.train_decide_suggestion(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  sid uuid;
  change uuid;
  base integer;
  how text;
  cur public.train_suggestions%rowtype;
  fw numeric;
  fr integer[];
  new_status text;
  new_rev integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  sid := public.train_uuid(p, 'id');
  change := public.train_uuid(p, 'change_id');
  base := public.train_num(p, 'base_revision')::integer;
  how := public.train_txt(p, 'decision');
  if sid is null or change is null or how is null then
    raise exception 'The id, change_id and decision are required' using errcode = '22023';
  end if;
  if how not in ('accept', 'edit', 'reject') then
    raise exception 'The decision must be accept, edit or reject' using errcode = '22023';
  end if;
  if how = 'edit' then
    if jsonb_typeof(p -> 'final_reps') is distinct from 'array' then
      raise exception 'final_reps must be a list' using errcode = '22023';
    end if;
    select array_agg(e::integer order by ord) into fr from jsonb_array_elements_text(p -> 'final_reps') with ordinality as t(e, ord);
    fw := public.train_num(p, 'final_weight_kg');
  end if;
  perform set_config('train.save_suggestion', 'on', true);

  select * into cur from public.train_suggestions where id = sid and user_id = uid for update;
  if not found then
    return jsonb_build_object('result', 'not_found', 'revision', null, 'last_change_id', null, 'status', null);
  end if;
  if cur.last_change_id = change then
    return jsonb_build_object('result', 'duplicate', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'status', cur.status);
  end if;
  if base is distinct from cur.revision or cur.status <> 'proposed' then
    return jsonb_build_object('result', 'conflict', 'revision', cur.revision, 'last_change_id', cur.last_change_id, 'status', cur.status);
  end if;

  if how = 'accept' then
    new_status := 'accepted';
    fw := cur.suggested_weight_kg;
    fr := cur.suggested_reps;
  elsif how = 'edit' then
    new_status := 'edited';
  else
    new_status := 'rejected';
    fw := null;
    fr := null;
  end if;
  update public.train_suggestions set status = new_status, final_weight_kg = fw, final_reps = fr, decided_at = now(),
    revision = revision + 1, last_change_id = change
  where id = sid and user_id = uid returning revision into new_rev;
  return jsonb_build_object('result', 'saved', 'revision', new_rev, 'last_change_id', change, 'status', new_status);
end $$;

revoke execute on function public.train_save_suggestion(jsonb), public.train_decide_suggestion(jsonb) from public, anon, authenticated;
grant execute on function public.train_save_suggestion(jsonb), public.train_decide_suggestion(jsonb) to authenticated, service_role;
revoke execute on function public.train_reps_ok(integer[]), public.train_require_suggestion_function(), public.train_suggestion_unchanged()
  from public, anon, authenticated;
grant execute on function public.train_reps_ok(integer[]) to authenticated, service_role;
