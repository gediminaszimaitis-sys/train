/**
 * The numbers of the exercise card (TR-1.10): records, the "reps → best weight" table, the workouts that had the exercise, and the chart series.
 * Pure: no React, no clock. The e1RM and the rules come from `progress.ts` / `metrics.ts` (one calculation, rules v1); nothing is estimated twice.
 *
 * Which sets count (SPEC L4, rules v1):
 *   - heaviest weight, best e1RM, best set, "reps → weight": normal and to-failure sets with a known weight and reps (not warm-ups, not drop sets);
 *   - workout tonnage: every working set with a known weight and reps - normal, to-failure AND drop (it was really lifted), not warm-ups.
 * An unknown value is `null` and such a set counts for nothing it needs the value for. Weights are kg; dumbbells are one hand's weight.
 * Assisted weight is no load: no e1RM, tonnage or table, only the least help and the most reps. Different machines are different exercises.
 */
import { isRecordSet, type SetType } from './metrics';
import { formatDecimal } from './numbers';
import { dayNumber, formatValue } from './progress-view';
import { exerciseProgress, type ExerciseProgress, type ProgressSet, type ProgressWorkout, type SessionPoint, type SetRef } from './progress';

export type CardRange = '3m' | '1y' | 'all';
export const CARD_RANGES: CardRange[] = ['3m', '1y', 'all'];
const CARD_RANGE_DAYS: Record<Exclude<CardRange, 'all'>, number> = { '3m': 92, '1y': 365 };

/** The points from the last 3 months or the last year (counted back from `today`, a Vilnius day), or all of them. */
export function inCardRange(points: SessionPoint[], range: CardRange, today: string): SessionPoint[] {
  if (range === 'all') return points;
  const from = dayNumber(today) - CARD_RANGE_DAYS[range];
  return points.filter((p) => dayNumber(p.localDate) >= from);
}

/** What the chart can follow. `native`: the one number of the exercise (reps, the least help, the time). */
export type ChartKind = 'heaviest' | 'e1rm' | 'bestSet' | 'native';

/** One record: its number, the set it comes from (when it is a set) and the workout. */
export type Rec = { value: number; set: SetRef | null; localDate: string; workoutId: string };
export type RepRow = { reps: number; weight: number; localDate: string; workoutId: string; rpe: number | null };

export type ExerciseRecords = {
  /** Why some records are not shown: assisted weight is no load; body weight has no e1RM; none: everything the kind has is shown. */
  hidden: 'assisted' | 'bodyweight' | null;
  heaviest: Rec | null;
  e1rm: (Rec & { lowAccuracy: boolean }) | null;
  bestSet: Rec | null;
  /** The biggest tonnage of one workout (kg lifted: the sum of weight × reps). */
  tonnage: Rec | null;
  mostReps: Rec | null;
  leastAssist: Rec | null;
  mostAdded: Rec | null;
  longest: Rec | null;
  /** Index 0 is 1 rep ... index 14 is 15 reps; `null`: no such set. Only the exercises that have an e1RM (weights). */
  repTable: (RepRow | null)[];
};

/** The sets of one finished workout that had this exercise (all kinds, in the order they were done), newest workouts first in `sessions`. */
export type ExerciseSession = { workoutId: string; localDate: string; startedAt: string; name: string | null; sets: ProgressSet[]; isRecord: boolean; tonnage: number | null };

export type ExerciseStats = {
  exerciseId: string;
  kind: 'strength' | 'time';
  loadKind: string;
  /** `null`: nothing to follow (no load): only the history is shown. */
  progress: ExerciseProgress | null;
  records: ExerciseRecords;
  sessions: ExerciseSession[];
  /** Oldest first. Present only for the kinds that apply (`heaviest`, `bestSet` and `e1rm` for weights; `native` for the rest). */
  series: Partial<Record<ChartKind, SessionPoint[]>>;
};

const ref = (s: ProgressSet): SetRef => ({ weight: s.weight, reps: s.reps, rpe: s.rpe });
const known = (s: ProgressSet): s is ProgressSet & { weight: number; reps: number } => s.weight !== null && s.weight > 0 && s.reps !== null && s.reps >= 1;

