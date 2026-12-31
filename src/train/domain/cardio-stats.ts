/**
 * The numbers of the exercise card for a cardio exercise (TR-1.10): duration, distance, average pace and heart rate, records and the chart
 * series. Pure: no React, no clock. Unknown values are `null`, never 0; a number that needs two values (pace) is `null` when one is missing.
 */
import { dayNumber } from './progress-view';
import type { CardRange } from './exercise-stats';

export const CARDIO_RULES = {
  version: 'v1',
  /** The best average pace counts only for records of at least this distance, so that 200 m of sprints is not a "pace record". */
  paceRecordMinDistanceM: 1000,
} as const;

/** One cardio record (a train_cardio row, not deleted). */
export type CardioRecord = {
  id: string;
  workoutId: string | null;
  exerciseId: string;
  startedAt: string;
  localDate: string;
  type: string | null;
  durationS: number | null;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  rpe: number | null;
};

export type CardioSession = CardioRecord & {
  /** Seconds per kilometre, when both the time and the distance are known and above 0. */
  paceSPerKm: number | null;
  isLongest: boolean;
};

export type CardioRec = { value: number; localDate: string; id: string };
export type CardioStats = {
  exerciseId: string;
  /** Newest first. */
  sessions: CardioSession[];
  records: { longestDuration: CardioRec | null; longestDistance: CardioRec | null; bestPace: CardioRec | null };
  /** Oldest first; a point exists only when the number is known. */
  series: { distance: CardioPoint[]; pace: CardioPoint[]; duration: CardioPoint[] };
};
export type CardioPoint = { id: string; localDate: string; value: number };
export type CardioChartKind = 'distance' | 'pace' | 'duration';

export const paceOf = (durationS: number | null, distanceM: number | null): number | null =>
  durationS !== null && durationS > 0 && distanceM !== null && distanceM > 0 ? Math.round((durationS / distanceM) * 1000) : null;

/** The cardio of one exercise; `null` when there is none. */
export function cardioStats(records: CardioRecord[], exerciseId: string): CardioStats | null {
  const mine = records.filter((r) => r.exerciseId === exerciseId);
  if (mine.length === 0) return null;
  const oldestFirst = [...mine].sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : a.id < b.id ? -1 : 1));
  let longestDuration: CardioRec | null = null;
  let longestDistance: CardioRec | null = null;
  let bestPace: CardioRec | null = null;
  const series: CardioStats['series'] = { distance: [], pace: [], duration: [] };
  for (const r of oldestFirst) {
    const pace = paceOf(r.durationS, r.distanceM);
    if (r.durationS !== null && r.durationS > 0) {
      series.duration.push({ id: r.id, localDate: r.localDate, value: r.durationS });
      if (!longestDuration || r.durationS > longestDuration.value) longestDuration = { value: r.durationS, localDate: r.localDate, id: r.id };
    }
    if (r.distanceM !== null && r.distanceM > 0) {
      series.distance.push({ id: r.id, localDate: r.localDate, value: r.distanceM });
      if (!longestDistance || r.distanceM > longestDistance.value) longestDistance = { value: r.distanceM, localDate: r.localDate, id: r.id };
    }
    if (pace !== null) {
      series.pace.push({ id: r.id, localDate: r.localDate, value: pace });
      if ((r.distanceM as number) >= CARDIO_RULES.paceRecordMinDistanceM && (!bestPace || pace < bestPace.value)) bestPace = { value: pace, localDate: r.localDate, id: r.id };
    }
  }
  const sessions: CardioSession[] = [...oldestFirst].reverse().map((r) => ({ ...r, paceSPerKm: paceOf(r.durationS, r.distanceM), isLongest: longestDistance?.id === r.id || (longestDistance === null && longestDuration?.id === r.id) }));
  return { exerciseId, sessions, records: { longestDuration, longestDistance, bestPace }, series };
}

/** The points of the last 3 months / year (counted back from `today`, a Vilnius day), or all. */
export function cardioInRange(points: CardioPoint[], range: CardRange, today: string): CardioPoint[] {
  if (range === 'all') return points;
  const from = dayNumber(today) - (range === '3m' ? 92 : 365);
  return points.filter((p) => dayNumber(p.localDate) >= from);
}

/** 372 → "6:12" (minutes and seconds per kilometre). */
export const formatPace = (sPerKm: number): string => `${Math.floor(sPerKm / 60)}:${String(sPerKm % 60).padStart(2, '0')}`;
