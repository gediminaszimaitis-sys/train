/**
 * Cardio (C1). Pure rules, in the database's own units: time in SECONDS, distance in METRES. Anything unknown is `null`
 * (never 0): a duration or a distance of 0 means "not known", and then there is no pace and no speed.
 */
import { formatDecimal, parseDecimal } from './numbers';

export type CardioKind = 'running' | 'cycling' | 'walking';
export type CardioType = 'easy' | 'tempo' | 'interval' | 'long';
export const CARDIO_TYPES: readonly CardioType[] = ['easy', 'tempo', 'interval', 'long'];

export const MIN_HR = 30;
export const MAX_HR = 250;
const MAX_DURATION_S = 48 * 3600;
const MAX_DISTANCE_M = 5_000_000; // 5000 km

const known = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Pace in seconds per km, or null when the duration or the distance is unknown. */
export function paceSecPerKm(durationS: number | null, distanceM: number | null): number | null {
  if (!known(durationS) || !known(distanceM)) return null;
  return durationS / (distanceM / 1000);
}

/** Average speed in km/h, or null when the duration or the distance is unknown. */
export function speedKmh(durationS: number | null, distanceM: number | null): number | null {
  if (!known(durationS) || !known(distanceM)) return null;
  return distanceM / 1000 / (durationS / 3600);
}

/** Running and walking show pace, cycling shows speed. */
export function cardioMetricKind(kind: CardioKind): 'pace' | 'speed' {
  return kind === 'cycling' ? 'speed' : 'pace';
}

/** Which kind an exercise is, from its English (catalogue) name; anything that is not cycling is shown as a pace. */
export function cardioKindOf(nameEn: string | null | undefined): CardioKind {
  const n = (nameEn ?? '').toLowerCase();
  if (/cycl|bike|biking/.test(n)) return 'cycling';
  if (/walk/.test(n)) return 'walking';
  return 'running';
}

const two = (n: number) => String(n).padStart(2, '0');

