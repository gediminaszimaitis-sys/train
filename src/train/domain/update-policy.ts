import type { Draft } from "./workout-draft";

/** A workout is active from start until it is saved as done. */
export function isWorkoutActive(draft: Pick<Draft, "status"> | null): boolean {
  return draft !== null && draft.status !== "done";
}

/** The "new version" prompt never appears while a workout is being recorded: a reload could lose focus or entered numbers. */
export function shouldOfferUpdate(
  updateAvailable: boolean,
  workoutActive: boolean,
): boolean {
  return updateAvailable && !workoutActive;
}

export function shouldShowUpdate(
  updateAvailable: boolean,
  draft: Pick<Draft, "status"> | null,
): boolean {
  return shouldOfferUpdate(updateAvailable, isWorkoutActive(draft));
}
