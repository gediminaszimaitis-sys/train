/**
 * Weight and rep suggestions (S1), rule `dp-1`: a double progression over the last workout's WORKING sets at the HEAVIEST
 * weight. Pure: no screen, no database, no AI. The numbers come from here; a suggestion only takes effect when the owner
 * confirms it (the screen, the next PR). The table of rules is in docs/train/SPEC.md ("Svorio siūlymas").
 *
 * Unknown values are `null` and never become 0: a set with no RPE is a set with no RPE.
 */
import { roundTo } from './numbers';
import type { SetType } from './metrics';

export const SUGGESTION_RULES = {
  version: 'dp-1',
  /** Default rep range and highest RPE that still allows more weight (the exercise settings can change them). */
  repMin: 10,
  repMax: 12,
  maxRpe: 9,
  /**
   * A break (the weight goes down) is EITHER no workout of any kind for more than `breakAnyDays` days, OR this exercise not done
   * for more than `breakExerciseDays` days. An exercise that merely rotates out for a while is not a break.
   */
  breakAnyDays: 14,
  breakExerciseDays: 28,
  breakCut: 0.1,
  /** Two workouts in a row at the same weight with a set below the range: the weight goes down. */
  belowCut: 0.05,
  /** The "below the range" cut is never deeper than this share of the weight (a break has no such limit: it takes the nearest step). */
  maxCut: 0.1,
  /** If one equipment step is more than this share of the weight, reps are added first instead. */
  bigStepShare: 0.1,
  /** ... up to the top of the range plus this many reps. */
  bigStepExtraReps: 3,
  /** "Top of the range in ALL top sets" counts with at least this many sets at the heaviest weight (one is enough: a single heavy set is a working set too). */
  minTopSets: 1,
} as const;

export type SuggestionSet = { type: SetType; weight: number | null; reps: number | null; rpe: number | null };
/** One finished workout of the exercise. `localDate` is YYYY-MM-DD (Europe/Vilnius); `pain` is the pain mark of that exercise in that workout. */
export type SuggestionSession = { localDate: string; sets: SuggestionSet[]; pain: boolean };

export type SuggestionInput = {
  /** `strength` is suggested for; `time` and `cardio` are not. */
  kind: string;
  /** `external` and `per_hand` have a weight in kg (per hand for dumbbells); the others are suggested reps only. Assisted weight is not a load. */
  loadKind: string;
  /** Finished workouts of this exercise, NEWEST FIRST. */
  sessions: SuggestionSession[];
  /** Today's local date (YYYY-MM-DD). */
  today: string;
  /** The date (YYYY-MM-DD) of the owner's latest workout of ANY kind (strength or cardio, any exercise) up to `today`; never earlier than the exercise's own last workout. */
  lastAnyDate: string;
  /** The exercise's own settings; `null` = the default. */
  repMin?: number | null;
  repMax?: number | null;
  /** Equipment step in kg (`train_exercise_settings.step_kg`, else `train_exercises.step_kg`); `null` = unknown: the weight is then never changed. */
  stepKg: number | null;
  /** Highest RPE that still allows more weight; `null` = the default (9). */
  targetRpe?: number | null;
};

export type SuggestionCode =
  | 'pain' // pain marked: the weight is not raised
  | 'break' // a long break: lighter
  | 'below_range' // twice below the range at the same weight: lighter
  | 'missing_rpe' // a top set has no RPE: same weight, please write the RPE
  | 'step_up' // more weight, reps from the bottom of the range
  | 'step_up_reps' // one step would be a big jump: more reps first
  | 'more_reps' // same weight, one more rep in the weakest set (never above the top of the range)
  | 'consolidate' // every top set is at the top of the range, but a step up is not allowed yet (RPE too high, no step, nothing to raise): same weight, reps at the top
  | 'no_data' // nothing to base it on
  | 'unsupported'; // time and cardio exercises