/** The tonnage of the sets of one workout (null when no set counts). */
export function tonnageOf(sets: { type: SetType; weight: number | null; reps: number | null }[]): number | null {
  let sum = 0;
  let any = false;
  for (const s of sets) {
    if (s.type === 'warmup' || s.weight === null || s.weight <= 0 || s.reps === null || s.reps < 1) continue;
    sum += s.weight * s.reps;
    any = true;
  }
  return any ? Math.round(sum * 10) / 10 : null;
}

/** The workouts of one exercise (several entries of it in one workout are one session), newest first. */
function sessionsOf(workouts: ProgressWorkout[], exerciseId: string, recordIds: Set<string>, loadKind: string): ExerciseSession[] {
  // Assisted weight is no load, and a body-weight exercise's weight is only what was added: neither makes a tonnage.
  const hasTonnage = loadKind !== 'assisted' && loadKind !== 'bodyweight';
  const out: ExerciseSession[] = [];
  for (const w of workouts) {
    const sets: ProgressSet[] = [];
    for (const e of w.exercises) if (e.exerciseId === exerciseId) sets.push(...e.sets);
    if (sets.length === 0) continue;
    out.push({ workoutId: w.id, localDate: w.localDate, startedAt: w.startedAt, name: w.name ?? null, sets, isRecord: recordIds.has(w.id), tonnage: hasTonnage ? tonnageOf(sets) : null });
  }
  return out.sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : a.workoutId < b.workoutId ? 1 : -1));
}

const empty = (hidden: ExerciseRecords['hidden']): ExerciseRecords => ({
  hidden, heaviest: null, e1rm: null, bestSet: null, tonnage: null, mostReps: null, leastAssist: null, mostAdded: null, longest: null, repTable: Array.from({ length: 15 }, () => null),
});

