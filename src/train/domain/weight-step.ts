/**
 * The step of the weight − / + buttons. This is NOT the equipment step (`step_kg` in
 * data/train/pratimai.csv, e.g. plate or dumbbell increments), which the weight suggestions will use later.
 */
export const DEFAULT_WEIGHT_STEP_KG = 1.25;
export const WEIGHT_STEP_OPTIONS = [0.5, 1, 1.25, 2, 2.5, 5, 10] as const;

/** Moves to the neighbouring allowed step; unknown values snap to the default first. */
export function shiftWeightStep(current: number, dir: -1 | 1): number {
  const i = WEIGHT_STEP_OPTIONS.indexOf(current as (typeof WEIGHT_STEP_OPTIONS)[number]);
  const from = i < 0 ? WEIGHT_STEP_OPTIONS.indexOf(DEFAULT_WEIGHT_STEP_KG) : i;
  return WEIGHT_STEP_OPTIONS[Math.min(WEIGHT_STEP_OPTIONS.length - 1, Math.max(0, from + dir))];
}

export const isAllowedWeightStep = (n: number): boolean => (WEIGHT_STEP_OPTIONS as readonly number[]).includes(n);