export type Suggestion = {
  ruleVersion: string;
  code: SuggestionCode;
  /** Suggested weight in kg (per hand for dumbbells); `null` = the exercise has no weight in kg or there is nothing to suggest. */
  weight: number | null;
  /** Reps for each set at that weight, in the order of last time's top sets; empty = nothing to suggest. */
  reps: number[];
  /** The weight is unchanged although a rule asked for a change, because: no equipment step known / one step is too big a change. */
  weightKept: 'no_step' | 'step_too_big' | null;
  askForRpe: boolean;
  /** Pain: the app does not diagnose; it advises to see a specialist. */
  adviseSpecialist: boolean;
  /** Facts the reason text is made of (the words are in `trainLt.suggest`). */
  facts: {
    lastDate: string | null;
    /** Days since this exercise was last done, and since any workout. */
    daysSince: number | null;
    daysSinceAny: number | null;
    /** Which limit made it a break. */
    breakBy: 'any' | 'exercise' | null;
    lastWeight: number | null;
    lastReps: number[];
    lastRpe: (number | null)[];
    repMin: number;
    repMax: number;
    maxRpe: number;
    stepKg: number | null;
    cutPercent: number | null;
  };
};

const WEIGHTED = new Set(['external', 'per_hand']);
const isWorking = (s: SuggestionSet): boolean => (s.type === 'normal' || s.type === 'failure') && s.reps !== null && s.reps >= 1;

/** Whole days from `a` to `b` (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const t = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

const nearestStep = (x: number, step: number): number => roundTo(Math.round(x / step + 1e-9) * step, 3);

/**
 * The weight after a "below the range" cut of about `share`, rounded to the nearest equipment step. If rounding gives the same
 * weight, one step less; never a cut deeper than `maxCut`. `null` = no such weight (one step is already a deeper cut).
 */
export function cutWeight(weight: number, stepKg: number, share: number): number | null {
  let w = nearestStep(weight * (1 - share), stepKg);
  if (w >= weight) w = roundTo(weight - stepKg, 3);
  if ((weight - w) / weight > SUGGESTION_RULES.maxCut + 1e-9) w = roundTo(w + stepKg, 3);
  if (w >= weight || w <= 0) return null;
  return w;
}

/** The weight after a break: about -10 %, the NEAREST equipment step; if that is the same weight, one step less. No depth limit (22.5 kg, step 2.5 -> 20). `null` = nothing is left to lift. */
export function breakWeight(weight: number, stepKg: number): number | null {
  let w = nearestStep(weight * (1 - SUGGESTION_RULES.breakCut), stepKg);
  if (w >= weight) w = roundTo(weight - stepKg, 3);
  return w > 0 ? w : null;
}

type Top = { weight: number | null; sets: SuggestionSet[] };

/** The working sets at the heaviest weight (all the working sets when the exercise has no weight in kg). */
function topSets(sets: SuggestionSet[], weighted: boolean): Top | null {
  const work = sets.filter(isWorking);
  if (!weighted) return work.length === 0 ? null : { weight: null, sets: work };
  const withWeight = work.filter((s) => s.weight !== null && s.weight > 0);
  if (withWeight.length === 0) return null;
  const heaviest = Math.max(...withWeight.map((s) => s.weight as number));
  return { weight: heaviest, sets: withWeight.filter((s) => s.weight === heaviest) };
}

