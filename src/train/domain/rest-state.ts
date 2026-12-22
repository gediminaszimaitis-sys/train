import { clampRest } from './rest-timer';

/**
 * The rest timer after a ticked set. Everything is derived from the end time, so the time left is right after the app was
 * closed or the phone unlocked.
 */
export type Rest = {
  workoutId: string; exerciseId: string; setId: string; startedAt: number; endsAt: number; totalS: number;
  /**
   * Started with the default time because the exercise settings had not been read yet. Once they are, the time is set
   * to the owner's, counted from the same tap, so how fast the tick was pressed never changes the rest.
   */
  provisional?: boolean;
};

/** A beep later than this after the end is not played (the phone was locked or the app closed): a late beep only confuses. */
export const LATE_SOUND_MS = 3000;

export const startRest = (workoutId: string, exerciseId: string, setId: string, totalS: number, now: number, provisional = false): Rest => {
  const s = clampRest(totalS);
  return { workoutId, exerciseId, setId, startedAt: now, endsAt: now + s * 1000, totalS: s, ...(provisional ? { provisional: true } : {}) };
};

/**
 * The settings have been read: a rest started with the default takes the owner's time, counted from the tap. A rest
 * that already ended is left as it is (its sound has played), and one the owner adjusted is not provisional any more.
 */
export const settleRest = (r: Rest, totalS: number, now: number): Rest => {
  if (!r.provisional) return r;
  const { provisional: _p, ...rest } = r;
  if (isDone(r, now)) return rest;
  const s = clampRest(totalS);
  return { ...rest, endsAt: r.startedAt + s * 1000, totalS: s };
};

/** −15 s / +15 s while it runs; never before now. */
export const adjustRest = (r: Rest, deltaS: number, now: number): Rest => {
  const { provisional: _p, ...rest } = r; // the owner's own change wins over the settings
  return { ...rest, endsAt: Math.max(now, r.endsAt + deltaS * 1000), totalS: Math.max(1, r.totalS + deltaS) };
};

export const secondsLeft = (r: Rest, now: number): number => Math.max(0, Math.ceil((r.endsAt - now) / 1000));
export const isDone = (r: Rest, now: number): boolean => now >= r.endsAt;

/** Sound only when the end has just passed, and only once. */
export const shouldBeep = (r: Rest, now: number): boolean => now >= r.endsAt && now - r.endsAt <= LATE_SOUND_MS;

export function parseRest(raw: string | null): Rest | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<Rest>;
    const ok = typeof r.workoutId === 'string' && typeof r.exerciseId === 'string' && typeof r.setId === 'string'
      && [r.startedAt, r.endsAt, r.totalS].every((n) => typeof n === 'number' && Number.isFinite(n));
    return ok ? ({ ...(r as Rest), provisional: r.provisional === true ? true : undefined } as Rest) : null;
  } catch {
    return null;
  }
}
