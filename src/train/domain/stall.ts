/**
 * The stall warning (S2, rule st-1): the last three workouts of an exercise did not beat the workout before them. Pure: no React, no storage.
 *
 * It states a fact and names nothing as the cause. A break inside the window (a workout-free stretch, or the exercise left out for
 * long) is not a stall, and an exercise with pain marked is not warned about here: the suggestion already says what to do.
 */
import { exerciseProgress, type ProgressWorkout, type SessionPoint } from './progress';
import { daysBetween, SUGGESTION_RULES } from './suggestion';

export const STALL_RULES = {
  version: 'st-1',
  /** The workouts that must all fail to beat the one before them. */
  recent: 3,
  /** The workouts compared: the recent ones and the one before them. */
  window: 4,
  /** The Progress screen marks only an exercise done within this many weeks (the Workout screen needs no such limit: it is being done now). */
  progressWeeks: 8,
} as const;

export type Stall = {
  ruleVersion: string;
  exerciseId: string;
  /** The e1RM of the workout before the last three, and its day. */
  before: { value: number; localDate: string };
  /** The last workout: the warning is dismissed until a newer one exists. */
  lastWorkoutId: string;
  lastDate: string;
  /** The best of the last three (it did not beat `before`). */
  bestRecent: number;
};

/** `true` when the window holds a break: no workout of any kind for more than 14 days, or this exercise not done for more than 28 days. */
export function windowHasBreak(points: SessionPoint[], allDates: string[]): boolean {
  const days = [...allDates, ...points.map((p) => p.localDate)].sort();
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1].localDate;
    const b = points[i].localDate;
    if (daysBetween(a, b) > SUGGESTION_RULES.breakExerciseDays) return true;
    const inside = days.filter((d) => d >= a && d <= b);
    for (let j = 1; j < inside.length; j++) if (daysBetween(inside[j - 1], inside[j]) > SUGGESTION_RULES.breakAnyDays) return true;
  }
  return false;
}

/**
 * The warnings of every exercise measured by e1RM. `allDates`: the days of every workout (strength and cardio).
 * `recentOnly`: only exercises done within `progressWeeks` of `today`.
 */
export function stallsOf(workouts: ProgressWorkout[], cardioDates: string[], today: string, opts: { recentOnly?: boolean } = {}): Map<string, Stall> {
  const out = new Map<string, Stall>();
  const allDates = [...new Set([...workouts.map((w) => w.localDate), ...cardioDates])];
  const pain = new Set<string>(); // "workoutId|exerciseId"
  for (const w of workouts) for (const e of w.exercises) if (e.pain === true) pain.add(`${w.id}|${e.exerciseId}`);
  for (const [exerciseId, p] of exerciseProgress(workouts)) {
    if (p.metric !== 'e1rm' || p.points.length < STALL_RULES.window) continue;
    const win = p.points.slice(-STALL_RULES.window);
    const [before, ...recent] = win;
    const last = win[win.length - 1];
    if (opts.recentOnly && daysBetween(last.localDate, today) > STALL_RULES.progressWeeks * 7) continue;
    if (recent.some((r) => r.value > before.value)) continue; // an equal value is not progress
    if (win.some((pt) => pain.has(`${pt.workoutId}|${exerciseId}`))) continue;
    if (windowHasBreak(win, allDates)) continue;
    out.set(exerciseId, {
      ruleVersion: STALL_RULES.version, exerciseId,
      before: { value: before.value, localDate: before.localDate },
      lastWorkoutId: last.workoutId, lastDate: last.localDate,
      bestRecent: Math.max(...recent.map((r) => r.value)),
    });
  }
  return out;
}

/** The key a dismissal is kept under: a newer workout gives a new key, so the warning can come back. */
export const stallKey = (s: Pick<Stall, 'exerciseId' | 'lastWorkoutId' | 'ruleVersion'>): string => `${s.exerciseId}|${s.lastWorkoutId}|${s.ruleVersion}`;
