import { roundTo } from './numbers';
import type { SetType } from './metrics';
import { newId } from './ids';
import {
  canTick, CARDIO_FORMAT, newCardioCard, newExercise, newSet, RECORD_FORMAT, type ExerciseKind, type NewExercise, type StoredCardioCard, type StoredExercise, type StoredSet, type StoredWorkout,
} from './workout-record';
import { CARDIO_TYPES, readForm, type CardioField, type CardioForm } from './cardio';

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
export const removeExercise = (w: StoredWorkout, id: string): StoredWorkout => ({ ...w, exercises: normalizeGroups(w.exercises.filter((e) => e.id !== id)) });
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


// ---------------------------------------------------------------- sets of a new exercise

export const DEFAULT_NEW_SETS = 3;
/** A new exercise starts with as many sets as the owner did last time (1–12); with no history, three. */
export const setsLikeLast = (lastSets: number | null | undefined): number =>
  typeof lastSets === 'number' && Number.isInteger(lastSets) && lastSets >= 1 ? Math.min(lastSets, 12) : DEFAULT_NEW_SETS;

// ---------------------------------------------------------------- changing an exercise (L6)

/**
 * Swaps an exercise for another one in the middle of a workout. Ticked sets stay with the old exercise (they were done
 * on it). The sets not ticked yet move to the new exercise with NEW ids and empty numbers (the grey numbers come from the
 * new exercise's last time). The new exercise always takes the old one's superset. If nothing was ticked, the old exercise is simply replaced in the same place. If there are no
 * unticked sets, the new exercise gets `fallbackSets`.
 */
export function replaceExercise(w: StoredWorkout, exId: string, info: ExerciseInfo, fallbackSets: number): StoredWorkout {
  const i = w.exercises.findIndex((e) => e.id === exId);
  if (i < 0 || info.id === w.exercises[i].exerciseId) return w;
  const old = w.exercises[i];
  const kept = old.sets.filter((s) => s.done);
  const moving = old.sets.filter((s) => !s.done);
  const fresh = exerciseFromInfo(info, 0);
  const types: SetType[] = moving.length > 0 ? moving.map((s) => s.type) : Array.from({ length: fallbackSets }, () => 'normal' as SetType);
  fresh.sets = types.map((t) => newSet(t));
  fresh.id = newId();
  fresh.note = '';
  if (kept.length === 0) {
    // nothing was done on the old one: the new exercise takes its place (and its superset)
    fresh.supersetGroup = old.supersetGroup;
    const list = [...w.exercises];
    list[i] = fresh;
    return { ...w, exercises: normalizeGroups(list) };
  }
  // the old exercise stays (it has ticked sets) and the new one sits right after it, in the same superset, so the group stays whole
  fresh.supersetGroup = old.supersetGroup;
  const list = [...w.exercises];
  list[i] = { ...old, sets: kept };
  list.splice(i + 1, 0, fresh);
  return { ...w, exercises: normalizeGroups(list) };
}

/** The exercise the owner made, with its definition kept in the workout so it is sent with it. */
export const withNewExercise = (w: StoredWorkout, def: NewExercise): StoredWorkout =>
  (w.newExercises ?? []).some((x) => x.id === def.id) ? w : { ...w, newExercises: [...(w.newExercises ?? []), def] };

export function addNewExercise(w: StoredWorkout, def: NewExercise, sets: number): StoredWorkout {
  return addExercise(withNewExercise(w, def), exerciseFromInfo({ id: def.id, name: def.name, kind: def.kind, loadKind: def.loadKind }, sets));
}

/** The definitions of own exercises that a workout uses (only those it needs are sent with it). */
export const usedNewExercises = (w: StoredWorkout): NewExercise[] => {
  const used = new Set(w.exercises.map((e) => e.exerciseId));
  return (w.newExercises ?? []).filter((x) => used.has(x.id));
};

// ---------------------------------------------------------------- order and supersets

/** Groups are always made of neighbours; a group of one is no group. Numbers are kept 1, 2, 3… in order of appearance. */
export function normalizeGroups(list: StoredExercise[]): StoredExercise[] {
  const count = new Map<number, number>();
  for (const e of list) if (e.supersetGroup !== null) count.set(e.supersetGroup, (count.get(e.supersetGroup) ?? 0) + 1);
  const renumber = new Map<number, number>();
  return list.map((e) => {
    if (e.supersetGroup === null || (count.get(e.supersetGroup) ?? 0) < 2) return e.supersetGroup === null ? e : { ...e, supersetGroup: null };
    if (!renumber.has(e.supersetGroup)) renumber.set(e.supersetGroup, renumber.size + 1);
    const g = renumber.get(e.supersetGroup)!;
    return g === e.supersetGroup ? e : { ...e, supersetGroup: g };
  });
}

