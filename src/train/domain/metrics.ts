import { roundTo } from './numbers';

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';
export type Muscle =
  | 'chest' | 'back' | 'biceps' | 'triceps' | 'front_delt' | 'side_delt' | 'rear_delt'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'abs' | 'forearms' | 'lower_back'
  | 'hip_flexors' | 'obliques' | 'adductors' | 'abductors' | 'neck' | 'traps'; // the same list as the database check (TR-1.7 added adductors, abductors and neck)

export type SetResult = { type: SetType; weight: number | null; reps: number | null; rpe: number | null };

/** Warm-up sets do not count towards load or records (SPEC L4). */
export const isWorkingSet = (s: { type: SetType }): boolean => s.type !== 'warmup';

/**
 * Epley estimate, rules v1: a weight and 1-15 reps. One rep is the weight itself (the formula would add a third of a rep
 * to a lift that is already a maximum). The set kind is decided by the caller (`isRecordSet`).
 */
export function e1rm(weight: number | null, reps: number | null): number | null {
  if (weight === null || reps === null || weight <= 0 || reps < 1 || reps > 15) return null;
  if (reps === 1) return roundTo(weight, 1);
  return roundTo(weight * (1 + reps / 30), 1);
}

/** Records and the estimate come from normal and to-failure sets only: not warm-ups, and not drop sets (lighter weight, tired muscle). */
export const isRecordSet = (s: { type: SetType }): boolean => s.type === 'normal' || s.type === 'failure';

export function bestE1rm(sets: SetResult[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    if (!isRecordSet(s)) continue;
    const v = e1rm(s.weight, s.reps);
    if (v !== null && (best === null || v > best)) best = v;
  }
  return best;
}

/** Monday of the week containing the given YYYY-MM-DD date. */
export function weekStartOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  const dayFromMonday = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dayFromMonday);
  return t.toISOString().slice(0, 10);
}

/** Load = session RPE x minutes. Unknown RPE or duration gives null, never 0. */
export function sessionLoad(sessionRpe: number | null, minutes: number | null): number | null {
  if (sessionRpe === null || minutes === null || minutes < 1) return null;
  return roundTo(sessionRpe * minutes, 1);
}

/** "60 × 12, 12, 12 · RPE 8,5" – groups equal weights; RPE of the last set that has one. */
export function formatLastTime(sets: SetResult[], fmt: (n: number | null) => string): string {
  const work = sets.filter(isWorkingSet);
  if (work.length === 0) return '';
  const groups: { weight: number | null; reps: (number | null)[] }[] = [];
  for (const s of work) {
    const g = groups[groups.length - 1];
    if (g && g.weight === s.weight) g.reps.push(s.reps);
    else groups.push({ weight: s.weight, reps: [s.reps] });
  }
  const text = groups
    .map((g) => `${g.weight === null ? '–' : fmt(g.weight)} × ${g.reps.map((r) => (r === null ? '–' : String(r))).join(', ')}`)
    .join(' · ');
  const rpe = [...work].reverse().find((s) => s.rpe !== null)?.rpe ?? null;
  return `${text} · RPE ${rpe === null ? '–' : fmt(rpe)}`;
}