/** 3725 -> "1:02:05", 312 -> "5:12". */
export function formatDuration(totalS: number | null): string {
  if (!known(totalS)) return '';
  const s = Math.round(totalS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** Pace as "5:12 /km" text part ("5:12"); speed as "24,5". */
export const formatPace = (secPerKm: number): string => formatDuration(Math.round(secPerKm));
export const formatSpeed = (kmh: number): string => formatDecimal(Math.round(kmh * 10) / 10);

/** True when the text is a bare number that was read as minutes (the form tells how it was understood). */
export const isBareMinutes = (text: string): boolean => /^\s*\d{1,4}\s*$/.test(text);

export type Parsed<T> = { ok: true; value: T | null } | { ok: false };

/** "mm:ss" or "h:mm:ss" (minutes and seconds under 60 when hours are given); a bare whole number is MINUTES ("45" = 45:00). Empty or 0 = unknown (null). */
export function parseDuration(text: string): Parsed<number> {
  const t = text.trim();
  if (t === '') return { ok: true, value: null };
  if (/^\d{1,4}$/.test(t)) {
    const total = Number(t) * 60;
    if (total > MAX_DURATION_S) return { ok: false };
    return { ok: true, value: total === 0 ? null : total };
  }
  const m = /^(?:(\d{1,3}):)?(\d{1,3}):(\d{1,2})$/.exec(t);
  if (!m) return { ok: false };
  const h = m[1] === undefined ? 0 : Number(m[1]);
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (sec > 59) return { ok: false };
  if (m[1] !== undefined && min > 59) return { ok: false };
  const total = h * 3600 + min * 60 + sec;
  if (total > MAX_DURATION_S) return { ok: false };
  return { ok: true, value: total === 0 ? null : total };
}

/** Distance typed in km (comma or dot) -> metres, to 0.1 m. Empty or 0 = unknown (null). */
export function parseDistanceKm(text: string): Parsed<number> {
  const t = text.trim();
  if (t === '') return { ok: true, value: null };
  const km = parseDecimal(t);
  if (km === null) return { ok: false };
  const m = Math.round(km * 10_000) / 10; // metres, one decimal
  if (m > MAX_DISTANCE_M) return { ok: false };
  return { ok: true, value: m === 0 ? null : m };
}

/** Heart rate: a whole number 30–250. Empty = unknown. 0 is not a heart rate: unknown (null). */
export function parseHr(text: string): Parsed<number> {
  const t = text.trim();
  if (t === '') return { ok: true, value: null };
  if (!/^\d{1,3}$/.test(t)) return { ok: false };
  const n = Number(t);
  if (n === 0) return { ok: true, value: null };
  return n >= MIN_HR && n <= MAX_HR ? { ok: true, value: n } : { ok: false };
}

/** RPE 1–10 in steps of 0.5; comma or dot. Empty = unknown. */
export function parseRpe(text: string): Parsed<number> {
  const t = text.trim();
  if (t === '') return { ok: true, value: null };
  const n = parseDecimal(t);
  if (n === null || n < 1 || n > 10 || Math.round(n * 2) !== n * 2) return { ok: false };
  return { ok: true, value: n };
}

export const distanceKmText = (m: number | null): string => (known(m) ? (m / 1000).toFixed(4).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',') : '');

/** The cardio record the server saves (`train_save_cardio`), without the revision and change id. */
export type CardioRecord = {
  id: string;
  exercise_id: string;
  type: CardioType | null;
  started_at: string;
  duration_s: number | null;
  distance_m: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  rpe: number | null;
};

export type CardioForm = {
  exerciseId: string | null;
  type: CardioType | null;
  /** Vilnius date "2026-12-22" and time "18:05" (the caller turns them into an instant). */
  duration: string;
  distanceKm: string;
  avgHr: string;
  maxHr: string;
  rpe: string;
};

export type CardioField = 'exercise' | 'duration' | 'distance' | 'avgHr' | 'maxHr' | 'rpe' | 'time';
export type FormResult =
  | { ok: true; values: Pick<CardioRecord, 'exercise_id' | 'type' | 'duration_s' | 'distance_m' | 'avg_hr' | 'max_hr' | 'rpe'> }
  | { ok: false; errors: Partial<Record<CardioField, 'required' | 'invalid' | 'max_below_avg'>> };

/** Checks the typed form. A record needs an exercise and at least ONE number (a duration, a distance or a heart rate). */
export function readForm(f: CardioForm): FormResult {
  const errors: Partial<Record<CardioField, 'required' | 'invalid' | 'max_below_avg'>> = {};
  if (!f.exerciseId) errors.exercise = 'required';
  const dur = parseDuration(f.duration);
  const dist = parseDistanceKm(f.distanceKm);
  const avg = parseHr(f.avgHr);
  const max = parseHr(f.maxHr);
  const rpe = parseRpe(f.rpe);
  if (!dur.ok) errors.duration = 'invalid';
  if (!dist.ok) errors.distance = 'invalid';
  if (!avg.ok) errors.avgHr = 'invalid';
  if (!max.ok) errors.maxHr = 'invalid';
  if (!rpe.ok) errors.rpe = 'invalid';
  if (avg.ok && max.ok && avg.value !== null && max.value !== null && max.value < avg.value) errors.maxHr = 'max_below_avg';
  if (Object.keys(errors).length > 0 || !dur.ok || !dist.ok || !avg.ok || !max.ok || !rpe.ok) return { ok: false, errors };
  if (dur.value === null && dist.value === null && avg.value === null && max.value === null) return { ok: false, errors: { duration: 'required' } };
  return { ok: true, values: { exercise_id: f.exerciseId as string, type: f.type, duration_s: dur.value, distance_m: dist.value, avg_hr: avg.value, max_hr: max.value, rpe: rpe.value } };
}

/** The form for an existing record. */
export const formOf = (c: Pick<CardioRecord, 'exercise_id' | 'type' | 'duration_s' | 'distance_m' | 'avg_hr' | 'max_hr' | 'rpe'>): CardioForm => ({
  exerciseId: c.exercise_id, type: c.type, duration: formatDuration(c.duration_s), distanceKm: distanceKmText(c.distance_m),
  avgHr: c.avg_hr === null ? '' : String(c.avg_hr), maxHr: c.max_hr === null ? '' : String(c.max_hr), rpe: c.rpe === null ? '' : formatDecimal(c.rpe),
});