/** Neighbouring exercises of one superset are one block; every other exercise is a block of its own. */
function blocksOf(list: StoredExercise[]): StoredExercise[][] {
  const out: StoredExercise[][] = [];
  for (const e of list) {
    const last = out[out.length - 1];
    if (last && e.supersetGroup !== null && last[0].supersetGroup === e.supersetGroup) last.push(e);
    else out.push([e]);
  }
  return out;
}

export function canMove(w: StoredWorkout, exId: string, dir: 'up' | 'down'): boolean {
  const i = w.exercises.findIndex((e) => e.id === exId);
  return i >= 0 && w.exercises[dir === 'up' ? i - 1 : i + 1] !== undefined;
}

/**
 * One step up or down. Inside a superset the exercise changes places with its neighbour in the group; at the edge of a
 * superset (or outside one) the exercise, or the whole superset, steps over the neighbouring block, so a superset is never torn apart.
 */
export function moveExercise(w: StoredWorkout, exId: string, dir: 'up' | 'down'): StoredWorkout {
  const i = w.exercises.findIndex((e) => e.id === exId);
  if (i < 0) return w;
  const e = w.exercises[i];
  const step = dir === 'up' ? -1 : 1;
  const nb = w.exercises[i + step];
  if (!nb) return w;
  if (e.supersetGroup !== null && nb.supersetGroup === e.supersetGroup) {
    const list = [...w.exercises];
    [list[i], list[i + step]] = [list[i + step], list[i]];
    return { ...w, exercises: list };
  }
  const blocks = blocksOf(w.exercises);
  const bi = blocks.findIndex((b) => b.some((x) => x.id === exId));
  const target = bi + step;
  if (target < 0 || target >= blocks.length) return w;
  [blocks[bi], blocks[target]] = [blocks[target], blocks[bi]];
  return { ...w, exercises: blocks.flat() };
}

/** Puts the exercise and the one right below it in one superset (joining their groups when either has one). */
export function joinSuperset(w: StoredWorkout, exId: string): StoredWorkout {
  const i = w.exercises.findIndex((e) => e.id === exId);
  const next = w.exercises[i + 1];
  if (i < 0 || !next) return w;
  const a = w.exercises[i];
  if (a.supersetGroup !== null && a.supersetGroup === next.supersetGroup) return w;
  const free = Math.max(0, ...w.exercises.map((e) => e.supersetGroup ?? 0)) + 1;
  const group = a.supersetGroup ?? next.supersetGroup ?? free;
  const merge = new Set([a.supersetGroup, next.supersetGroup].filter((g): g is number => g !== null));
  const list = w.exercises.map((e, k) => (k === i || k === i + 1 || (e.supersetGroup !== null && merge.has(e.supersetGroup)) ? { ...e, supersetGroup: group } : e));
  return { ...w, exercises: normalizeGroups(list) };
}

/** Takes one exercise out of its superset. From the middle of a group, the group splits in two around it. */
export function splitSuperset(w: StoredWorkout, exId: string): StoredWorkout {
  const i = w.exercises.findIndex((e) => e.id === exId);
  const g = i < 0 ? null : w.exercises[i].supersetGroup;
  if (g === null) return w;
  const free = Math.max(0, ...w.exercises.map((e) => e.supersetGroup ?? 0)) + 1;
  const list = w.exercises.map((e, k) => {
    if (k === i) return { ...e, supersetGroup: null };
    if (k > i && e.supersetGroup === g) return { ...e, supersetGroup: free };
    return e;
  });
  return { ...w, exercises: normalizeGroups(list) };
}

/** Is this the last exercise of its superset (or not in one)? The rest after a round of a superset starts only then. */
export function endsSupersetRound(w: StoredWorkout, exId: string): boolean {
  const i = w.exercises.findIndex((e) => e.id === exId);
  if (i < 0) return true;
  const g = w.exercises[i].supersetGroup;
  return g === null || w.exercises[i + 1]?.supersetGroup !== g;
}

// ---------------------------------------------------------------- editing a finished workout (L9)

export const setWorkoutName = (w: StoredWorkout, name: string): StoredWorkout => ({ ...w, name });

/** Date and time of a finished workout. The caller checks that the end is not before the start (`validateEdit`). */
export const setWorkoutTimes = (w: StoredWorkout, startedAt: string, endedAt: string): StoredWorkout => ({ ...w, startedAt, endedAt });

/** Takes a set out of a finished workout, ticked or not (the owner confirmed it). */
export const removeSetForce = (w: StoredWorkout, exId: string, setId: string): StoredWorkout =>
  mapExercise(w, exId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));

export type SwapResult =
  | { ok: true; next: StoredWorkout; weightsCleared: boolean }
  /** A strength exercise cannot become a time exercise (or the other way): the sets would lose the number that makes them sets. */
  | { ok: false; reason: 'kind' };

/**
 * Changes which exercise a recorded exercise was. The sets stay (same ids), so nothing is lost. When the new exercise reads
 * its weight differently (barbell / one hand / body weight / assisted), the weights are NOT converted and not kept as if
 * they meant the same: they become unknown (`null`), so they can never be mixed into another exercise's load or record.
 */
