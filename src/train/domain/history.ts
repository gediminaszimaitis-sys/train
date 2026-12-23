/** The history list: what a row is, how rows are grouped by year, month and day, searched, and put into a calendar. Pure. */
import { normalizeSearch } from './numbers';

/** One row of the view `train_history_summary`: a workout, or cardio that is not inside a workout. */
export type HistoryRow = {
  kind: 'workout' | 'cardio';
  id: string;
  local_date: string; // YYYY-MM-DD, Europe/Vilnius
  started_at: string;
  ended_at: string | null;
  status: string;
  name: string | null;
  note: string | null;
  duration_s: number | null;
  source: string;
  revision: number;
  rpe: number | null;
  exercise_count: number;
  exercise_ids: string[];
  set_count: number;
  working_sets: number;
  cardio_count: number;
  has_pain: boolean;
  cardio_type: string | null;
  distance_m: number | null;
  avg_hr: number | null;
};

export type ExerciseName = { id: string; name: string; kind: string; loadKind: string; /** The equipment's own step (train_exercises.step_kg). */ stepKg: number | null; aliases: string[]; /** Catalogue English name (null: none). */ nameEn?: string | null; /** Catalogue category (stretching, cardio, strength...). */ category?: string | null; equipment?: string | null; movement?: string | null };
export type NameIndex = Map<string, ExerciseName>;

export const indexNames = (list: ExerciseName[]): NameIndex => new Map(list.map((e) => [e.id, e]));

export const yearOf = (date: string): number => Number(date.slice(0, 4));
export const monthOf = (date: string): number => Number(date.slice(5, 7));

/** Years that have at least one row, newest first. */
export function yearsWithRows(rows: HistoryRow[]): number[] {
  return [...new Set(rows.map((r) => yearOf(r.local_date)))].sort((a, b) => b - a);
}

/** Months (1-12) of a year that have rows, with the number of rows, in calendar order. */
export function monthsWithRows(rows: HistoryRow[], year: number): { month: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const r of rows) if (yearOf(r.local_date) === year) counts.set(monthOf(r.local_date), (counts.get(monthOf(r.local_date)) ?? 0) + 1);
  return [...counts.entries()].map(([month, count]) => ({ month, count })).sort((a, b) => a.month - b.month);
}

/** The month shown first for a year: the newest one that has rows; null when the year has none. */
export function latestMonth(rows: HistoryRow[], year: number): number | null {
  const months = monthsWithRows(rows, year);
  return months.length === 0 ? null : months[months.length - 1].month;
}

export const rowsOfMonth = (rows: HistoryRow[], year: number, month: number): HistoryRow[] =>
  rows.filter((r) => yearOf(r.local_date) === year && monthOf(r.local_date) === month);

export const rowsOfDay = (rows: HistoryRow[], date: string): HistoryRow[] => rows.filter((r) => r.local_date === date);

/** Rows per day number (1-31) of a month. */
export function dayCounts(rows: HistoryRow[], year: number, month: number): Record<number, number> {
  const out: Record<number, number> = {};
  for (const r of rowsOfMonth(rows, year, month)) {
    const d = Number(r.local_date.slice(8, 10));
    out[d] = (out[d] ?? 0) + 1;
  }
  return out;
}

export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Weeks of a month, Monday first; null where the week has no day of this month. */
export function calendarWeeks(year: number, month: number): (number | null)[][] {
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // Monday = 0
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export const dateOf = (year: number, month: number, day: number): string =>
  `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** Everything a row can be found by, without diacritics and lower-cased: its name, note, date, exercise names and Hevy names. */
export function searchText(row: HistoryRow, names: NameIndex): string {
  const parts: string[] = [row.name ?? '', row.note ?? '', row.local_date];
  for (const id of row.exercise_ids) {
    const e = names.get(id);
    if (e) parts.push(e.name, ...e.aliases);
  }
  return normalizeSearch(parts.join(' \n '));
}

/** Every word of the query must be found somewhere in the row; "stangos spaud" finds "Štangos spaudimas gulint". */
export function searchRows(rows: HistoryRow[], query: string, names: NameIndex): HistoryRow[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((r) => {
    const text = searchText(r, names);
    return words.every((w) => text.includes(w));
  });
}

/** "2026-12-19 14:05" in Vilnius time. */
export function formatVilniusDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

// ---------------------------------------------------------------- one workout

export type DetailSet = {
  id: string;
  position: number;
  set_type: string;
  weight_kg: number | null;
  reps: number | null;
  duration_s: number | null;
  rpe: number | null;
  /** When the set was recorded; read when a workout is opened for editing (a save must send it back). */
  completed_at?: string | null;
};
export type DetailExercise = {
  id: string;
  exercise_id: string;
  position: number;
  superset_group: number | null;
  note: string | null;
  pain: boolean;
  sets: DetailSet[];
};
export type DetailCardio = {
  id: string;
  exercise_id: string;
  type: string | null;
  started_at: string;
  duration_s: number | null;
  distance_m: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  rpe: number | null;
  source?: string;
  external_key?: string | null;
  import_id?: string | null;
};
export type WorkoutDetail = {
  kind: 'workout';
  id: string;
  revision: number;
  name: string | null;
  local_date: string;
  started_at: string;
  ended_at: string | null;
  session_rpe: number | null;
  note: string | null;
  source: string;
  routine_id?: string | null;
  external_key?: string | null;
  import_id?: string | null;
  exercises: DetailExercise[];
  cardio: DetailCardio[];
};
export type CardioDetail = DetailCardio & { kind: 'cardio'; revision: number; local_date: string; source: string };
export type Detail = WorkoutDetail | CardioDetail;

type ExerciseRecord = Omit<DetailExercise, 'sets'> & { workout_id?: string };
type SetRecord = DetailSet & { workout_exercise_id: string };

/** Puts the separately read pieces of a workout together, in the order the owner saw them. */
export function assembleWorkout(
  w: Omit<WorkoutDetail, 'kind' | 'exercises' | 'cardio'>,
  exercises: ExerciseRecord[],
  sets: SetRecord[],
  cardio: DetailCardio[],
): WorkoutDetail {
  const byPos = <T extends { position: number; id: string }>(a: T, b: T) => a.position - b.position || (a.id < b.id ? -1 : 1);
  return {
    ...w,
    kind: 'workout',
    exercises: [...exercises].sort(byPos).map((e) => ({
      id: e.id, exercise_id: e.exercise_id, position: e.position, superset_group: e.superset_group, note: e.note, pain: e.pain,
      sets: sets.filter((s) => s.workout_exercise_id === e.id).map((s) => ({
        id: s.id, position: s.position, set_type: s.set_type, weight_kg: s.weight_kg, reps: s.reps, duration_s: s.duration_s, rpe: s.rpe,
        ...(s.completed_at !== undefined ? { completed_at: s.completed_at } : {}),
      })).sort(byPos),
    })),
    cardio: [...cardio].sort((a, b) => (a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : a.id < b.id ? -1 : 1)),
  };
}
