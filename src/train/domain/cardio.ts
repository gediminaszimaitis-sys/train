export type CardioKind = 'running' | 'cycling' | 'walking';
export type CardioType = 'easy' | 'tempo' | 'interval' | 'long';

/** Pace in seconds per km, or null when duration or distance is unknown. */
export function paceSecPerKm(durationMin: number | null, distanceKm: number | null): number | null {
  if (!durationMin || !distanceKm || durationMin <= 0 || distanceKm <= 0) return null;
  return (durationMin * 60) / distanceKm;
}

/** Average speed in km/h, or null when duration or distance is unknown. */
export function speedKmh(durationMin: number | null, distanceKm: number | null): number | null {
  if (!durationMin || !distanceKm || durationMin <= 0 || distanceKm <= 0) return null;
  return distanceKm / (durationMin / 60);
}

/** Running and walking show pace, cycling shows speed. */
export function cardioMetricKind(kind: CardioKind): 'pace' | 'speed' {
  return kind === 'cycling' ? 'speed' : 'pace';
}
