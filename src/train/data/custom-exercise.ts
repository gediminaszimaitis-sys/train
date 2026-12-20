import type { SupabaseClient } from '@supabase/supabase-js';

import type { NewExercise } from '../domain/workout-record';
import { DataError, isTransient } from './hevy-import-client';

/**
 * Makes sure the owner's own exercises exist on the server BEFORE the workout that uses them is sent. The insert is by id
 * and does nothing when the row is already there, so repeating it (a lost answer, a second workout using the same exercise)
 * never makes a duplicate. A failure stops the send: the workout stays on the phone and is tried again.
 */
export async function ensureExercises(sb: SupabaseClient, userId: string, defs: readonly NewExercise[]): Promise<void> {
  if (defs.length === 0) return;
  const rows = defs.map((d) => ({ id: d.id, user_id: userId, name_lt: d.name, kind: d.kind, load_kind: d.loadKind }));
  const { error, status } = await sb.from('train_exercises').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw new DataError(error.message ?? 'error', isTransient(error, status), error.code, status);
}
