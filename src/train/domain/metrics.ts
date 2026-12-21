import { roundTo } from './numbers';

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';
export type Muscle =
  | 'chest' | 'back' | 'biceps' | 'triceps' | 'front_delt' | 'side_delt' | 'rear_delt'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'abs' | 'forearms' | 'lower_back'
  | 'hip_flexors' | 'obliques' | 'adductors' | 'abductors' | 'neck'; // the same list as the database check (TR-1.7 added the last three)

export type SetResult = { type: SetType; weight: number | null; reps: number | null; rpe: number | null };

/** Warm-up sets do not count towards load or records (SPEC L4). */
export const isWorkingSet = (s: { type: SetType }): boolean => s.type !== 'warmup';

/** Epley estimate, rules v1: working sets with a weight and 1-15 reps. */
export function e1rm(weight: number | null, reps: number | null): number | null {
  if (weight === null || reps === null || weight <= 0 || reps < 1 || reps > 15) return null;
  return roundTo(weight * (1 + reps / 30), 1);
}

export function bestE1rm(sets: SetResult[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    if (!isWorkingSet(s)) continue;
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

export type MuscleMap = { primary: Muscle; secondary: Muscle[] };

/** Working sets per muscle: primary 1, secondary 0.5 (SPEC T2). */
export function weeklyMuscleSets(
  workouts: { date: string; exercises: { exerciseId: string; sets: SetResult[] }[] }[],
  weekStart: string,
  muscles: (exerciseId: string) => MuscleMap | undefined,
): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  for (const w of workouts) {
    if (weekStartOf(w.date) !== weekStart) continue;
    for (const ex of w.exercises) {
      const m = muscles(ex.exerciseId);
      if (!m) continue;
      const n = ex.sets.filter(isWorkingSet).length;
      if (n === 0) continue;
      out[m.primary] = (out[m.primary] ?? 0) + n;
      for (const s of m.secondary) out[s] = (out[s] ?? 0) + n * 0.5;
    }
  }
  return out;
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
