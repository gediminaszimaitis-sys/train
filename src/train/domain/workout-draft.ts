import { newId } from './ids';
import { roundTo } from './numbers';
import { isWorkingSet, type SetResult, type SetType } from './metrics';

/** Values shown in grey until the set is ticked (SPEC: unfilled values become real only when ticked). */
export type SetHint = { weight: number | null; reps: number | null };

export type DraftSet = {
  id: string;
  type: SetType;
  weight: number | null;
  reps: number | null;
  /** Never carried over from the last workout: a set without RPE stays without RPE. */
  rpe: number | null;
  done: boolean;
  hint: SetHint;
  /** Reps the set had when its field was entered, so a ticked set gets that number back if the field is emptied. */
  lastReps: number | null;
};

export type DraftExercise = { key: string; exerciseId: string; sets: DraftSet[]; note: string };

export type Draft = {
  /** Identifies this workout, so per-workout UI state (like an open confirmation) never leaks into the next one. */
  id: string;
  name: string;
  routineId: string | null;
  startedAt: number;
  exercises: DraftExercise[];
  status: 'active' | 'finishing' | 'done';
  sessionRpe: number | null;
  note: string;
  endedAt: number | null;
};

/** Where the previous workout's numbers come from. */
export type LastTime = (exerciseId: string) => SetResult[];

/** Every workout, exercise and set id is a UUID made on the phone (never a counter that starts again after a reload). */
export const nextId = (_prefix?: string): string => newId();

/** Reps are a whole number from 1; anything else is unknown (null). */
export function validReps(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 1000 ? n : null;
}

const EMPTY_HINT: SetHint = { weight: null, reps: null };

function hintFor(last: SetResult[], index: number, previous?: DraftSet): SetHint {
  const work = last.filter(isWorkingSet);
  const fromLast = work[index] ?? work[work.length - 1];
  if (previous) {
    const w = previous.weight ?? previous.hint.weight;
    const r = previous.reps ?? previous.hint.reps;
    return { weight: w, reps: validReps(r) };
  }
  return fromLast ? { weight: fromLast.weight, reps: validReps(fromLast.reps) } : EMPTY_HINT;
}

function blankSet(hint: SetHint, type: SetType = 'normal'): DraftSet {
  return { id: nextId('s'), type, weight: null, reps: null, rpe: null, done: false, hint, lastReps: null };
}

export function buildExercise(exerciseId: string, setCount: number, lastTime: LastTime): DraftExercise {
  const last = lastTime(exerciseId);
  const sets: DraftSet[] = [];
  for (let i = 0; i < setCount; i++) sets.push(blankSet(hintFor(last, i)));
  return { key: nextId('e'), exerciseId, sets, note: '' };
}

export function createDraft(args: {
  name: string;
  routineId: string | null;
  items: { exerciseId: string; sets: number }[];
  startedAt: number;
  lastTime: LastTime;
}): Draft {
  return {
    id: nextId('w'),
    name: args.name,
    routineId: args.routineId,
    startedAt: args.startedAt,
    exercises: args.items.map((i) => buildExercise(i.exerciseId, i.sets, args.lastTime)),
    status: 'active',
    sessionRpe: null,
    note: '',
    endedAt: null,
  };
}

const mapExercise = (d: Draft, key: string, fn: (e: DraftExercise) => DraftExercise): Draft => ({
  ...d,
  exercises: d.exercises.map((e) => (e.key === key ? fn(e) : e)),
});

export function addExercise(d: Draft, exerciseId: string, lastTime: LastTime): Draft {
  return { ...d, exercises: [...d.exercises, buildExercise(exerciseId, 1, lastTime)] };
}

/**
 * Replacing an exercise (SPEC L6): ticked sets stay with the old exercise; the new one appears right
 * below it with the remaining sets. With no ticked sets the exercise is simply replaced in place.
 */
export function replaceExercise(d: Draft, key: string, exerciseId: string, lastTime: LastTime): Draft {
  const i = d.exercises.findIndex((e) => e.key === key);
  if (i < 0) return d;
  const old = d.exercises[i];
  const last = lastTime(exerciseId);
  const rehint = (sets: DraftSet[]): DraftSet[] =>
    sets.map((s, n) => (s.weight !== null || s.reps !== null ? s : { ...s, hint: hintFor(last, n) }));
  const kept = old.sets.filter((s) => s.done);
  const rest = old.sets.filter((s) => !s.done);
  if (kept.length === 0) {
    return { ...d, exercises: d.exercises.map((e) => (e.key === key ? { ...e, exerciseId, sets: rehint(e.sets) } : e)) };
  }
  const moved: DraftExercise = {
    key: nextId('e'),
    exerciseId,
    note: '',
    sets: rest.length > 0 ? rehint(rest) : [blankSet(hintFor(last, 0))],
  };
  const list = [...d.exercises];
  list[i] = { ...old, sets: kept };
  list.splice(i + 1, 0, moved);
  return { ...d, exercises: list };
}

