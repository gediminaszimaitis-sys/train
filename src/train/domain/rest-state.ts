import { clampRest } from './rest-timer';

/**
 * The rest timer after a ticked set. Everything is derived from the end time, so the time left is right after the app was
 * closed or the phone unlocked.
 */
export type Rest = { workoutId: string; exerciseId: string; setId: string; startedAt: number; endsAt: number; totalS: number };

/** A beep later than this after the end is not played (the phone was locked or the app closed): a late beep only confuses. */
export const LATE_SOUND_MS = 3000;

export const startRest = (workoutId: string, exerciseId: string, setId: string, totalS: number, now: number): Rest => {
  const s = clampRest(totalS);
  return { workoutId, exerciseId, setId, startedAt: now, endsAt: now + s * 1000, totalS: s };
};

/** −15 s / +15 s while it runs; never before now. */
export const adjustRest = (r: Rest, deltaS: number, now: number): Rest => ({
  ...r, endsAt: Math.max(now, r.endsAt + deltaS * 1000), totalS: Math.max(1, r.totalS + deltaS),
});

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
    return ok ? (r as Rest) : null;
  } catch {
    return null;
  }
}
