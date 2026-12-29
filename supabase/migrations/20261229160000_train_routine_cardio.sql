-- TR-1.9 PR 1: a routine may hold a cardio exercise ("kardio registruojamas kartu su jėga").
-- Until now a routine exercise could not be a cardio one: the guard train_routine_exercises_exercise was made with 'lifting'.
-- This changes only that guard (cardio allowed, like any other exercise) and adds one rule: a cardio exercise in a routine has
-- no set count (sets is null), because sets mean nothing for cardio. Strength and time exercises are checked as before.
-- No table changes, nothing is removed. No routine holds a cardio exercise now (the old guard refused it), so no row breaks the new rule.

drop trigger train_routine_exercises_exercise on public.train_routine_exercises;
create trigger train_routine_exercises_exercise before insert or update of exercise_id, user_id on public.train_routine_exercises
  for each row execute function public.train_check_exercise_access('any');

create function public.train_check_routine_cardio_sets() returns trigger
language plpgsql set search_path = '' as $$
declare
  k text;
begin
  if new.sets is not null then
    select kind into k from public.train_exercises where id = new.exercise_id;
    if k = 'cardio' then
      raise exception 'A cardio exercise in a routine has no set count' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger train_routine_exercises_cardio_sets before insert or update of exercise_id, sets on public.train_routine_exercises
  for each row execute function public.train_check_routine_cardio_sets();

revoke execute on function public.train_check_routine_cardio_sets() from public, anon, authenticated;