export function moveExercise(d: Draft, key: string, dir: -1 | 1): Draft {
  const i = d.exercises.findIndex((e) => e.key === key);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= d.exercises.length) return d;
  const list = [...d.exercises];
  [list[i], list[j]] = [list[j], list[i]];
  return { ...d, exercises: list };
}

/** A new set copies the previous set's numbers, or the last workout's when it is the first. */
export function addSet(d: Draft, key: string, lastTime: LastTime): Draft {
  return mapExercise(d, key, (e) => {
    const prev = e.sets[e.sets.length - 1];
    const hint = hintFor(lastTime(e.exerciseId), e.sets.length, prev);
    return { ...e, sets: [...e.sets, blankSet(hint)] };
  });
}

/** Only a set that is not ticked can be removed, so a recorded set is never lost by accident. */
export function removeSet(d: Draft, key: string, setId: string): Draft {
  return mapExercise(d, key, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId || s.done) }));
}

export function updateSet(d: Draft, key: string, setId: string, patch: Partial<Pick<DraftSet, 'weight' | 'reps' | 'rpe' | 'type'>>): Draft {
  return mapExercise(d, key, (e) => ({
    ...e,
    sets: e.sets.map((s) => {
      if (s.id !== setId) return s;
      const next = { ...s, ...patch };
      if ('reps' in patch) {
        next.reps = validReps(patch.reps);
      }
      return next;
    }),
  }));
}

/** Called when the reps field is entered: remembers the value that was there before any editing. */
export function rememberReps(d: Draft, key: string, setId: string): Draft {
  return mapExercise(d, key, (e) => ({
    ...e,
    sets: e.sets.map((s) => (s.id === setId && validReps(s.reps) !== null ? { ...s, lastReps: s.reps } : s)),
  }));
}

/** Leaving the reps field: a ticked set must not stay ticked without reps, so the previous number returns. */
export function restoreReps(d: Draft, key: string, setId: string): Draft {
  return mapExercise(d, key, (e) => ({
    ...e,
    sets: e.sets.map((s) => (s.id === setId && s.done && validReps(s.reps) === null ? { ...s, reps: s.lastReps } : s)),
  }));
}

/** Ticking fills in the grey values. A set needs reps; weight may stay unknown (null). */
export function toggleSet(d: Draft, key: string, setId: string): { draft: Draft; ticked: boolean } {
  let ticked = false;
  const draft = mapExercise(d, key, (e) => ({
    ...e,
    sets: e.sets.map((s) => {
      if (s.id !== setId) return s;
      if (s.done) return { ...s, done: false };
      const reps = validReps(s.reps) ?? validReps(s.hint.reps);
      if (reps === null) return s;
      ticked = true;
      return { ...s, done: true, reps, lastReps: reps, weight: s.weight ?? s.hint.weight };
    }),
  }));
  return { draft, ticked };
}

export function setNote(d: Draft, key: string, note: string): Draft {
  return mapExercise(d, key, (e) => ({ ...e, note }));
}

export function stepWeight(s: DraftSet, step: number, dir: -1 | 1): number {
  const base = s.weight ?? s.hint.weight ?? 0;
  return Math.max(0, roundTo(base + dir * step));
}

export function stepReps(s: DraftSet, dir: -1 | 1): number {
  const base = validReps(s.reps) ?? validReps(s.hint.reps) ?? 0;
  return Math.min(1000, Math.max(1, base + dir));
}

/** Label in the set badge: working sets are numbered, others get a letter. */
export function setBadge(sets: DraftSet[], index: number): string {
  const s = sets[index];
  if (s.type === 'warmup') return 'A';
  if (s.type === 'drop') return 'D';
  if (s.type === 'failure') return 'N';
  return String(sets.slice(0, index + 1).filter((x) => x.type === 'normal').length);
}

export const doneSets = (e: DraftExercise): DraftSet[] => e.sets.filter((s) => s.done);

export function countUndone(d: Draft): number {
  return d.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
}

export function finishDraft(d: Draft, endedAt: number): Draft {
  return { ...d, status: 'done', endedAt };
}

export type DraftSummary = {
  exercises: number;
  workingSets: number;
  warmupSets: number;
  minutes: number | null;
};

export function summarize(d: Draft): DraftSummary {
  const done = d.exercises.flatMap(doneSets);
  const ms = d.endedAt === null ? null : d.endedAt - d.startedAt;
  const minutes = ms === null ? null : Math.round(ms / 60000);
  return {
    exercises: d.exercises.filter((e) => doneSets(e).length > 0).length,
    workingSets: done.filter(isWorkingSet).length,
    warmupSets: done.filter((s) => !isWorkingSet(s)).length,
    minutes,
  };
}