/** Everything the card needs for one exercise, or `null` when no finished workout has it. */
export function exerciseStats(workouts: ProgressWorkout[], exerciseId: string): ExerciseStats | null {
  const progress = exerciseProgress(workouts).get(exerciseId) ?? null;
  const first = workouts.flatMap((w) => w.exercises).filter((e) => e.exerciseId === exerciseId).pop();
  if (!first) return null;
  const recordIds = new Set(progress ? progress.points.filter((p) => p.isRecord).map((p) => p.workoutId) : []);
  const sessions = sessionsOf(workouts, exerciseId, recordIds, progress?.loadKind ?? first.loadKind);
  if (sessions.length === 0) return null;
  const oldestFirst = [...sessions].reverse();
  const loadKind = progress?.loadKind ?? first.loadKind;
  const kind = progress?.kind ?? first.kind;
  const base = { exerciseId, kind, loadKind, progress, sessions };
  if (!progress) return { ...base, records: empty(null), series: {} };

  if (progress.metric === 'e1rm') {
    const rec = empty(null);
    const heavyPoints: SessionPoint[] = [];
    const setPoints: SessionPoint[] = [];
    let bestHeavy: number | null = null;
    let bestSetSoFar: number | null = null;
    let topTonnage: { v: number; s: ExerciseSession } | null = null;
    for (const s of oldestFirst) {
      const live = s.sets.filter((x) => isRecordSet(x) && known(x));
      let heaviest: ProgressSet | null = null;
      let bestSet: ProgressSet | null = null;
      for (const x of live) {
        if (!heaviest || (x.weight as number) > (heaviest.weight as number)) heaviest = x;
        const v = (x.weight as number) * (x.reps as number);
        const bv = bestSet ? (bestSet.weight as number) * (bestSet.reps as number) : -1;
        if (v > bv || (v === bv && (x.weight as number) > (bestSet?.weight as number))) bestSet = x;
        if (x.reps !== null && x.reps <= 15) {
          const row = rec.repTable[x.reps - 1];
          if (!row || (x.weight as number) > row.weight) rec.repTable[x.reps - 1] = { reps: x.reps, weight: x.weight as number, localDate: s.localDate, workoutId: s.workoutId, rpe: x.rpe };
        }
      }
      if (heaviest) {
        const v = heaviest.weight as number;
        heavyPoints.push({ workoutId: s.workoutId, localDate: s.localDate, startedAt: s.startedAt, value: v, best: ref(heaviest), lowAccuracy: false, heaviest: ref(heaviest), isRecord: bestHeavy !== null && v > bestHeavy });
        if (bestHeavy === null || v > bestHeavy) { bestHeavy = v; rec.heaviest = { value: v, set: ref(heaviest), localDate: s.localDate, workoutId: s.workoutId }; }
      }
      if (bestSet) {
        const v = (bestSet.weight as number) * (bestSet.reps as number);
        setPoints.push({ workoutId: s.workoutId, localDate: s.localDate, startedAt: s.startedAt, value: v, best: ref(bestSet), lowAccuracy: false, heaviest: heaviest ? ref(heaviest) : null, isRecord: bestSetSoFar !== null && v > bestSetSoFar });
        if (bestSetSoFar === null || v > bestSetSoFar) { bestSetSoFar = v; rec.bestSet = { value: v, set: ref(bestSet), localDate: s.localDate, workoutId: s.workoutId }; }
      }
      if (s.tonnage !== null && (!topTonnage || s.tonnage > topTonnage.v)) topTonnage = { v: s.tonnage, s };
    }
    if (topTonnage) rec.tonnage = { value: topTonnage.v, set: null, localDate: topTonnage.s.localDate, workoutId: topTonnage.s.workoutId };
    const b = progress.best;
    rec.e1rm = { value: b.value, set: b.best, localDate: b.localDate, workoutId: b.workoutId, lowAccuracy: b.lowAccuracy };
    return { ...base, records: rec, series: { heaviest: heavyPoints, e1rm: progress.points, bestSet: setPoints } };
  }

  if (progress.metric === 'reps') {
    // body weight: the most reps (progress.ts) and the most weight added
    const rec = empty('bodyweight');
    const b = progress.best;
    rec.mostReps = { value: b.value, set: b.best, localDate: b.localDate, workoutId: b.workoutId };
    let top: { v: number; s: ProgressSet; at: ExerciseSession } | null = null;
    for (const s of oldestFirst) for (const x of s.sets) if (isRecordSet(x) && x.reps !== null && x.reps >= 1 && x.weight !== null && x.weight > 0 && (!top || x.weight > top.v)) top = { v: x.weight, s: x, at: s };
    if (top) rec.mostAdded = { value: top.v, set: ref(top.s), localDate: top.at.localDate, workoutId: top.at.workoutId };
    return { ...base, records: rec, series: { native: progress.points } };
  }

  if (progress.metric === 'assist') {
    // assisted: the least help (progress.ts) and the most reps; no load, so no e1RM, tonnage or table
    const rec = empty('assisted');
    const b = progress.best;
    rec.leastAssist = { value: b.value, set: b.best, localDate: b.localDate, workoutId: b.workoutId };
    let top: { v: number; s: ProgressSet; at: ExerciseSession } | null = null;
    for (const s of oldestFirst) for (const x of s.sets) if (isRecordSet(x) && x.reps !== null && x.reps >= 1 && (!top || x.reps > top.v)) top = { v: x.reps, s: x, at: s };
    if (top) rec.mostReps = { value: top.v, set: ref(top.s), localDate: top.at.localDate, workoutId: top.at.workoutId };
    return { ...base, records: rec, series: { native: progress.points } };
  }

  // time
  const rec = empty(null);
  const b = progress.best;
  rec.longest = { value: b.value, set: null, localDate: b.localDate, workoutId: b.workoutId };
  return { ...base, records: rec, series: { native: progress.points } };
}

/** The chart choices of an exercise, the first one is the default. */
export const chartKindsOf = (st: ExerciseStats): ChartKind[] => (Object.keys(st.series) as ChartKind[]).sort((a, b) => order.indexOf(a) - order.indexOf(b));
const order: ChartKind[] = ['heaviest', 'e1rm', 'bestSet', 'native'];

/**
 * One set as a line of the history: "80 kg × 8", a time "1:30", body weight "12 pak. (+10 kg)", assisted "6 pak. (pagalba 30 kg)". An unknown number is "–",
 * never 0. The set type (warm-up, drop ...) and the RPE are added by the screen.
 */
export function setLineOf(s: ProgressSet, kind: 'strength' | 'time', loadKind: string): string {
  const w = s.weight === null ? null : formatDecimal(s.weight);
  const reps = s.reps === null ? '–' : String(s.reps);
  if (kind === 'time') return s.durationS === null ? '–' : formatValue('duration', s.durationS);
  if (loadKind === 'assisted') return `${reps} pak.${w === null ? '' : ` (pagalba ${w} kg)`}`;
  if (loadKind === 'bodyweight') return `${reps} pak.${w === null ? '' : ` (+${w} kg)`}`;
  return `${w === null ? '–' : w + ' kg'} × ${reps}`;
}
