/**
 * "What would the rule have suggested?" over a whole history. Reads the app's own CSV export (H3, `export-csv.ts`) and, for
 * every workout of every exercise, asks `suggest` what it would have said BEFORE the next workout and compares that with what
 * was really done next. Read-only: nothing is saved or sent. Pure; the script `scripts/suggest-history.mjs` only reads the file.
 */
import { parseCsv } from './csv';
import { parseDecimal } from './numbers';
import { suggest, type Suggestion, type SuggestionSession, type SuggestionSet } from './suggestion';
import type { SetType } from './metrics';

export type ReplayExercise = { name: string; kind: string; loadKind: string; stepKg: number | null };
export type ReplayRow = {
  exercise: string;
  /** The workout the suggestion was made after. */
  date: string;
  done: { weight: number | null; reps: number[]; rpe: (number | null)[] };
  suggestion: Suggestion;
  /** What was really done in the next workout of this exercise; `null` for the last one (the suggestion is for "now"). */
  next: { date: string; weight: number | null; reps: number[] } | null;
  /** The next workout followed the suggestion: same weight, and at least the suggested reps in every top set. */
  followed: boolean | null;
};

const SET_TYPES = new Set<string>(['normal', 'warmup', 'drop', 'failure']);

/**
 * `exercise name -> its sessions`, oldest first, from the CSV export; and the dates of ALL workouts (strength sets and cardio
 * records, any exercise), which the break rule needs. Rows that are not sets are skipped for the sessions.
 */
export function sessionsFromExportCsv(text: string): { sessions: Map<string, SuggestionSession[]>; allDates: string[] } | { error: string } {
  const parsed = parseCsv(text.replace(/^\uFEFF/, ''));
  if ('error' in parsed) return { error: parsed.error };
  const [header, ...rows] = parsed.rows;
  if (!header) return { error: 'empty' };
  const col = (name: string) => header.indexOf(name);
  const need = ['data', 'pradžia', 'įrašas', 'pratimas', 'serijos_nr', 'tipas', 'svoris_kg', 'pakartojimai', 'RPE', 'skausmas'].map((n) => [n, col(n)] as const);
  const missing = need.find(([, i]) => i < 0);
  if (missing) return { error: `missing column ${missing[0]}` };
  const [cDate, cStart, cKind, cName, cNo, cType, cWeight, cReps, cRpe, cPain] = need.map(([, i]) => i);
  const num = (v: string | undefined): number | null => (v === undefined || v === '' ? null : parseDecimal(v.replace(',', '.')));

  type Acc = { key: string; localDate: string; sets: { no: number; set: SuggestionSet }[]; pain: boolean };
  const byExercise = new Map<string, Map<string, Acc>>();
  const dates = new Set<string>();
  for (const r of rows) {
    if ((r[cKind] === 'serija' || r[cKind] === 'kardio') && r[cDate] !== '') dates.add(r[cDate]);
    if (r[cKind] !== 'serija' || r[cName] === '') continue;
    const type = r[cType];
    if (!SET_TYPES.has(type)) continue;
    const name = r[cName];
    const key = `${r[cDate]}|${r[cStart]}`;
    const perEx = byExercise.get(name) ?? new Map<string, Acc>();
    const acc = perEx.get(key) ?? { key, localDate: r[cDate], sets: [], pain: false };
    acc.sets.push({ no: num(r[cNo]) ?? acc.sets.length + 1, set: { type: type as SetType, weight: num(r[cWeight]), reps: num(r[cReps]), rpe: num(r[cRpe]) } });
    if (r[cPain] === 'taip') acc.pain = true;
    perEx.set(key, acc);
    byExercise.set(name, perEx);
  }
  const sessions = new Map<string, SuggestionSession[]>();
  for (const [name, perEx] of byExercise) {
    const list = [...perEx.values()].sort((a, b) => a.key.localeCompare(b.key));
    sessions.set(name, list.map((a) => ({ localDate: a.localDate, pain: a.pain, sets: a.sets.sort((x, y) => x.no - y.no).map((x) => x.set) })));
  }
  return { sessions, allDates: [...dates].sort() };
}

const topOf = (s: SuggestionSession, weighted: boolean): { weight: number | null; reps: number[]; rpe: (number | null)[] } => {
  const work = s.sets.filter((x) => (x.type === 'normal' || x.type === 'failure') && x.reps !== null && x.reps >= 1);
  if (!weighted) return { weight: null, reps: work.map((x) => x.reps as number), rpe: work.map((x) => x.rpe) };
  const w = work.filter((x) => x.weight !== null && x.weight > 0);
  if (w.length === 0) return { weight: null, reps: [], rpe: [] };
  const heaviest = Math.max(...w.map((x) => x.weight as number));
  const t = w.filter((x) => x.weight === heaviest);
  return { weight: heaviest, reps: t.map((x) => x.reps as number), rpe: t.map((x) => x.rpe) };
};

/**
 * For each workout of the exercise: the suggestion after it (using only that workout and the ones before it, so the rule never
 * sees the future) and whether the next workout followed it. The last row is the suggestion for "now" (`today`).
 */
export function replayExercise(ex: ReplayExercise, oldestFirst: SuggestionSession[], allDates: string[], today: string, opt: { repMin?: number | null; repMax?: number | null; targetRpe?: number | null } = {}): ReplayRow[] {
  const weighted = ex.loadKind === 'external' || ex.loadKind === 'per_hand';
  const out: ReplayRow[] = [];
  for (let i = 0; i < oldestFirst.length; i++) {
    const nextSession = oldestFirst[i + 1];
    const sessions = oldestFirst.slice(0, i + 1).reverse();
    const asOf = nextSession ? nextSession.localDate : today;
    // the latest workout of any kind BEFORE the next workout of this exercise (for "now": up to today)
    const before = allDates.filter((d) => (nextSession ? d < asOf : d <= asOf));
    const lastAnyDate = before.length > 0 ? before[before.length - 1] : oldestFirst[i].localDate;
    const suggestion = suggest({ kind: ex.kind, loadKind: ex.loadKind, sessions, today: asOf, lastAnyDate, stepKg: ex.stepKg, ...opt });
    const next = nextSession ? topOf(nextSession, weighted) : null;
    let followed: boolean | null = null;
    if (next && suggestion.reps.length > 0) {
      const sameWeight = suggestion.weight === null || next.weight === suggestion.weight;
      const enough = next.reps.length >= suggestion.reps.length && suggestion.reps.every((r, k) => next.reps[k] >= r);
      followed = sameWeight && enough;
    }
    out.push({
      exercise: ex.name, date: oldestFirst[i].localDate, done: topOf(oldestFirst[i], weighted), suggestion,
      next: next && nextSession ? { date: nextSession.localDate, weight: next.weight, reps: next.reps } : null, followed,
    });
  }
  return out;
}
