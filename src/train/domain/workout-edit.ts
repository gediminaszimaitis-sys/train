import { roundTo } from './numbers';
import type { SetType } from './metrics';
import {
  canTick, newExercise, newSet, type ExerciseKind, type StoredExercise, type StoredSet, type StoredWorkout,
} from './workout-record';

/**
 * Every change the owner can make to the workout in progress, as a pure function of the stored record. Screens never
 * edit a record themselves: they hand one of these to `WorkoutSession.apply`, which keeps the changes in order.
 */

/** What an exercise is, as the exercise list says (id, name, kind, how its weight is read). */
export type ExerciseInfo = { id: string; name: string; kind: string; loadKind: string };

/** Cardio is recorded in its own form, not as sets. Anything unknown is treated as a strength exercise. */
export const isSetExercise = (kind: string): boolean => kind === 'strength' || kind === 'time';
export const kindOf = (kind: string): ExerciseKind => (kind === 'time' ? 'time' : 'strength');

export const exerciseFromInfo = (info: ExerciseInfo, sets: number): StoredExercise =>
  newExercise({ exerciseId: info.id, kind: kindOf(info.kind), loadKind: info.loadKind, sets, name: info.name });

const mapExercise = (w: StoredWorkout, id: string, fn: (e: StoredExercise) => StoredExercise): StoredWorkout => ({
  ...w, exercises: w.exercises.map((e) => (e.id === id ? fn(e) : e)),
});
const mapSet = (w: StoredWorkout, exId: string, setId: string, fn: (s: StoredSet) => StoredSet): StoredWorkout =>
  mapExercise(w, exId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? fn(s) : s)) }));

export const addExercise = (w: StoredWorkout, e: StoredExercise): StoredWorkout => ({ ...w, exercises: [...w.exercises, e] });
export const removeExercise = (w: StoredWorkout, id: string): StoredWorkout => ({ ...w, exercises: w.exercises.filter((e) => e.id !== id) });
export const doneCountOf = (e: StoredExercise): number => e.sets.filter((s) => s.done).length;

export const addSet = (w: StoredWorkout, exId: string): StoredWorkout => mapExercise(w, exId, (e) => ({ ...e, sets: [...e.sets, newSet()] }));

/** Only a set that is not ticked can be removed: a recorded set is never lost by accident. */
export const removeSet = (w: StoredWorkout, exId: string, setId: string): StoredWorkout =>
  mapExercise(w, exId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId || s.done) }));

export const setExerciseNote = (w: StoredWorkout, exId: string, note: string): StoredWorkout => mapExercise(w, exId, (e) => ({ ...e, note }));
export const setPain = (w: StoredWorkout, exId: string, pain: boolean): StoredWorkout => mapExercise(w, exId, (e) => ({ ...e, pain }));
export const setSessionRpe = (w: StoredWorkout, rpe: number | null): StoredWorkout => ({ ...w, sessionRpe: validRpe(rpe) });
export const setSessionNote = (w: StoredWorkout, note: string): StoredWorkout => ({ ...w, note });

const whole = (n: number | null | undefined, max: number): number | null =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
const kg = (n: number | null | undefined): number | null => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1000 ? roundTo(n) : null);
export const validRpe = (n: number | null | undefined): number | null =>
  typeof n === 'number' && n >= 1 && n <= 10 && Math.round(n * 2) === n * 2 ? n : null;

export type SetPatch = Partial<Pick<StoredSet, 'weight' | 'reps' | 'durationS' | 'rpe' | 'type'>>;

/**
 * Changes the numbers of a set. Unknown stays `null` (never 0). A ticked set must keep the number it needs (reps, or
 * seconds for a time exercise): emptying that field is ignored, so a ticked set never loses what makes it a set.
 */
export function patchSet(w: StoredWorkout, exId: string, setId: string, patch: SetPatch): StoredWorkout {
  const kind = w.exercises.find((e) => e.id === exId)?.kind;
  return mapSet(w, exId, setId, (s) => {
    const next: StoredSet = { ...s };
    if ('weight' in patch) next.weight = kg(patch.weight);
    if ('reps' in patch) next.reps = whole(patch.reps, 1000);
    if ('durationS' in patch) next.durationS = whole(patch.durationS, 36_000);
    if ('rpe' in patch) next.rpe = validRpe(patch.rpe);
    if ('type' in patch && patch.type) next.type = patch.type as SetType;
    if (s.done && kind && !canTick(next, kind)) {
      next.reps = s.reps;
      next.durationS = s.durationS;
    }
    return next;
  });
}

export type Hint = { weight: number | null; reps: number | null; durationS: number | null };

/**
 * Ticking makes the grey values real (weight, reps or seconds). The set needs its number (reps / seconds) from the
 * field or the grey value, otherwise nothing happens. RPE is never filled in.
 */
export function tickSet(w: StoredWorkout, exId: string, setId: string, now: Date, hint: Hint | null): StoredWorkout {
  const e = w.exercises.find((x) => x.id === exId);
  if (!e) return w;
  return mapSet(w, exId, setId, (s) => {
    if (s.done) return s;
    const next: StoredSet = {
      ...s,
      weight: s.weight ?? (e.kind === 'time' ? null : hint?.weight ?? null),
      reps: e.kind === 'time' ? null : whole(s.reps ?? hint?.reps, 1000),
      durationS: e.kind === 'time' ? whole(s.durationS ?? hint?.durationS, 36_000) : null,
    };
    if (!canTick(next, e.kind)) return s;
    return { ...next, done: true, completedAt: now.toISOString() };
  });
}

export const untickSet = (w: StoredWorkout, exId: string, setId: string): StoredWorkout =>
  mapSet(w, exId, setId, (s) => (s.done ? { ...s, done: false, completedAt: null } : s));
