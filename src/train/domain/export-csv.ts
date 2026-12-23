/**
 * The CSV export (H3): for reading in a spreadsheet. One row per SET and one per cardio record. Unknown is an empty cell
 * (never 0), numbers have a dot, the text is UTF-8 (a byte order mark is added so Excel reads the Lithuanian letters).
 * Deleted workouts, exercises, sets and cardio are left out; they are in the JSON copy.
 */
import type { Row } from './backup';
import { formatVilniusDateTime } from './history';

export const CSV_COLUMNS = [
  'data', 'pradžia', 'pabaiga', 'treniruotė', 'įrašas', 'pratimas', 'serijos_nr', 'tipas', 'svoris_kg', 'pakartojimai', 'trukmė_s', 'RPE',
  'atstumas_m', 'pulsas_vid', 'pulsas_maks', 'pastaba', 'treniruotės_pastaba', 'skausmas', 'šaltinis',
] as const;

export type CsvSource = { tables: Record<string, Row[]>; shared_exercises?: Row[] };

const live = (r: Row): boolean => r.deleted_at === null || r.deleted_at === undefined;
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const cmp = (a: unknown, b: unknown): number => String(a ?? '').localeCompare(String(b ?? ''));
const byPosition = (a: Row, b: Row): number => (numOrNull(a.position) ?? 0) - (numOrNull(b.position) ?? 0) || cmp(a.created_at, b.created_at) || cmp(a.id, b.id);

/** A text cell the spreadsheet would read as a formula gets an apostrophe in front (`=1+1` is shown as text). */
export const safeText = (s: string): string => (/^[=+@\t\r]/.test(s) || /^-(?!\d)/.test(s) ? `'${s}` : s);

export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const hhmm = (iso: string | null): string => (iso ? formatVilniusDateTime(iso).slice(11) : '');

export function buildCsv(src: CsvSource): string {
  const t = src.tables;
  const names = new Map<string, string>();
  for (const e of [...(src.shared_exercises ?? []), ...(t.train_exercises ?? [])]) names.set(String(e.id), String(e.name_lt ?? ''));
  const nameOf = (id: unknown): string => names.get(String(id)) ?? '';

  const workouts = (t.train_workouts ?? []).filter(live).sort((a, b) => cmp(a.started_at, b.started_at) || cmp(a.id, b.id));
  const wexByWorkout = new Map<string, Row[]>();
  for (const e of (t.train_workout_exercises ?? []).filter(live)) wexByWorkout.set(String(e.workout_id), [...(wexByWorkout.get(String(e.workout_id)) ?? []), e]);
  const setsByEx = new Map<string, Row[]>();
  for (const s of (t.train_sets ?? []).filter(live)) setsByEx.set(String(s.workout_exercise_id), [...(setsByEx.get(String(s.workout_exercise_id)) ?? []), s]);
  const cardio = (t.train_cardio ?? []).filter(live);
  const cardioByWorkout = new Map<string, Row[]>();
  for (const c of cardio) if (c.workout_id) cardioByWorkout.set(String(c.workout_id), [...(cardioByWorkout.get(String(c.workout_id)) ?? []), c]);

  type Item = { key: string; cells: (string | number | null)[] };
  const items: Item[] = [];
  const cardioRow = (c: Row, w: Row | null): Item => {
    const started = str(c.started_at) ?? '';
    const dur = numOrNull(c.duration_s);
    const end = dur === null || !started ? null : new Date(Date.parse(started) + dur * 1000).toISOString();
    return {
      key: `${w ? str(w.started_at) : started}|${w ? '1' : '0'}|${started}|${String(c.id)}`,
      cells: [
        str(c.local_date), hhmm(started), hhmm(w ? str(w.ended_at) : end), w ? safeText(str(w.name) ?? '') : '', 'kardio', safeText(nameOf(c.exercise_id)), null, str(c.type),
        null, null, dur, numOrNull(c.rpe), numOrNull(c.distance_m), numOrNull(c.avg_hr), numOrNull(c.max_hr), null, w ? safeText(str(w.note) ?? '') : '', null, str(c.source) ?? '',
      ],
    };
  };
  for (const w of workouts) {
    const start = str(w.started_at) ?? '';
    const exs = (wexByWorkout.get(String(w.id)) ?? []).sort(byPosition);
    exs.forEach((e, ei) => {
      (setsByEx.get(String(e.id)) ?? []).sort(byPosition).forEach((s, si) => {
        items.push({
          key: `${start}|0|${String(ei).padStart(5, '0')}|${String(si).padStart(5, '0')}`,
          cells: [
            str(w.local_date), hhmm(start), hhmm(str(w.ended_at)), safeText(str(w.name) ?? ''), 'serija', safeText(nameOf(e.exercise_id)), si + 1, str(s.set_type),
            numOrNull(s.weight_kg), numOrNull(s.reps), numOrNull(s.duration_s), numOrNull(s.rpe), null, null, null,
            safeText(str(e.note) ?? ''), safeText(str(w.note) ?? ''), e.pain === true ? 'taip' : 'ne', str(w.source) ?? '',
          ],
        });
      });
    });
    for (const c of (cardioByWorkout.get(String(w.id)) ?? []).sort((a, b) => cmp(a.started_at, b.started_at))) items.push({ ...cardioRow(c, w), key: `${start}|1|${String(c.started_at)}|${String(c.id)}` });
  }
  for (const c of cardio.filter((c) => !c.workout_id)) items.push(cardioRow(c, null));
  items.sort((a, b) => cmp(a.key, b.key));
  const lines = [CSV_COLUMNS.join(','), ...items.map((i) => i.cells.map((c) => csvCell(c)).join(','))];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export const csvFileName = (now: Date): string => `train-treniruotes-${now.toISOString().slice(0, 10)}.csv`;
