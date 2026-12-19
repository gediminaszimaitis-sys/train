import type { RoutineDraft } from '../domain/routines';

/** A routine made from a done workout, waiting for the routines screen to open it for editing (nothing is saved yet). */
export type RoutineSeed = { draft: RoutineDraft; notes: string[] };
let seed: RoutineSeed | null = null;
export const setRoutineSeed = (s: RoutineSeed | null): void => {
  seed = s;
};
export const takeRoutineSeed = (): RoutineSeed | null => {
  const s = seed;
  seed = null;
  return s;
};
