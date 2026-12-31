/**
 * Exercise progress (SPEC T1) and sets per muscle per week (SPEC T2). Pure: no React, no Supabase, no clock.
 *
 * What counts is decided here and nowhere else:
 *  - records and the e1RM: normal and to-failure sets with a known weight and 1-15 known reps. Not warm-ups, not drop sets,
 *    not sets with an unknown value (an unknown is never 0), not more than 15 reps;
 *  - assisted weight is help, not load: it has no e1RM, and less help is better;
 *  - weights of different exercises are never compared or added (every number here belongs to one exercise id);
 *  - muscle sets: every set that is not a warm-up and has known reps or a known time.
 * Deleted workouts never get here: the loader reads the live views and `overlayProgress` drops what waits to be deleted.
 */
import { pendingDeletes, type QueueDoc } from './change-queue';
import { e1rm, isRecordSet, weekStartOf, type SetType } from './metrics';
import { roundTo } from './numbers';
import { localDateOf } from './vilnius-time';
import { doneSetsOf, type StoredWorkout } from './workout-record';

/** Every number the rules use, in one place (rules version v1), so it can be set differently later. */
export const PROGRESS_RULES = {
  version: 'v1',
  /** The estimate is not made above this many reps. */
  e1rmMaxReps: 15,
  /** Above this many reps the estimate is shown as less exact (SPEC). */
  e1rmLowAccuracyAbove: 12,
  /** Weeks in the muscle table, the current one included. */
  weeksShown: 8,
  /** "Lagging": the weeks that make the owner's own average ... */
  laggingBaselineWeeks: 4,
  /** ... the last full week is below this share of that average ... */
  laggingBelowShare: 0.5,
  /** ... and the average is at least this many sets (a muscle that is trained rarely is not "lagging"). */
  laggingMinBaseline: 4,
} as const;

export type ProgressSet = { type: SetType; weight: number | null; reps: number | null; durationS: number | null; rpe: number | null };
export type ProgressExercise = { exerciseId: string; kind: 'strength' | 'time'; loadKind: string; sets: ProgressSet[]; /** Pain was marked for this exercise in that workout. Only the suggestion reads can say so; elsewhere it is left out. */ pain?: boolean };
/** One finished workout as the progress sees it. `localDate` is the Europe/Vilnius day; the week of a workout is the week of its start. */
export type ProgressWorkout = { id: string; localDate: string; startedAt: string; /** The workout's name (the exercise card's history lists it); older callers and copies have none. */ name?: string | null; exercises: ProgressExercise[] };

/** What the progress of an exercise is measured by. `null`: nothing to measure (no load). */
export type Metric = 'e1rm' | 'reps' | 'assist' | 'duration';
export const metricOf = (kind: string, loadKind: string): Metric | null => {
  if (kind === 'time') return 'duration';
  if (loadKind === 'external' || loadKind === 'per_hand') return 'e1rm';
  if (loadKind === 'bodyweight') return 'reps';
  if (loadKind === 'assisted') return 'assist';
  return null;
};

export type SetRef = { weight: number | null; reps: number | null; rpe: number | null };
/** The numbers of one exercise in one workout. Fields that do not apply to the exercise, or are unknown, are null. */
export type SessionPoint = {
  workoutId: string;
  localDate: string;
  startedAt: string;
  /** The value the progress follows (the one `metric` names). */
  value: number;
  /** e1RM: the set it comes from. */
  best: SetRef | null;
  /** e1RM above 12 reps: shown as less exact. */
  lowAccuracy: boolean;
  /** The heaviest counted set (e1RM exercises) or the most added weight (body weight). */
  heaviest: SetRef | null;
  /** Better than every earlier workout (the first workout is the start, not a record). */
  isRecord: boolean;
};
export type ExerciseProgress = {
  exerciseId: string;
  kind: 'strength' | 'time';
  loadKind: string;
  metric: Metric;
  /** Oldest first. */
  points: SessionPoint[];
  /** The point with the best value (the earliest one if equal). */
  best: SessionPoint;
  latest: SessionPoint;
};

const better = (metric: Metric, a: number, b: number): boolean => (metric === 'assist' ? a < b : a > b);

type Counted = { value: number; best: SetRef | null; lowAccuracy: boolean; heaviest: SetRef | null };

