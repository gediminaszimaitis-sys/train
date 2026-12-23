import type { SupabaseClient } from '@supabase/supabase-js';

import type { DeletedItem } from '../domain/deleted';
import { readAll } from './hevy-import-client';

/**
 * The workouts and cardio records the owner deleted (from the tables: the `_live` views leave them out). Removed-by-import
 * ones are listed too, but cannot be restored. Newest deletion first.
 */
export async function loadDeleted(sb: SupabaseClient): Promise<DeletedItem[]> {
  const workouts = await readAll<{ id: string; name: string | null; local_date: string; started_at: string; revision: number; deleted_by: string | null; deleted_at: string }>((a, b) =>
    sb.from('train_workouts').select('id,name,local_date,started_at,revision,deleted_by,deleted_at').not('deleted_at', 'is', null).eq('status', 'done').order('id').range(a, b));
  const cardio = await readAll<{ id: string; exercise_id: string; local_date: string; started_at: string; revision: number; deleted_by: string | null; deleted_at: string; workout_id: string | null }>((a, b) =>
    sb.from('train_cardio').select('id,exercise_id,local_date,started_at,revision,deleted_by,deleted_at,workout_id').not('deleted_at', 'is', null).is('workout_id', null).order('id').range(a, b));
  return [
    ...workouts.map((w): DeletedItem => ({ kind: 'workout', ...w })),
    ...cardio.map((c): DeletedItem => ({ kind: 'cardio', id: c.id, name: null, exercise_id: c.exercise_id, local_date: c.local_date, started_at: c.started_at, revision: c.revision, deleted_by: c.deleted_by, deleted_at: c.deleted_at })),
  ].sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
}
