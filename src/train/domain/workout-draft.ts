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
};

export type DraftExercise = { key: string; exerciseId: string; sets: DraftSet[]; note: string };

export type Draft = {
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

let seq = 0;
export const nextId = (prefix: string): string => `${prefix}${++seq}`;

const EMPTY_HINT: SetHint = { weight: null, reps: null };

function hintFor(last: SetResult[], index: number, previous?: DraftSet): SetHint {
  const work = last.filter(isWorkingSet);
  const fromLast = work[index] ?? work[work.length - 1];
  if (previous) {
    const w = previous.weight ?? previous.hint.weight;
    const r = previous.reps ?? previous.hint.reps;
    return { weight: w, reps: r };
  }
  return fromLast ? { weight: fromLast.weight, reps: fromLast.reps } : EMPTY_HINT;
}

function blankSet(hint: SetHint, type: SetType = 'normal'): DraftSet {
  return { id: nextId('s'), type, weight: null, reps: null, rpe: null, done: false, hint };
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

/** Replaces the exercise but keeps every entered set. Unfilled sets get the new exercise's hints. */
export function replaceExercise(d: Draft, key: string, exerciseId: string, lastTime: LastTime): Draft {
  const last = lastTime(exerciseId);
  return mapExercise(d, key, (e) => ({
    ...e,
    exerciseId,
    sets: e.sets.map((s, i) => (s.done || s.weight !== null || s.reps !== null ? s : { ...s, hint: hintFor(last, i) })),
  }));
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
  return mapExercise(d, key, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }));
}

/** Ticking fills in the grey values. A set needs reps; weight may stay unknown (null). */
export function toggleSet(d: Draft, key: string, setId: string): { draft: Draft; ticked: boolean } {
  let ticked = false;
  const draft = mapExercise(d, key, (e) => ({
    ...e,
    sets: e.sets.map((s) => {
      if (s.id !== setId) return s;
      if (s.done) return { ...s, done: false };
      const reps = s.reps ?? s.hint.reps;
      if (reps === null) return s;
      ticked = true;
      return { ...s, done: true, reps, weight: s.weight ?? s.hint.weight };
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
  const base = s.reps ?? s.hint.reps ?? 0;
  return Math.min(1000, Math.max(0, base + dir));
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
