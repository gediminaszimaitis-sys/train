import type { SupabaseClient } from '@supabase/supabase-js';

import type { SetType } from '../domain/metrics';
import type { ProgressSet, ProgressWorkout } from '../domain/progress';
import { readAll } from './hevy-import-client';

type ExerciseRow = { id: string; kind: string; load_kind: string };
type WorkoutRow = { id: string; local_date: string; started_at: string; name?: string | null };
type EntryRow = { id: string; workout_id: string; exercise_id: string; position: number; pain?: boolean };
type SetRow = { workout_exercise_id: string; position: number; set_type: SetType; weight_kg: number | string | null; reps: number | null; duration_s: number | null; rpe: number | string | null };

const num = (v: number | string | null): number | null => (v === null ? null : Number(v));

/**
 * Every finished workout that is not deleted, with its exercises and sets, for the progress screens. Read through the
 * live views, so a deleted workout, exercise record or set never arrives. Cardio has no sets and is left out. The tables
 * are read one after another: a workout that was saved between two reads may come without its newest sets, and the next
 * read has them; an entry whose workout or exercise is not in the answer is dropped, never guessed.
 */
export async function loadProgressInput(sb: SupabaseClient): Promise<ProgressWorkout[]> {
  const exercises = await readAll<ExerciseRow>((a, b) => sb.from('train_exercises').select('id,kind,load_kind').order('id').range(a, b));
  const workouts = await readAll<WorkoutRow>((a, b) => sb.from('train_workouts_live').select('id,local_date,started_at,name').eq('status', 'done').order('id').range(a, b));
  const entries = await readAll<EntryRow>((a, b) => sb.from('train_workout_exercises_live').select('id,workout_id,exercise_id,position,pain').order('id').range(a, b));
  const sets = await readAll<SetRow>((a, b) =>
    sb.from('train_sets_live').select('workout_exercise_id,position,set_type,weight_kg,reps,duration_s,rpe').order('id').range(a, b));
  return buildProgressInput(exercises, workouts, entries, sets);
}

/** The joining, apart from the reading so it can be tested. */
export function buildProgressInput(exercises: ExerciseRow[], workouts: WorkoutRow[], entries: EntryRow[], sets: SetRow[]): ProgressWorkout[] {
  const info = new Map(exercises.filter((e) => e.kind === 'strength' || e.kind === 'time').map((e) => [e.id, e]));
  const setsOf = new Map<string, SetRow[]>();
  for (const s of sets) {
    const list = setsOf.get(s.workout_exercise_id) ?? [];
    list.push(s);
    setsOf.set(s.workout_exercise_id, list);
  }
  const entriesOf = new Map<string, EntryRow[]>();
  for (const e of entries) {
    const list = entriesOf.get(e.workout_id) ?? [];
    list.push(e);
    entriesOf.set(e.workout_id, list);
  }
  return workouts.map((w) => ({
    id: w.id,
    localDate: w.local_date,
    startedAt: w.started_at,
    ...(w.name ? { name: w.name } : {}),
    exercises: (entriesOf.get(w.id) ?? [])
      .sort((a, b) => a.position - b.position)
      .flatMap((e) => {
        const x = info.get(e.exercise_id);
        if (!x) return []; // a cardio exercise, or one this read did not get
        const list: ProgressSet[] = (setsOf.get(e.id) ?? [])
          .sort((a, b) => a.position - b.position)
          .map((s) => ({ type: s.set_type, weight: num(s.weight_kg), reps: s.reps, durationS: s.duration_s, rpe: num(s.rpe) }));
        return [{ exerciseId: e.exercise_id, kind: x.kind as 'strength' | 'time', loadKind: x.load_kind, sets: list, ...(e.pain === true ? { pain: true } : {}) }];
      }),
  }));
}

/** The days of cardio on its own (it has no sets, so the progress read leaves it out): a day of training for the stall warning's break check. */
export async function loadCardioDates(sb: SupabaseClient): Promise<string[]> {
  const rows = await readAll<{ local_date: string }>((a, b) => sb.from('train_cardio_live').select('id,local_date').order('id').range(a, b));
  return [...new Set(rows.map((r) => r.local_date))].sort();
}

type MuscleRow = { exercise_id: string; muscle: string; share: number | string; needs_review: boolean };

/** The muscles of every exercise (share 1 = main, 0.5 = helps). `guessed`: the split is a guess (`needs_review`). A plain object, so it can be kept on the phone. */
export type MuscleSharesByExercise = Record<string, { shares: [string, number][]; guessed: boolean }>;

export async function loadMuscleShares(sb: SupabaseClient): Promise<MuscleSharesByExercise> {
  const rows = await readAll<MuscleRow>((a, b) => sb.from('train_exercise_muscles').select('exercise_id,muscle,share,needs_review').is('deleted_at', null).order('id').range(a, b));
  return buildMuscleShares(rows);
}

export function buildMuscleShares(rows: MuscleRow[]): MuscleSharesByExercise {
  const out: MuscleSharesByExercise = {};
  for (const r of rows) {
    const e = (out[r.exercise_id] ??= { shares: [], guessed: false });
    e.shares.push([r.muscle, Number(r.share)]);
    if (r.needs_review) e.guessed = true;
  }
  return out;
}