export function suggest(input: SuggestionInput): Suggestion {
  const R = SUGGESTION_RULES;
  const repMin = input.repMin ?? R.repMin;
  const repMax = input.repMax ?? R.repMax;
  const rangeOk = repMin >= 1 && repMax >= repMin;
  const lo = rangeOk ? repMin : R.repMin;
  const hi = rangeOk ? repMax : R.repMax;
  const maxRpe = input.targetRpe ?? R.maxRpe;
  const base = (code: SuggestionCode, over: Partial<Suggestion> = {}): Suggestion => ({
    ruleVersion: R.version, code, weight: null, reps: [], weightKept: null, askForRpe: false, adviseSpecialist: false,
    facts: { lastDate: null, daysSince: null, daysSinceAny: null, breakBy: null, lastWeight: null, lastReps: [], lastRpe: [], repMin: lo, repMax: hi, maxRpe, stepKg: input.stepKg, cutPercent: null },
    ...over,
  });
  if (input.kind !== 'strength') return base('unsupported');
  const last = input.sessions[0];
  if (!last) return base('no_data');
  const weighted = WEIGHTED.has(input.loadKind);
  const top = topSets(last.sets, weighted);
  if (!top) return base('no_data');

  const lastReps = top.sets.map((s) => s.reps as number);
  const daysSince = daysBetween(last.localDate, input.today);
  const lastAny = input.lastAnyDate > last.localDate ? input.lastAnyDate : last.localDate;
  const daysSinceAny = daysBetween(lastAny, input.today);
  const facts = { ...base('no_data').facts, lastDate: last.localDate, daysSince, daysSinceAny, lastWeight: top.weight, lastReps, lastRpe: top.sets.map((s) => s.rpe) };
  type Over = Omit<Partial<Suggestion>, 'facts'> & { facts?: Partial<Suggestion['facts']> };
  const make = (code: SuggestionCode, weight: number | null, reps: number[], over: Over = {}): Suggestion => {
    const { facts: more, ...rest } = over;
    return base(code, { weight, reps, ...rest, facts: { ...facts, ...more } });
  };
  const step = input.stepKg !== null && input.stepKg > 0 ? input.stepKg : null;
  const W = top.weight;
  // One equipment step is a big jump (> 10 % of the weight): then reps are built up to the top + 3 first, and that is this exercise's top.
  const bigStep = weighted && W !== null && step !== null && step / W > R.bigStepShare + 1e-9;
  // A reps target is never above the top of the range; the only exception is the "step too big" row (top + 3), below.
  const topReps = hi + (bigStep ? R.bigStepExtraReps : 0);
  const capped = lastReps.map((r) => Math.min(r, hi));

  // 1. Pain marked in the last workout: the weight is not raised (and not lowered by a rule either).
  if (last.pain) return make('pain', W, capped, { adviseSpecialist: true });

  // Changing the weight: `to` is the wanted weight or null when no change is possible; says why the weight was kept.
  const change = (to: number | null, why: 'no_step' | 'step_too_big'): { weight: number | null; kept: Suggestion['weightKept'] } =>
    step === null ? { weight: W, kept: 'no_step' } : to === null ? { weight: W, kept: why } : { weight: to, kept: null };

  // 2. A break (only for an exercise with a weight): no workout at all for > 14 days, or this exercise not done for > 28 days.
  const breakBy: 'any' | 'exercise' | null = daysSinceAny > R.breakAnyDays ? 'any' : daysSince > R.breakExerciseDays ? 'exercise' : null;
  if (weighted && W !== null && breakBy !== null) {
    const c = change(step === null ? null : breakWeight(W, step), 'step_too_big');
    return make('break', c.weight, capped, { weightKept: c.kept, facts: { breakBy, cutPercent: c.weight !== null && c.weight < W ? roundTo(((W - c.weight) / W) * 100, 1) : null } });
  }

  // 3. Two workouts in a row at the same heaviest weight, at least one top set below the range in each.
  const prev = input.sessions[1];
  if (weighted && W !== null && prev) {
    const prevTop = topSets(prev.sets, weighted);
    const below = (t: Top) => t.sets.some((s) => (s.reps as number) < lo);
    if (prevTop && prevTop.weight === W && below(top) && below(prevTop)) {
      const c = change(step === null ? null : cutWeight(W, step, R.belowCut), 'step_too_big');
      return make('below_range', c.weight, capped, { weightKept: c.kept, facts: { cutPercent: c.weight !== null && c.weight < W ? roundTo(((W - c.weight) / W) * 100, 1) : null } });
    }
  }

  // 4. A top set with no RPE: the same weight and a request to write the RPE.
  if (top.sets.some((s) => s.rpe === null)) return make('missing_rpe', W, capped, { askForRpe: true });

  // 5. ALL working sets at the heaviest weight (at least one) at the top of the range, RPE written everywhere and not above the limit.
  const rpeOk = top.sets.every((s) => (s.rpe as number) <= maxRpe);
  const allAtTop = top.sets.length >= R.minTopSets && top.sets.every((s) => (s.reps as number) >= hi);
  if (allAtTop && rpeOk && weighted && W !== null && step !== null) {
    // a big step: first reps up to the top + 3; when every set is already there, the step up is allowed all the same
    if (bigStep && !top.sets.every((s) => (s.reps as number) >= topReps)) return make('step_up_reps', W, lastReps.map(() => topReps));
    return make('step_up', roundTo(W + step, 3), lastReps.map(() => lo));
  }

  // 6. Every top set is already at the top of the range, but no step up (RPE too high, no equipment step, no weight in kg): consolidate.
  if (allAtTop) return make('consolidate', W, capped, { weightKept: allAtTop && rpeOk && weighted && step === null ? 'no_step' : null });

  // 7. All other cases: the same weight, one more rep in the weakest set (below the top of the range, so never above it), the other sets as last time.
  const w = weakest(lastReps);
  return make('more_reps', W, capped.map((r, i) => (i === w ? Math.min(r + 1, hi) : r)));
}

/** The weakest set: the fewest reps; the first one when equal. */
const weakest = (reps: number[]): number => reps.indexOf(Math.min(...reps));
