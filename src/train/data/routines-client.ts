import type { SupabaseClient } from '@supabase/supabase-js';

import { assembleRoutines, type Routine, type RoutineExerciseRow, type RoutineRow, type SavePayload } from '../domain/routines';
import type { SettingsPayload, SettingsRow } from '../domain/exercise-settings';
import type { ExerciseName } from '../domain/history';
import { loadExerciseNames } from './history-client';
import type { SaveResult } from '../domain/save-flow';
import { DataError, isTransient, readAll } from './hevy-import-client';
import { rememberOrder } from './use-exercise-order';
import { currentUserId } from './use-history';

export type { SaveResult } from '../domain/save-flow';

export type RoutinesData = { routines: Routine[]; names: ExerciseName[] };
export type SettingsData = { settings: SettingsRow[]; names: ExerciseName[] };

export async function loadRoutinesData(sb: SupabaseClient): Promise<RoutinesData> {
  const rows = await readAll<RoutineRow>((a, b) =>
    sb.from('train_routines').select('id,name,position,archived_at,revision,last_change_id,updated_at,created_at').order('position').order('created_at').order('id').range(a, b));
  const exercises = await readAll<RoutineExerciseRow>((a, b) =>
    sb.from('train_routine_exercises').select('id,routine_id,exercise_id,position,sets,superset_group,note,created_at').is('deleted_at', null).order('id').range(a, b));
  const names = await loadExerciseNames(sb);
  const routines = assembleRoutines(rows, exercises);
  const userId = currentUserId();
  if (userId) void rememberOrder(userId, 'routines', [...new Set(routines.filter((r) => !r.archived_at).flatMap((r) => r.exercises.map((e) => e.exercise_id)))]);
  return { routines, names };
}

export async function loadSettingsData(sb: SupabaseClient): Promise<SettingsData> {
  const rows = await readAll<Omit<SettingsRow, 'button_step_kg' | 'target_rpe' | 'step_kg'> & { button_step_kg: number | string; target_rpe: number | string | null; step_kg: number | string | null }>((a, b) =>
    sb.from('train_exercise_settings').select('exercise_id,rep_min,rep_max,target_rpe,rest_s,button_step_kg,step_kg,revision,last_change_id,updated_at').order('exercise_id').range(a, b));
  const num = (v: number | string | null) => (v === null ? null : Number(v));
  const settings: SettingsRow[] = rows.map((r) => ({ ...r, target_rpe: num(r.target_rpe), button_step_kg: Number(r.button_step_kg), step_kg: num(r.step_kg) }));
  return { settings, names: await loadExerciseNames(sb) };
}

type Rpc = { data: unknown; error: { message?: string; code?: string } | null; status?: number };
function answer(r: Rpc): SaveResult {
  // No code: the request got no answer, so nobody knows if it was written. The caller keeps the same change_id for the next try.
  if (r.error) throw new DataError(r.error.message ?? 'error', isTransient(r.error, r.status), r.error.code, r.status);
  const a = r.data as SaveResult | null;
  if (!a || typeof a.result !== 'string') throw new DataError('bad answer', false);
  return a;
}

export const saveWorkout = async (sb: SupabaseClient, p: unknown): Promise<SaveResult> => answer(await sb.rpc('train_save_workout', { p }));
export const saveRoutine = async (sb: SupabaseClient, p: SavePayload): Promise<SaveResult> => answer(await sb.rpc('train_save_routine', { p }));
export const saveSettings = async (sb: SupabaseClient, p: SettingsPayload): Promise<SaveResult> => answer(await sb.rpc('train_save_exercise_settings', { p }));
export const saveCardio = async (sb: SupabaseClient, p: unknown): Promise<SaveResult> => answer(await sb.rpc('train_save_cardio', { p }));
export const setWorkoutDeleted = async (sb: SupabaseClient, id: string, baseRevision: number, changeId: string, deleted: boolean): Promise<SaveResult> =>
  answer(await sb.rpc('train_set_workout_deleted', { p_id: id, p_base_revision: baseRevision, p_change_id: changeId, p_deleted: deleted }));
export const setCardioDeleted = async (sb: SupabaseClient, id: string, baseRevision: number, changeId: string, deleted: boolean): Promise<SaveResult> =>
  answer(await sb.rpc('train_set_cardio_deleted', { p_id: id, p_base_revision: baseRevision, p_change_id: changeId, p_deleted: deleted }));
export const setRoutineArchived = async (sb: SupabaseClient, id: string, baseRevision: number, changeId: string, archived: boolean): Promise<SaveResult> =>
  answer(await sb.rpc('train_set_routine_archived', { p_id: id, p_base_revision: baseRevision, p_change_id: changeId, p_archived: archived }));