/** The value of one workout's sets of one exercise, or null when no set counts. */
function countSets(metric: Metric, sets: ProgressSet[]): Counted | null {
  const ref = (s: ProgressSet): SetRef => ({ weight: s.weight, reps: s.reps, rpe: s.rpe });
  const live = sets.filter(isRecordSet);
  if (metric === 'e1rm') {
    let best: { v: number; s: ProgressSet } | null = null;
    let heaviest: ProgressSet | null = null;
    for (const s of live) {
      const v = e1rm(s.weight, s.reps);
      if (v === null) continue;
      // equal estimates: the heavier set is the better one
      if (!best || v > best.v || (v === best.v && (s.weight ?? 0) > (best.s.weight ?? 0))) best = { v, s };
      if (!heaviest || (s.weight ?? 0) > (heaviest.weight ?? 0)) heaviest = s;
    }
    if (!best) return null;
    return { value: best.v, best: ref(best.s), lowAccuracy: (best.s.reps ?? 0) > PROGRESS_RULES.e1rmLowAccuracyAbove, heaviest: heaviest ? ref(heaviest) : null };
  }
  if (metric === 'duration') {
    let top: number | null = null;
    for (const s of live) if (s.durationS !== null && s.durationS > 0 && (top === null || s.durationS > top)) top = s.durationS;
    return top === null ? null : { value: top, best: null, lowAccuracy: false, heaviest: null };
  }
  const repSets = live.filter((s) => s.reps !== null && s.reps >= 1);
  if (repSets.length === 0) return null;
  if (metric === 'reps') {
    let top = repSets[0];
    for (const s of repSets) if ((s.reps ?? 0) > (top.reps ?? 0)) top = s;
    let added: ProgressSet | null = null;
    for (const s of repSets) if (s.weight !== null && s.weight > 0 && (!added || s.weight > (added.weight ?? 0))) added = s;
    return { value: top.reps as number, best: ref(top), lowAccuracy: false, heaviest: added ? ref(added) : null };
  }
  // assisted: the least help of a set that has a known help; an unknown help is not "no help"
  let least: ProgressSet | null = null;
  for (const s of repSets) if (s.weight !== null && s.weight >= 0 && (!least || s.weight < (least.weight ?? 0))) least = s;
  return least ? { value: least.weight as number, best: ref(least), lowAccuracy: false, heaviest: null } : null;
}

/** The progress of every exercise that has at least one counted set. Several entries of one exercise in a workout are one point. */
export function exerciseProgress(workouts: ProgressWorkout[]): Map<string, ExerciseProgress> {
  const sorted = [...workouts].sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : a.id < b.id ? -1 : 1));
  const byExercise = new Map<string, { kind: 'strength' | 'time'; loadKind: string; perWorkout: { w: ProgressWorkout; sets: ProgressSet[] }[] }>();
  for (const w of sorted) {
    const here = new Map<string, ProgressSet[]>();
    for (const e of w.exercises) {
      if (!byExercise.has(e.exerciseId)) byExercise.set(e.exerciseId, { kind: e.kind, loadKind: e.loadKind, perWorkout: [] });
      const g = byExercise.get(e.exerciseId)!;
      g.kind = e.kind;
      g.loadKind = e.loadKind;
      const list = here.get(e.exerciseId) ?? [];
      list.push(...e.sets);
      here.set(e.exerciseId, list);
    }
    for (const [id, sets] of here) byExercise.get(id)!.perWorkout.push({ w, sets });
  }
  const out = new Map<string, ExerciseProgress>();
  for (const [exerciseId, g] of byExercise) {
    const metric = metricOf(g.kind, g.loadKind);
    if (!metric) continue;
    const points: SessionPoint[] = [];
    let bestSoFar: number | null = null;
    for (const { w, sets } of g.perWorkout) {
      const c = countSets(metric, sets);
      if (!c) continue;
      const isRecord = bestSoFar !== null && better(metric, c.value, bestSoFar);
      if (bestSoFar === null || better(metric, c.value, bestSoFar)) bestSoFar = c.value;
      points.push({ workoutId: w.id, localDate: w.localDate, startedAt: w.startedAt, ...c, isRecord });
    }
    if (points.length === 0) continue;
    let best = points[0];
    for (const p of points) if (better(metric, p.value, best.value)) best = p;
    out.set(exerciseId, { exerciseId, kind: g.kind, loadKind: g.loadKind, metric, points, best, latest: points[points.length - 1] });
  }
  return out;
}

// ---- sets per muscle per week ---------------------------------------------------------------------------------------

/** The muscles of an exercise: share 1 = main, 0.5 = helps. `guessed`: the split was made by a guess (the catalogue's `needs_review`). */
export type MuscleShares = { shares: [string, number][]; guessed: boolean };
export type MuscleStatus = 'lagging' | 'ok' | 'unknown';
export type MuscleRow = {
  muscle: string;
  /** Sets per week, oldest first; the last is the current week so far. */
  weeks: number[];
  /** The owner's average of the baseline weeks; null when the history does not reach that far. */
  baseline: number | null;
  status: MuscleStatus;
  /** Some of the sets come from an exercise whose muscle split is a guess. */
  guessed: boolean;
};
export type MuscleWeekly = {
  /** Mondays, oldest first; the last is the week of `today`. */
  weekStarts: string[];
  rows: MuscleRow[];
  /** Sets of exercises that have no muscles, per week: shown apart, never dropped silently. */
  unassigned: number[];
};

