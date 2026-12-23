import type { SetType } from './metrics';
import { doneSetsOf, type StoredWorkout } from './workout-record';

/** One set of the previous workout of an exercise. Unknown values are null (never 0). */
export type LastSet = { type: SetType; weight: number | null; reps: number | null; durationS: number | null; rpe: number | null };
/** The previous workout of one exercise: when it started (ISO) and its sets, in order. */
export type LastTime = { at: string; localDate: string | null; sets: LastSet[]; workoutId?: string };

/** The server's rows (`train_last_sets`: the latest finished workout of each exercise) grouped by exercise. */
export type LastRow = {
  exercise_id: string; workout_id?: string; started_at: string; local_date: string; set_position: number; set_type: SetType;
  weight_kg: number | null; reps: number | null; duration_s: number | null; rpe: number | null;
};

export function groupServerRows(rows: LastRow[]): Map<string, LastTime> {
  const out = new Map<string, LastTime & { n: number[] }>();
  for (const r of rows) {
    const cur = out.get(r.exercise_id);
    // the function returns one workout per exercise; if a later one is mixed in, the newest wins
    if (cur && cur.at > r.started_at) continue;
    const base = !cur || cur.at < r.started_at ? { at: r.started_at, localDate: r.local_date, sets: [] as LastSet[], n: [] as number[], workoutId: r.workout_id } : cur;
    base.sets.push({ type: r.set_type, weight: r.weight_kg, reps: r.reps, durationS: r.duration_s, rpe: r.rpe });
    base.n.push(r.set_position);
    out.set(r.exercise_id, base);
  }
  const res = new Map<string, LastTime>();
  for (const [id, v] of out) {
    const order = v.sets.map((s, i) => ({ s, p: v.n[i] })).sort((a, b) => a.p - b.p).map((x) => x.s);
    res.set(id, { at: v.at, localDate: v.localDate, sets: order, ...(v.workoutId ? { workoutId: v.workoutId } : {}) });
  }
  return res;
}

/**
 * What is on the phone and not yet on the server is newer than the server's numbers whenever it started later:
 * a workout finished a minute ago is "last time" even if the server has not got it yet.
 */
export function lastFromWorkouts(workouts: StoredWorkout[]): Map<string, LastTime> {
  const out = new Map<string, LastTime>();
  for (const w of workouts) {
    for (const e of w.exercises) {
      const done = doneSetsOf(e);
      if (done.length === 0) continue;
      const cur = out.get(e.exerciseId);
      if (cur && cur.at >= w.startedAt) continue;
      out.set(e.exerciseId, {
        at: w.startedAt, localDate: null, workoutId: w.id,
        sets: done.map((s) => ({ type: s.type, weight: s.weight, reps: s.reps, durationS: s.durationS, rpe: s.rpe })),
      });
    }
  }
  return out;
}

/** The phone's own (unsent) workouts win over the server's when they started later (or at the same time). */
export function mergeLast(server: Map<string, LastTime>, phone: Map<string, LastTime>, unsent: StoredWorkout[] = []): Map<string, LastTime> {
  const out = new Map(server);
  // An edit waiting on the phone took this exercise out of the workout the server's "last time" comes from: the server's
  // numbers are from a version that no longer exists on the phone, so they are not shown (an unknown is better than a wrong one).
  const waiting = new Set(unsent.filter((w) => w.phase === 'finished').map((w) => w.id));
  for (const [id, s] of server) if (s.workoutId && waiting.has(s.workoutId) && !phone.has(id)) out.delete(id);
  for (const [id, p] of phone) {
    const s = out.get(id);
    if (!s || p.at >= s.at) out.set(id, p);
  }
  return out;
}

const isWarm = (t: SetType) => t === 'warmup';

/**
 * The previous workout's set that belongs next to set `index`: the same position among warm-up sets (or among the other
 * sets). Past the last one, the last working set stands in for it. `null` = nothing to show.
 */
export function lastSetFor(last: LastTime | undefined, types: SetType[], index: number): LastSet | null {
  if (!last || last.sets.length === 0) return null;
  const warm = isWarm(types[index]);
  const k = types.slice(0, index).filter((t) => isWarm(t) === warm).length;
  const same = last.sets.filter((s) => isWarm(s.type) === warm);
  if (same[k]) return same[k];
  if (warm) return null;
  return same[same.length - 1] ?? null;
}
