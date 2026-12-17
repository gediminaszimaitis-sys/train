export const DEFAULT_REST_S = 90;
export const REST_STEP_S = 15;
export const MIN_REST_S = 15;
export const MAX_REST_S = 600;

export function clampRest(seconds: number): number {
  return Math.min(MAX_REST_S, Math.max(MIN_REST_S, Math.round(seconds)));
}

/** The timer is derived from the end time, so it stays correct after the phone was locked. */
export function remainingSeconds(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** 90 -> "1:30", 5 -> "0:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