/** A set counts for the muscles when it is not a warm-up and something was done: known reps or a known time. */
export const countsForMuscles = (s: ProgressSet): boolean => s.type !== 'warmup' && (s.reps !== null || s.durationS !== null);

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Sets per muscle for the last `weeksShown` weeks (Monday to Sunday, by the workout's Vilnius day). A set counts once for
 * the main muscle and half for every helping muscle. The last FULL week is judged against the average of the
 * `laggingBaselineWeeks` full weeks before it; the current week is only shown ("so far"), never judged.
 */
export function weeklyMuscles(workouts: ProgressWorkout[], muscles: (exerciseId: string) => MuscleShares | undefined, today: string): MuscleWeekly {
  const n = PROGRESS_RULES.weeksShown;
  const current = weekStartOf(today);
  const weekStarts = Array.from({ length: n }, (_, i) => addDays(current, -7 * (n - 1 - i)));
  const index = new Map(weekStarts.map((w, i) => [w, i]));
  const sets = new Map<string, number[]>();
  const guessed = new Set<string>();
  const unassigned = new Array<number>(n).fill(0);
  let first: string | null = null;
  for (const w of workouts) {
    if (first === null || w.localDate < first) first = w.localDate;
    const i = index.get(weekStartOf(w.localDate));
    if (i === undefined) continue;
    for (const e of w.exercises) {
      const count = e.sets.filter(countsForMuscles).length;
      if (count === 0) continue;
      const m = muscles(e.exerciseId);
      if (!m || m.shares.length === 0) {
        unassigned[i] += count;
        continue;
      }
      for (const [muscle, share] of m.shares) {
        const row = sets.get(muscle) ?? new Array<number>(n).fill(0);
        row[i] += count * share;
        sets.set(muscle, row);
        if (m.guessed) guessed.add(muscle);
      }
    }
  }
  const baseWeeks = PROGRESS_RULES.laggingBaselineWeeks;
  const lastFull = n - 2;
  const firstBase = lastFull - baseWeeks;
  // the baseline exists only when the history starts before its first week
  const reaches = first !== null && weekStartOf(first) <= weekStarts[firstBase];
  const rows: MuscleRow[] = [...sets.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([muscle, weeks]) => {
      let baseline: number | null = null;
      let status: MuscleStatus = 'unknown';
      if (reaches) {
        baseline = roundTo(weeks.slice(firstBase, lastFull).reduce((x, y) => x + y, 0) / baseWeeks, 2);
        status = baseline >= PROGRESS_RULES.laggingMinBaseline && weeks[lastFull] < baseline * PROGRESS_RULES.laggingBelowShare ? 'lagging' : 'ok';
      }
      return { muscle, weeks, baseline, status, guessed: guessed.has(muscle) };
    });
  return { weekStarts, rows, unassigned };
}

// ---- the phone's own workouts ----------------------------------------------------------------------------------------

/**
 * The server's workouts with what only the phone knows: a finished workout that has not been sent replaces (or adds to)
 * the server's version, and a delete that waits to be sent hides the workout. What waits to be RESTORED is not added: the
 * server's live views do not hold it until the restore is sent.
 */
export function overlayProgress(server: ProgressWorkout[], unsent: StoredWorkout[], q: QueueDoc | null): ProgressWorkout[] {
  const ownIds = new Set(unsent.filter((w) => w.phase === 'finished').map((w) => w.id));
  const deleted = q ? pendingDeletes(q).workouts : new Map<string, boolean>();
  const out = server.filter((w) => !ownIds.has(w.id) && deleted.get(w.id) !== true);
  for (const w of unsent) {
    if (w.phase !== 'finished' || deleted.get(w.id) === true) continue;
    const exercises: ProgressExercise[] = [];
    for (const e of w.exercises) {
      const done = doneSetsOf(e);
      if (done.length === 0) continue;
      exercises.push({ exerciseId: e.exerciseId, kind: e.kind, loadKind: e.loadKind, pain: e.pain, sets: done.map((s) => ({ type: s.type, weight: s.weight, reps: s.reps, durationS: s.durationS, rpe: s.rpe })) });
    }
    if (exercises.length === 0) continue;
    out.push({ id: w.id, localDate: localDateOf(w.startedAt), startedAt: w.startedAt, name: w.name || null, exercises });
  }
  return out;
}
