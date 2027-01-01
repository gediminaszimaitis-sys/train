import type { SupabaseClient } from '@supabase/supabase-js';

import type { CardioRecord } from '../domain/cardio-stats';
import { readAll } from './hevy-import-client';

type Row = {
  id: string; workout_id: string | null; exercise_id: string; started_at: string; local_date: string; type: string | null;
  duration_s: number | null; distance_m: number | string | null; avg_hr: number | null; max_hr: number | null; rpe: number | string | null;
};
const num = (v: number | string | null): number | null => (v === null ? null : Number(v));

/** Every cardio record that is not deleted (the live view), for the exercise card. Read only; the answer is kept on the phone by the caller. */
export async function loadCardioRecords(sb: SupabaseClient): Promise<CardioRecord[]> {
  const rows = await readAll<Row>((a, b) =>
    sb.from('train_cardio_live').select('id,workout_id,exercise_id,started_at,local_date,type,duration_s,distance_m,avg_hr,max_hr,rpe').order('id').range(a, b));
  return rows.map((r) => ({
    id: r.id, workoutId: r.workout_id, exerciseId: r.exercise_id, startedAt: r.started_at, localDate: r.local_date, type: r.type,
    durationS: r.duration_s, distanceM: num(r.distance_m), avgHr: r.avg_hr, maxHr: r.max_hr, rpe: num(r.rpe),
  }));
}
