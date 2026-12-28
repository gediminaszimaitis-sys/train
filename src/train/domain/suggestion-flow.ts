/**
 * Suggestions on the workout screen (TR-2.2 PR 3), the part that is not a screen. Pure: no React, no storage, no Supabase.
 *
 * The numbers come from `suggest` (suggestion.ts). Here: which finished workouts it is given, what a suggestion is saved as
 * on the server, which sets an accepted suggestion fills in (never ticks), and how to tell that the owner has decided already.
 */
import type { SetType } from './metrics';
import type { ProgressWorkout } from './progress';
import { suggest, SUGGESTION_RULES, type Suggestion, type SuggestionSession } from './suggestion';
import type { StoredExercise } from './workout-record';

/** A suggestion as the server stores it (`train_save_suggestion`). `weight_kg: null` = no weight in kg. */
export type SuggestionRecord = {
  id: string;
  exercise_id: string;
  based_on_workout_id: string;
  rule_version: string;
  rule_code: string;
  weight_kg: number | null;
  reps: number[];
  facts: Record<string, unknown>;
  advise_specialist: boolean;
};

/** What the server has for suggestions already made (`train_suggestions`). */
export type SuggestionRow = { id: string; exercise_id: string; based_on_workout_id: string; rule_version: string; status: string; revision: number };

/** The exercise's own settings that the rule reads (`null` = the default). */
export type SuggestionSettings = { repMin: number | null; repMax: number | null; targetRpe: number | null; stepKg: number | null };

export type SuggestionOffer = {
  suggestion: Suggestion;
  /** The finished workout it was made from. */
  basedOnWorkoutId: string;
  /** Same rule, same workout, same exercise: asked about once. */
  key: string;
};

export const keyOf = (exerciseId: string, workoutId: string, ruleVersion: string): string => `${exerciseId}|${workoutId}|${ruleVersion}`;

/** The exercise's finished workouts, newest first, with the workout each one is. Warm-up and the like stay in: the rule picks the working sets. */
export function sessionsOf(workouts: ProgressWorkout[], exerciseId: string): { sessions: SuggestionSession[]; ids: string[] } {
  const mine = workouts
    .filter((w) => w.exercises.some((e) => e.exerciseId === exerciseId))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));
  const sessions: SuggestionSession[] = [];
  const ids: string[] = [];
  for (const w of mine) {
    const entries = w.exercises.filter((e) => e.exerciseId === exerciseId);
    // an exercise twice in one workout is one session: its sets together, pain if either was marked
    sessions.push({ localDate: w.localDate, pain: entries.some((e) => e.pain === true), sets: entries.flatMap((e) => e.sets.map((s) => ({ type: s.type, weight: s.weight, reps: s.reps, rpe: s.rpe }))) });
    ids.push(w.id);
  }
  return { sessions, ids };
}

/** The latest day of any workout (strength or cardio) on or before `today`; `null` = none. */
export function lastAnyDateOf(workouts: ProgressWorkout[], cardioDates: string[], today: string): string | null {
  let best: string | null = null;
  for (const d of [...workouts.map((w) => w.localDate), ...cardioDates]) if (d <= today && (best === null || d > best)) best = d;
  return best;
}

export type OfferInput = {
  exercise: Pick<StoredExercise, 'exerciseId' | 'kind' | 'loadKind'>;
  workouts: ProgressWorkout[];
  cardioDates: string[];
  today: string;
  settings: SuggestionSettings | null;
  /** The equipment's own step (`train_exercises.step_kg`), used when the owner's settings have none. */
  defaultStepKg: number | null;
};

/**
 * The suggestion for the next workout of an exercise, or `null` when there is nothing to offer (no earlier workout, an exercise
 * with seconds instead of reps, nothing the rule could base it on).
 */
export function offerFor(i: OfferInput): SuggestionOffer | null {
  const { sessions, ids } = sessionsOf(i.workouts, i.exercise.exerciseId);
  if (sessions.length === 0) return null;
  const lastAny = lastAnyDateOf(i.workouts, i.cardioDates, i.today) ?? sessions[0].localDate;
  const s = suggest({
    kind: i.exercise.kind, loadKind: i.exercise.loadKind, sessions, today: i.today, lastAnyDate: lastAny,
    repMin: i.settings?.repMin ?? null, repMax: i.settings?.repMax ?? null, targetRpe: i.settings?.targetRpe ?? null,
    stepKg: i.settings?.stepKg ?? i.defaultStepKg,
  });
  if (s.code === 'no_data' || s.code === 'unsupported' || s.reps.length === 0) return null;
  return { suggestion: s, basedOnWorkoutId: ids[0], key: keyOf(i.exercise.exerciseId, ids[0], s.ruleVersion) };
}

/** The suggestion in the form the server stores. */
export function recordOf(id: string, exerciseId: string, o: SuggestionOffer): SuggestionRecord {
  return {
    id, exercise_id: exerciseId, based_on_workout_id: o.basedOnWorkoutId, rule_version: o.suggestion.ruleVersion, rule_code: o.suggestion.code,
    weight_kg: o.suggestion.weight, reps: o.suggestion.reps, facts: o.suggestion.facts as unknown as Record<string, unknown>, advise_specialist: o.suggestion.adviseSpecialist,
  };
}

/** Only these sets get the suggested numbers: a drop set is lighter by design and a warm-up is not a working set, so both stay as they are. */
const FILLED_TYPES: SetType[] = ['normal', 'failure'];

/** One set to fill in: only the numbers that the suggestion has. */
export type Fill = { setId: string; weight?: number; reps?: number };

/**
 * The sets that an accepted (or edited) suggestion fills in: the normal and failure sets that are NOT ticked, in order. The i-th gets the i-th reps;
 * the weight goes to all of them. Ticked sets, warm-up sets and everything else stay as they are, and nothing is ticked.
 * Sets beyond the suggested reps get only the weight; reps beyond the sets are not added (the owner chose how many sets).
 */
export function fillPlan(exercise: StoredExercise, weight: number | null, reps: number[]): Fill[] {
  if (exercise.kind !== 'strength') return [];
  const open = exercise.sets.filter((s) => !s.done && FILLED_TYPES.includes(s.type));
  return open.map((s, i) => ({ setId: s.id, ...(weight !== null ? { weight } : {}), ...(i < reps.length ? { reps: reps[i] } : {}) })).filter((f) => f.weight !== undefined || f.reps !== undefined);
}

/** Is there something to fill in? (All sets ticked, or only warm-ups, means no.) */
export const canFill = (exercise: StoredExercise): boolean => exercise.kind === 'strength' && exercise.sets.some((s) => !s.done && FILLED_TYPES.includes(s.type));

export type Decision = 'accept' | 'edit' | 'reject';

/** What stands in the way of showing the suggestion: it was decided already (on the server, or waiting on this phone). */
export function decidedKeys(rows: SuggestionRow[], waiting: SuggestionRecord[]): Set<string> {
  const out = new Set<string>();
  for (const r of rows) if (r.status !== 'proposed') out.add(keyOf(r.exercise_id, r.based_on_workout_id, r.rule_version));
  for (const w of waiting) out.add(keyOf(w.exercise_id, w.based_on_workout_id, w.rule_version));
  return out;
}

/** A suggestion written on the server but not decided (the decision never got through): it is reused, not written twice. */
export function openRowFor(rows: SuggestionRow[], key: string): SuggestionRow | null {
  return rows.find((r) => r.status === 'proposed' && keyOf(r.exercise_id, r.based_on_workout_id, r.rule_version) === key) ?? null;
}

export const SUGGESTION_VERSION = SUGGESTION_RULES.version;
