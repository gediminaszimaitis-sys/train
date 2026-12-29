/** Routines (K4): what is on the server, the editor's draft, and the saving rules. Pure: no React, no Supabase. */
import type { ExerciseName, NameIndex, WorkoutDetail } from './history';
import { newId } from './ids';

export const MAX_SETS = 50;
/** What the first tap on "+" gives to an exercise whose set count is not known. */
export const FIRST_SETS = 3;

export type RoutineExerciseRow = {
  id: string;
  routine_id: string;
  exercise_id: string;
  position: number;
  sets: number | null;
  superset_group: number | null;
  note: string | null;
  created_at?: string;
};
export type RoutineRow = {
  id: string;
  name: string;
  position: number;
  archived_at: string | null;
  revision: number;
  last_change_id: string | null;
  updated_at: string;
  created_at?: string;
};
export type Routine = RoutineRow & { exercises: RoutineExerciseRow[] };

/** Puts the exercises under their routines, in the stored order (position, then creation, then id). */
export function assembleRoutines(routines: RoutineRow[], exercises: RoutineExerciseRow[]): Routine[] {
  const by = new Map<string, RoutineExerciseRow[]>();
  for (const e of exercises) by.set(e.routine_id, [...(by.get(e.routine_id) ?? []), e]);
  const cmp = (a: { position: number; created_at?: string; id: string }, b: typeof a) =>
    a.position - b.position || (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id);
  return routines.slice().sort(cmp).map((r) => ({ ...r, exercises: (by.get(r.id) ?? []).slice().sort(cmp) }));
}

export const activeRoutines = (all: Routine[]): Routine[] => all.filter((r) => r.archived_at === null);
export const archivedRoutines = (all: Routine[]): Routine[] => all.filter((r) => r.archived_at !== null);

// ------------------------------------------------------------------------------------------------ the draft

export type DraftExercise = { id: string; exerciseId: string; sets: number | null; supersetGroup: number | null; note: string | null };

/**
 * What the owner edits. `baseRevision` is the revision the draft was made from (null: a new routine).
 * `pending` is a send whose answer was lost: it is sent again as it was (same change_id), so the server answers
 * "duplicate" instead of seeing a second, conflicting change.
 */
export type RoutineDraft = {
  id: string;
  name: string;
  position: number;
  exercises: DraftExercise[];
  baseRevision: number | null;
  changeId: string;
  pending: SavePayload | null;
};

export type SavePayload = {
  change_id: string;
  base_revision: number | null;
  routine: { id: string; name: string; position: number };
  exercises: { id: string; exercise_id: string; position: number; sets: number | null; superset_group: number | null; note: string | null }[];
};

export function draftOf(r: Routine): RoutineDraft {
  return {
    id: r.id, name: r.name, position: r.position, baseRevision: r.revision, changeId: newId(), pending: null,
    exercises: r.exercises.map((e) => ({ id: e.id, exerciseId: e.exercise_id, sets: e.sets, supersetGroup: e.superset_group, note: e.note })),
  };
}

export function emptyDraft(position: number): RoutineDraft {
  return { id: newId(), name: '', position, exercises: [], baseRevision: null, changeId: newId(), pending: null };
}

export const newExercise = (exerciseId: string): DraftExercise => ({ id: newId(), exerciseId, sets: null, supersetGroup: null, note: null });

export function toPayload(d: RoutineDraft): SavePayload {
  return {
    change_id: d.changeId,
    base_revision: d.baseRevision,
    routine: { id: d.id, name: d.name.trim(), position: d.position },
    exercises: d.exercises.map((e, i) => ({ id: e.id, exercise_id: e.exerciseId, position: i, sets: e.sets, superset_group: e.supersetGroup, note: e.note })),
  };
}

/** The content of a save, without the revision bookkeeping: do two saves say the same thing? */
export const sameContent = (a: SavePayload, b: SavePayload): boolean =>
  JSON.stringify([a.routine, a.exercises]) === JSON.stringify([b.routine, b.exercises]);

/** Is the draft different from the routine it was made from? A new routine is changed as soon as it has a name or an exercise. */
export function isChanged(d: RoutineDraft, saved: Routine | null): boolean {
  if (!saved) return d.name.trim() !== '' || d.exercises.length > 0;
  return !sameContent(toPayload(d), toPayload(draftOf(saved)));
}

export type DraftProblem = 'name' | null;
export const problemOf = (d: RoutineDraft): DraftProblem => (d.name.trim() === '' ? 'name' : null);

export function moveExercise(d: RoutineDraft, index: number, dir: -1 | 1): RoutineDraft {
  const to = index + dir;
  if (to < 0 || to >= d.exercises.length) return d;
  const list = d.exercises.slice();
  [list[index], list[to]] = [list[to], list[index]];
  return { ...d, exercises: list };
}

export function changeSets(d: RoutineDraft, index: number, delta: -1 | 1): RoutineDraft {
  const cur = d.exercises[index]?.sets ?? null;
  const next = cur === null ? (delta === 1 ? FIRST_SETS : null) : Math.min(MAX_SETS, cur + delta);
  const sets = next === null || next < 1 ? null : next;
  return { ...d, exercises: d.exercises.map((e, i) => (i === index ? { ...e, sets } : e)) };
}

export const removeExercise = (d: RoutineDraft, index: number): RoutineDraft => ({ ...d, exercises: d.exercises.filter((_, i) => i !== index) });
export const addExercise = (d: RoutineDraft, exerciseId: string): RoutineDraft => ({ ...d, exercises: [...d.exercises, newExercise(exerciseId)] });

// ------------------------------------------------------------------------------------------------ from a done workout

export type FromWorkout = {
  draft: RoutineDraft;
  /** Exercises that had only warm-up sets: their set count is left empty (not 0). */
  warmupOnly: string[];
};

/**
 * A routine from a done workout: the same exercises in the same order with their supersets, and the number of working
 * (not warm-up) sets. Cardio of the workout comes after them, once per record, without a set count. Weights are not copied.
 * The name is the workout's, to be changed before saving.
 */
export function routineFromWorkout(w: WorkoutDetail, names: NameIndex, position: number): FromWorkout {
  const warmupOnly: string[] = [];
  const exercises: DraftExercise[] = w.exercises.map((e) => {
    const working = e.sets.filter((s) => s.set_type !== 'warmup').length;
    if (working === 0) warmupOnly.push(names.get(e.exercise_id)?.name ?? '');
    return { id: newId(), exerciseId: e.exercise_id, sets: working === 0 ? null : Math.min(MAX_SETS, working), supersetGroup: e.superset_group, note: null };
  });
  const cardio: DraftExercise[] = w.cardio.map((c) => ({ id: newId(), exerciseId: c.exercise_id, sets: null, supersetGroup: null, note: null }));
  const draft: RoutineDraft = { ...emptyDraft(position), name: w.name?.trim() || '', exercises: [...exercises, ...cardio] };
  return { draft, warmupOnly };
}

// ------------------------------------------------------------------------------------------------ picking an exercise

/** A routine may hold any exercise, cardio included (cardio without a set count). */
export function exerciseOptions(names: NameIndex): ExerciseName[] {
  return [...names.values()].sort((a, b) => a.name.localeCompare(b.name, 'lt'));
}

/** Cardio has no sets: a routine row of it shows the "Kardio" tag instead of a set count. */
export const isCardioRow = (names: NameIndex, exerciseId: string): boolean => names.get(exerciseId)?.kind === 'cardio';
