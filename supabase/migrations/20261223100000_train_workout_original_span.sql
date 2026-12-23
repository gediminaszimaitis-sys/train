-- TR-1.6 PR 1: editing a finished workout may move it in time (date, start, end). The Hevy import decides "this Hevy
-- workout is the same training as a workout already in TRAIN" by comparing times (PR #19, hevy-overlap). If the owner
-- moves a TRAIN workout away from the time it was first recorded at, a later import would no longer see the overlap
-- and would bring the same training in a second time. So the server remembers the time the workout had BEFORE the
-- first time change, and the import compares with both spans.
--
-- Only adds: two nullable columns and one trigger. Nothing is changed or removed, train_save_workout is not touched
-- (its update path already leaves source, external_key and import_id as they are). A workout that was never moved has
-- both columns empty. They are filled once, by the trigger, at the first change of started_at or ended_at, and never again.

alter table public.train_workouts
  add column original_started_at timestamptz,
  add column original_ended_at timestamptz;

create function public.train_remember_original_span() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.started_at is distinct from old.started_at or new.ended_at is distinct from old.ended_at)
     and old.original_started_at is null then
    new.original_started_at := old.started_at;
    new.original_ended_at := old.ended_at;
  else
    -- never changed by hand: whatever is stored stays as it was
    new.original_started_at := old.original_started_at;
    new.original_ended_at := old.original_ended_at;
  end if;
  return new;
end $$;

create trigger train_workouts_remember_span before update on public.train_workouts
  for each row execute function public.train_remember_original_span();

revoke execute on function public.train_remember_original_span() from public, anon, authenticated;
