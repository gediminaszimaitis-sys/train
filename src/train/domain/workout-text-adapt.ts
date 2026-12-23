import type { LastTime } from './last-times';
import type { ExerciseName, WorkoutDetail } from './history';
import { doneSetsOf, type StoredWorkout } from './workout-record';
import type { TextCardio, TextWorkout } from './workout-text';
import { trainLt as lt } from '../i18n/lt';

type Names = Map<string, ExerciseName>;
const nameOf = (names: Names, id: string, fallback?: string): string => names.get(id)?.name ?? fallback ?? lt.hist.unknownExercise;
const num = (v: number | string | null | undefined): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

/** A workout read from the server (history). */
export function textFromDetail(d: WorkoutDetail, names: Names): TextWorkout {
  return {
    name: d.name, startedAt: d.started_at, endedAt: d.ended_at, sessionRpe: d.session_rpe, note: d.note,
    exercises: d.exercises.map((e) => ({
      name: nameOf(names, e.exercise_id), loadKind: names.get(e.exercise_id)?.loadKind ?? 'external', pain: e.pain, note: e.note,
      sets: e.sets.map((s) => ({ type: s.set_type, weight: s.weight_kg, reps: s.reps, durationS: s.duration_s, rpe: s.rpe })),
    })),
    cardio: d.cardio.map((c): TextCardio => ({
      name: nameOf(names, c.exercise_id), nameEn: names.get(c.exercise_id)?.nameEn ?? null, type: c.type, durationS: c.duration_s, distanceM: num(c.distance_m),
      avgHr: c.avg_hr, maxHr: c.max_hr, rpe: num(c.rpe),
    })),
  };
}

/**
 * A workout finished on this phone. `last`: the previous workouts of each exercise; one that is this very workout (or newer
 * than its start) is not "last time".
 */
export function textFromRecord(w: StoredWorkout, names: Names, last: Map<string, LastTime>): TextWorkout {
  return {
    name: w.name || null, startedAt: w.startedAt, endedAt: w.endedAt, sessionRpe: w.sessionRpe, note: w.note || null,
    exercises: w.exercises.filter((e) => doneSetsOf(e).length > 0).map((e) => {
      const prev = last.get(e.exerciseId);
      const usable = prev && prev.workoutId !== w.id && prev.at < w.startedAt && prev.sets.length > 0 ? prev : null;
      return {
        name: e.name ?? nameOf(names, e.exerciseId), loadKind: e.loadKind, pain: e.pain, note: e.note || null,
        sets: doneSetsOf(e).map((s) => ({ type: s.type, weight: s.weight, reps: s.reps, durationS: s.durationS, rpe: s.rpe })),
        previous: usable ? { date: usable.localDate, sets: usable.sets } : null,
      };
    }),
    cardio: (w.cardio ?? []).map((c): TextCardio => ({
      name: nameOf(names, c.exercise_id), nameEn: names.get(c.exercise_id)?.nameEn ?? null, type: c.type, durationS: c.duration_s, distanceM: num(c.distance_m),
      avgHr: c.avg_hr, maxHr: c.max_hr, rpe: num(c.rpe),
    })),
  };
}
