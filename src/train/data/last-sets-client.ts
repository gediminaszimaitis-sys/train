import type { SupabaseClient } from '@supabase/supabase-js';

import { DataError, isTransient } from './hevy-import-client';

/** One set of "last time", as the server answers (unknown values are null, never 0). */
export type LastSetRow = {
  exercise_id: string; workout_id: string; workout_exercise_id: string; local_date: string; started_at: string; exercise_position: number;
  set_position: number; set_type: 'warmup' | 'normal' | 'drop' | 'failure'; weight_kg: number | null; reps: number | null; duration_s: number | null;
  rpe: number | null; completed_at: string | null;
};

/**
 * The sets of the latest finished workout of each exercise (all the owner's exercises when `exerciseIds` is omitted), read only.
 * The phone keeps them so the workout screen works offline; a workout that is on the phone and not yet sent is newer than these.
 */
export async function loadLastSets(sb: SupabaseClient, exerciseIds?: string[]): Promise<LastSetRow[]> {
  const { data, error } = await sb.rpc('train_last_sets', exerciseIds ? { p_exercise_ids: exerciseIds } : {});
  if (error) throw new DataError('train_last_sets failed', isTransient(error), error.code);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    ...(r as unknown as LastSetRow),
    weight_kg: r.weight_kg === null ? null : Number(r.weight_kg),
    rpe: r.rpe === null ? null : Number(r.rpe),
  }));
}

/**
 * When each cardio exercise was last done (not deleted), read only. Cardio is not among the "last time" sets, but the exercise lists put what was
 * done before first, also under the "Kardio" filter.
 */
export async function loadCardioStarts(sb: SupabaseClient): Promise<{ exercise_id: string; started_at: string }[]> {
  const { data, error } = await sb.from('train_cardio').select('exercise_id,started_at').is('deleted_at', null).order('started_at', { ascending: false }).limit(2000);
  if (error) throw new DataError('train_cardio read failed', isTransient(error), error.code);
  return (data ?? []) as { exercise_id: string; started_at: string }[];
}
