import type { SupabaseClient } from '@supabase/supabase-js';

import type { SetType } from '../domain/metrics';
import type { ProgressExercise, ProgressWorkout } from '../domain/progress';
import type { SaveResult } from '../domain/save-flow';
import type { SuggestionRow } from '../domain/suggestion-flow';
import { DataError, isTransient, readAll } from './hevy-import-client';

/** What the suggestions are made from: the finished workouts (only the last two of each exercise carry their sets) and the days of cardio on its own. */
export type SuggestionHistory = { workouts: ProgressWorkout[]; cardioDates: string[] };

type ExerciseRow = { id: string; kind: string; load_kind: string };
type WorkoutRow = { id: string; local_date: string; started_at: string };
type EntryRow = { id: string; workout_id: string; exercise_id: string; position: number; pain: boolean };
type SetRow = { workout_exercise_id: string; position: number; set_type: SetType; weight_kg: number | string | null; reps: number | null; duration_s: number | null; rpe: number | string | null };

const num = (v: number | string | null): number | null => (v === null ? null : Number(v));
const CHUNK = 80;

/**
 * Every finished workout (its day and start), and for each exercise the sets of its last TWO workouts, which is all the rule reads.
 * Read through the live views, so a deleted workout, exercise record or set never arrives. An exercise that is not a strength
 * or time exercise is left out. The pain mark comes with each exercise record.
 */
export async function loadSuggestionHistory(sb: SupabaseClient): Promise<SuggestionHistory> {
  const exercises = await readAll<ExerciseRow>((a, b) => sb.from('train_exercises').select('id,kind,load_kind').order('id').range(a, b));
  const workouts = await readAll<WorkoutRow>((a, b) => sb.from('train_workouts_live').select('id,local_date,started_at').eq('status', 'done').order('id').range(a, b));
  const entries = await readAll<EntryRow>((a, b) => sb.from('train_workout_exercises_live').select('id,workout_id,exercise_id,position,pain').order('id').range(a, b));
  const cardio = await readAll<{ local_date: string }>((a, b) => sb.from('train_cardio_live').select('id,local_date').order('id').range(a, b));
  const sets: SetRow[] = [];
  const chosen = chooseEntries(entries, workouts);
  for (let i = 0; i < chosen.length; i += CHUNK) {
    const ids = chosen.slice(i, i + CHUNK).map((e) => e.id);
    sets.push(...(await readAll<SetRow>((a, b) =>
      sb.from('train_sets_live').select('id,workout_exercise_id,position,set_type,weight_kg,reps,duration_s,rpe').in('workout_exercise_id', ids).order('id').range(a, b))));
  }
  return { workouts: buildSuggestionHistory(exercises, workouts, chosen, sets), cardioDates: [...new Set(cardio.map((c) => c.local_date))].sort() };
}

/** For each exercise the entries of its two latest workouts. */
export function chooseEntries(entries: EntryRow[], workouts: WorkoutRow[]): EntryRow[] {
  const at = new Map(workouts.map((w) => [w.id, w.started_at]));
  const byExercise = new Map<string, EntryRow[]>();
  for (const e of entries) {
    if (!at.has(e.workout_id)) continue; // its workout is not a finished one (or this read did not get it)
    byExercise.set(e.exercise_id, [...(byExercise.get(e.exercise_id) ?? []), e]);
  }
  const out: EntryRow[] = [];
  for (const list of byExercise.values()) {
    const days = [...new Set(list.map((e) => e.workout_id))].sort((a, b) => ((at.get(a) as string) < (at.get(b) as string) ? 1 : -1)).slice(0, 2);
    out.push(...list.filter((e) => days.includes(e.workout_id)));
  }
  return out;
}

/** The joining, apart from the reading so it can be tested. */
export function buildSuggestionHistory(exercises: ExerciseRow[], workouts: WorkoutRow[], entries: EntryRow[], sets: SetRow[]): ProgressWorkout[] {
  const info = new Map(exercises.filter((e) => e.kind === 'strength' || e.kind === 'time').map((e) => [e.id, e]));
  const setsOf = new Map<string, SetRow[]>();
  for (const s of sets) setsOf.set(s.workout_exercise_id, [...(setsOf.get(s.workout_exercise_id) ?? []), s]);
  const entriesOf = new Map<string, EntryRow[]>();
  for (const e of entries) entriesOf.set(e.workout_id, [...(entriesOf.get(e.workout_id) ?? []), e]);
  return workouts.map((w) => ({
    id: w.id, localDate: w.local_date, startedAt: w.started_at,
    exercises: (entriesOf.get(w.id) ?? []).sort((a, b) => a.position - b.position).flatMap((e): ProgressExercise[] => {
      const x = info.get(e.exercise_id);
      if (!x) return [];
      return [{
        exerciseId: e.exercise_id, kind: x.kind as 'strength' | 'time', loadKind: x.load_kind, pain: e.pain === true,
        sets: (setsOf.get(e.id) ?? []).sort((a, b) => a.position - b.position).map((s) => ({ type: s.set_type, weight: num(s.weight_kg), reps: s.reps, durationS: s.duration_s, rpe: num(s.rpe) })),
      }];
    }),
  }));
}

/** The suggestions the server already has (made and decided), to know which have been asked about. */
export async function loadSuggestionRows(sb: SupabaseClient): Promise<SuggestionRow[]> {
  return readAll<SuggestionRow>((a, b) => sb.from('train_suggestions').select('id,exercise_id,based_on_workout_id,rule_version,status,revision').order('id').range(a, b));
}

type Rpc = { data: unknown; error: { message?: string; code?: string } | null; status?: number };
function answer(r: Rpc): SaveResult {
  if (r.error) throw new DataError(r.error.message ?? 'error', isTransient(r.error, r.status), r.error.code, r.status);
  const a = r.data as SaveResult | null;
  if (!a || typeof a.result !== 'string') throw new DataError('bad answer', false);
  return a;
}
export const saveSuggestion = async (sb: SupabaseClient, p: unknown): Promise<SaveResult> => answer(await sb.rpc('train_save_suggestion', { p }));
export const decideSuggestion = async (sb: SupabaseClient, p: unknown): Promise<SaveResult> => answer(await sb.rpc('train_decide_suggestion', { p }));
