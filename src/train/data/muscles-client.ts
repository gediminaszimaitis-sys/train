import type { SupabaseClient } from '@supabase/supabase-js';

import type { MuscleMap } from '../domain/alternatives';
import { readAll } from './hevy-import-client';

/** The muscles of all exercises (about 2500 short rows), for finding alternatives. Kept on the phone like the other lists. */
export async function loadMuscleMap(sb: SupabaseClient): Promise<MuscleMap> {
  const rows = await readAll<{ exercise_id: string; muscle: string; share: number | string }>((a, b) =>
    sb.from('train_exercise_muscles').select('exercise_id,muscle,share').is('deleted_at', null).order('id').range(a, b));
  const map: MuscleMap = {};
  for (const r of rows) (map[r.exercise_id] ??= []).push([r.muscle, Number(r.share)]);
  return map;
}