export function swapExerciseInEdit(w: StoredWorkout, exId: string, info: ExerciseInfo): SwapResult {
  const e = w.exercises.find((x) => x.id === exId);
  if (!e) return { ok: true, next: w, weightsCleared: false };
  if (info.id === e.exerciseId) return { ok: true, next: w, weightsCleared: false };
  if (kindOf(info.kind) !== e.kind) return { ok: false, reason: 'kind' };
  const sameLoad = info.loadKind === e.loadKind;
  const hadWeights = e.sets.some((s) => s.weight !== null);
  const next = mapExercise(w, exId, (x) => ({
    ...x, exerciseId: info.id, loadKind: info.loadKind, name: info.name,
    sets: sameLoad ? x.sets : x.sets.map((s) => ({ ...s, weight: null })),
  }));
  return { ok: true, next, weightsCleared: !sameLoad && hadWeights };
}


// ---------------------------------------------------------------- cardio cards (a workout holds cardio next to the sets)

const mapCard = (w: StoredWorkout, id: string, fn: (c: StoredCardioCard) => StoredCardioCard): StoredWorkout => ({
  ...w, cardioCards: (w.cardioCards ?? []).map((c) => (c.id === id ? fn(c) : c)),
});

/** A new cardio card. The workout is written as format 2 from now on (see CARDIO_FORMAT). */
export const addCardioCard = (w: StoredWorkout, exerciseId: string, name?: string): StoredWorkout => ({
  ...w, format: CARDIO_FORMAT, cardioCards: [...(w.cardioCards ?? []), newCardioCard(exerciseId, name)],
});

export type CardioPatch = Partial<Pick<StoredCardioCard, 'duration' | 'distanceKm' | 'avgHr' | 'maxHr' | 'rpe' | 'type'>>;

/** What was typed is kept as typed. A ticked card is locked: it is untied ("Keisti") first, so a recorded value is never changed by accident. */
export function patchCardioCard(w: StoredWorkout, id: string, patch: CardioPatch): StoredWorkout {
  return mapCard(w, id, (c) => {
    if (c.done) return c;
    const type = 'type' in patch ? (patch.type && (CARDIO_TYPES as readonly string[]).includes(patch.type) ? patch.type : null) : c.type;
    return { ...c, ...patch, type };
  });
}

const formOfCard = (c: StoredCardioCard): CardioForm => ({
  exerciseId: c.exerciseId, type: (CARDIO_TYPES.find((t) => t === c.type) ?? null), duration: c.duration, distanceKm: c.distanceKm, avgHr: c.avgHr, maxHr: c.maxHr, rpe: c.rpe,
});

/** The rules of the cardio form (C1) applied to the card: at least one number, a valid duration, heart rate 30-250, maximum not below the average, RPE 1-10 in halves. */
export const checkCardioCard = (c: StoredCardioCard) => readForm(formOfCard(c));
export type CardioErrors = Partial<Record<CardioField, 'required' | 'invalid' | 'max_below_avg'>>;

/** Ticks the card when its numbers are fine; otherwise nothing changes (the screen shows what is wrong, see `checkCardioCard`). */
export function tickCardioCard(w: StoredWorkout, id: string, now: Date): StoredWorkout {
  const c = (w.cardioCards ?? []).find((x) => x.id === id);
  if (!c || c.done) return w;
  const r = checkCardioCard(c);
  if (!r.ok) return w;
  const v = r.values;
  return mapCard(w, id, (x) => ({
    ...x, done: true, completedAt: now.toISOString(),
    values: { type: v.type, durationS: v.duration_s, distanceM: v.distance_m, avgHr: v.avg_hr, maxHr: v.max_hr, rpe: v.rpe },
  }));
}

export const untickCardioCard = (w: StoredWorkout, id: string): StoredWorkout => mapCard(w, id, (c) => (c.done ? { ...c, done: false, completedAt: null, values: null } : c));

/** Only a card that is not ticked can be removed: a recorded one is never lost by accident. */
export function removeCardioCard(w: StoredWorkout, id: string): StoredWorkout {
  const cards = (w.cardioCards ?? []).filter((c) => c.id !== id || c.done);
  const { cardioCards: _old, ...rest } = w;
  return cards.length > 0 ? { ...rest, cardioCards: cards } : { ...rest, format: RECORD_FORMAT };
}

const hasTyped = (c: StoredCardioCard): boolean => [c.duration, c.distanceKm, c.avgHr, c.maxHr, c.rpe].some((t) => t.trim() !== '');

/** Cards that will NOT be recorded when the workout is finished now: not ticked. `typed`: the owner had entered numbers in them. */
export const unrecordedCards = (w: StoredWorkout): { id: string; exerciseId: string; name?: string; typed: boolean }[] =>
  (w.cardioCards ?? []).filter((c) => !c.done).map((c) => ({ id: c.id, exerciseId: c.exerciseId, name: c.name, typed: hasTyped(c) }));
