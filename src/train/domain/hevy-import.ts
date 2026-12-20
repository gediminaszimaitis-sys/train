import { toUnits, unitsToText } from './decimal';
import { parseCsv } from './csv';
import { hevyKeyOf, localDateOf, parseHevyTime } from './vilnius-time';
import { uuidV5 } from './uuid-v5';

/**
 * Reading a Hevy CSV and planning the import. Pure: no screen, no database. The screen shows the plan, the owner confirms,
 * and only then are the prepared workouts sent (one train_save_workout call each).
 */

export const HEVY_COLUMNS = [
  'title', 'start_time', 'end_time', 'description', 'exercise_title', 'superset_id', 'exercise_notes', 'set_index',
  'set_type', 'weight_kg', 'reps', 'distance_km', 'duration_seconds', 'rpe',
] as const;

// Same limits as the database (supabase/migrations/20261219100000_train_data_model.sql).
export const LIMITS = { weightMax: 1000n * 1000n, repsMax: 1000, distanceMaxM: 99_999_999n } as const;
const IMPORT_NAMESPACE = '9b2d7a40-5c1f-4d6e-8a33-7e1c0f4b6d22';
const SET_TYPES: Record<string, 'normal' | 'warmup' | 'drop' | 'failure'> = { normal: 'normal', warmup: 'warmup', dropset: 'drop', failure: 'failure' };

export type Kind = 'strength' | 'time' | 'cardio';
export type CatalogueEntry = { exerciseId: string; kind: Kind; loadKind: string; names: string[] };
export type ExerciseChoice = { type: 'exercise'; exerciseId: string; kind: Kind; loadKind: string } | { type: 'skip' };
export type ExistingState = 'present' | 'owner_deleted';

export type ProblemCode =
  | 'csv_quote' | 'header_units' | 'header_missing' | 'row_columns' | 'time_format' | 'end_missing' | 'end_before_start'
  | 'set_index' | 'set_type' | 'number_format' | 'weight_range' | 'weight_precision' | 'reps' | 'rpe' | 'duration'
  | 'distance_range' | 'distance_precision' | 'superset' | 'ambiguous_workout';
export type WarningCode =
  | 'time_gap' | 'time_ambiguous' | 'long_workout' | 'short_plank' | 'empty_set' | 'cardio_with_reps' | 'extra_columns'
  | 'note_differs' | 'time_without_duration' | 'superset_differs';
export type Issue<C> = { code: C; line: number; field?: string; value?: string; workoutKey?: string; exercise?: string };

export type HeaderCheck =
  | { ok: true; extra: string[] }
  | { ok: false; code: 'header_units'; columns: string[] }
  | { ok: false; code: 'header_missing'; columns: string[] };

/** Weights in pounds or distances in miles are refused, never converted. */
export function checkHeader(header: string[]): HeaderCheck {
  const names = header.map((h) => h.trim());
  const units = names.filter((n) => /(^|_)(lbs?|pounds?|miles?|mi|feet|ft)(_|$)/i.test(n));
  if (units.length > 0) return { ok: false, code: 'header_units', columns: units };
  const missing = HEVY_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length > 0) return { ok: false, code: 'header_missing', columns: [...missing] };
  return { ok: true, extra: names.filter((n) => !(HEVY_COLUMNS as readonly string[]).includes(n)) };
}

export type PlanSet = {
  id: string; position: number; set_type: string; weight_kg: string | null; reps: number | null; duration_s: number | null;
  rpe: string | null; completed_at: string;
};
export type SavePayload = {
  change_id: string;
  base_revision: null;
  workout: Record<string, string | null>;
  exercises: { id: string; exercise_id: string; position: number; superset_group: number | null; note: string | null; pain: false; sets: PlanSet[] }[];
  cardio: {
    id: string; exercise_id: string; type: null; started_at: string; duration_s: number | null; distance_m: string | null;
    avg_hr: null; max_hr: null; rpe: string | null; source: 'hevy'; import_id: string; external_key: string;
  }[];
};

export type WorkoutStatus = 'ready' | 'present' | 'owner_deleted' | 'blocked' | 'skipped';
export type PlannedWorkout = {
  key: string; title: string; startedAt: string | null; endedAt: string | null; localDate: string | null;
  status: WorkoutStatus; rows: number; problems: Issue<ProblemCode>[]; warnings: Issue<WarningCode>[];
  unmatched: string[]; payload: SavePayload | null;
};
export type Unmatched = { name: string; rows: number; workouts: number; guess: Kind };
export type Totals = {
  workouts: number; exercises: number; sets: number; cardio: number; sum_reps: bigint; sum_weight_milli: bigint;
  sum_set_duration_s: bigint; sum_cardio_duration_s: bigint; sum_cardio_distance_tenths: bigint;
};
export type ImportPlan = {
  header: HeaderCheck | { ok: false; code: 'csv_quote'; line: number };
  workouts: PlannedWorkout[]; // oldest first: the order they are sent in
  unmatched: Unmatched[];
  counts: {
    rows: number; workouts: number; ready: number; present: number; ownerDeleted: number; blocked: number; skipped: number;
    sets: number; exercises: number; cardio: number; hevyExercises: number; skippedRows: number; emptySets: number;
  };
  period: { from: string; to: string } | null;
  warmupSuggestions: { key: string; exercise: string; setPosition: number }[];
  problems: Issue<ProblemCode>[]; // of the workouts that would be imported
  warnings: Issue<WarningCode>[];
  canImport: boolean;
  totalsReady: Totals;
};

export type PlanInput = {
  csv: string;
  importId: string;
  catalogue: CatalogueEntry[];
  choices?: Record<string, ExerciseChoice>;
  existing?: Record<string, ExistingState>;
  skipKeys?: string[];
  markWarmups?: boolean;
};

/**
 * Ids come from the import AND the workout key. Continuing the same import reuses them (a repeated send is a duplicate,
 * never a second row); a new import after an undo gets new ones, because the rows of the undone import stay in the
 * database marked deleted and a deleted workout cannot be saved over.
 */
export function importIds(importId: string) {
  const id = (name: string) => uuidV5(`hevy|${importId}|${name}`, IMPORT_NAMESPACE);
  return {
    workout: (key: string) => id(key),
    change: (key: string) => id(`${key}|change`),
    exercise: (key: string, i: number) => id(`${key}|e${i}`),
    set: (key: string, i: number, j: number) => id(`${key}|e${i}|s${j}`),
    cardio: (key: string, k: number) => id(`${key}|c${k}`),
  };
}

/**
 * The id of an exercise made for a Hevy name during one import, fixed on the phone BEFORE it is created: if the answer
 * of the server is lost, creating it again finds the same row (a duplicate key means "already made"), never a second one.
 */
export function exerciseIdFor(importId: string, hevyName: string): string {
  return uuidV5(`hevy-new-exercise|${importId}|${hevyName.trim().toLowerCase()}`, IMPORT_NAMESPACE);
}

type RawRow = { line: number; cells: Record<string, string> };
type Instance = { name: string; ex: SavePayload['exercises'][number]; notes: Set<string>; groups: Set<string>; lastWeights: (bigint | null)[]; rpes: (number | null)[] };

const emptyTotals = (): Totals => ({
  workouts: 0, exercises: 0, sets: 0, cardio: 0, sum_reps: 0n, sum_weight_milli: 0n, sum_set_duration_s: 0n,
  sum_cardio_duration_s: 0n, sum_cardio_distance_tenths: 0n,
});

export function totalsOf(payloads: SavePayload[]): Totals {
  const t = emptyTotals();
  for (const p of payloads) {
    t.workouts++;
    for (const e of p.exercises) {
      t.exercises++;
      for (const s of e.sets) {
        t.sets++;
        if (s.reps !== null) t.sum_reps += BigInt(s.reps);
        if (s.weight_kg !== null) t.sum_weight_milli += (toUnits(s.weight_kg, 3) as { units: bigint }).units;
        if (s.duration_s !== null) t.sum_set_duration_s += BigInt(s.duration_s);
      }
    }
    for (const c of p.cardio) {
      t.cardio++;
      if (c.duration_s !== null) t.sum_cardio_duration_s += BigInt(c.duration_s);
      if (c.distance_m !== null) t.sum_cardio_distance_tenths += (toUnits(c.distance_m, 1) as { units: bigint }).units;
    }
  }
  return t;
}

export type ServerTotals = {
  workouts: number; exercises: number; sets: number; cardio: number; sum_reps: string | number | null;
  sum_weight_kg: string | number | null; sum_set_duration_s: string | number | null; sum_cardio_duration_s: string | number | null;
  sum_cardio_distance_m: string | number | null;
};
export type CheckLine = { field: keyof ServerTotals; expected: string; server: string; ok: boolean };

/** File against server, line by line. A missing sum (no rows) counts as 0. */
export function compareTotals(expected: Totals, server: ServerTotals): CheckLine[] {
  const num = (v: string | number | null) => (v === null ? '0' : String(v));
  const dec = (v: string | number | null, scale: number) => {
    const u = toUnits(num(v), scale);
    return u.ok ? unitsToText(u.units, scale) : `? ${v}`;
  };
  const lines: [keyof ServerTotals, string, string][] = [
    ['workouts', String(expected.workouts), String(server.workouts)],
    ['exercises', String(expected.exercises), String(server.exercises)],
    ['sets', String(expected.sets), String(server.sets)],
    ['cardio', String(expected.cardio), String(server.cardio)],
    ['sum_reps', expected.sum_reps.toString(), num(server.sum_reps)],
    ['sum_weight_kg', unitsToText(expected.sum_weight_milli, 3), dec(server.sum_weight_kg, 3)],
    ['sum_set_duration_s', expected.sum_set_duration_s.toString(), num(server.sum_set_duration_s)],
    ['sum_cardio_duration_s', expected.sum_cardio_duration_s.toString(), num(server.sum_cardio_duration_s)],
    ['sum_cardio_distance_m', unitsToText(expected.sum_cardio_distance_tenths, 1), dec(server.sum_cardio_distance_m, 1)],
  ];
  return lines.map(([field, e, s]) => ({ field, expected: e, server: s, ok: e === s }));
}

function guessKind(rows: RawRow[]): Kind {
  if (rows.some((r) => r.cells.distance_km !== '')) return 'cardio';
  if (rows.every((r) => r.cells.reps === '' && r.cells.duration_seconds !== '')) return 'time';
  return 'strength';
}

export function planImport(input: PlanInput): ImportPlan {
  const base: ImportPlan = {
    header: { ok: true, extra: [] }, workouts: [], unmatched: [], period: null, warmupSuggestions: [], problems: [], warnings: [],
    canImport: false, totalsReady: emptyTotals(),
    counts: { rows: 0, workouts: 0, ready: 0, present: 0, ownerDeleted: 0, blocked: 0, skipped: 0, sets: 0, exercises: 0, cardio: 0, hevyExercises: 0, skippedRows: 0, emptySets: 0 },
  };
  const parsed = parseCsv(input.csv);
  if ('error' in parsed) return { ...base, header: { ok: false, code: 'csv_quote', line: parsed.line } };
  const [headerRow, ...dataRows] = parsed.rows;
  if (!headerRow) return { ...base, header: { ok: false, code: 'header_missing', columns: [...HEVY_COLUMNS] } };
  const header = checkHeader(headerRow);
  if (!header.ok) return { ...base, header };
  const names = headerRow.map((h) => h.trim());
  const warnings: Issue<WarningCode>[] = header.extra.length ? [{ code: 'extra_columns', line: 1, value: header.extra.join(', ') }] : [];

  const catalogue = new Map<string, CatalogueEntry>();
  for (const e of input.catalogue) for (const n of e.names) catalogue.set(n.trim().toLowerCase(), e);
  const choices = input.choices ?? {};
  const existing = input.existing ?? {};
  const skipKeys = new Set(input.skipKeys ?? []);
  const ids = importIds(input.importId);

  // Rows → workouts (by the start time as written), in file order.
  const groups = new Map<string, RawRow[]>();
  const fileProblems: Issue<ProblemCode>[] = [];
  dataRows.forEach((cells, i) => {
    const line = i + 2;
    if (cells.length === 1 && cells[0] === '') return;
    if (cells.length !== names.length) {
      fileProblems.push({ code: 'row_columns', line, value: `${cells.length}/${names.length}` });
      return;
    }
    const obj = Object.fromEntries(names.map((n, k) => [n, cells[k]]));
    const key = hevyKeyOf(obj.start_time) ?? `bad-time:${obj.start_time}`;
    const list = groups.get(key) ?? [];
    list.push({ line, cells: obj });
    groups.set(key, list);
  });

  const unmatchedRows = new Map<string, RawRow[]>();
  const unmatchedWorkouts = new Map<string, Set<string>>();
  const exerciseNames = new Set<string>();
  const warmups: ImportPlan['warmupSuggestions'] = [];
  let skippedRows = 0;
  let emptySets = 0;
  const workouts: PlannedWorkout[] = [];

  for (const [key, rows] of groups) {
    const first = rows[0];
    const problems: Issue<ProblemCode>[] = [];
    const wWarnings: Issue<WarningCode>[] = [];
    const at = (code: ProblemCode, r: RawRow, field?: string, value?: string, exercise?: string) =>
      problems.push({ code, line: r.line, field, value, workoutKey: key, exercise });
    const warn = (code: WarningCode, r: RawRow, field?: string, value?: string, exercise?: string) =>
      wWarnings.push({ code, line: r.line, field, value, workoutKey: key, exercise });

    const title = first.cells.title;
    const start = parseHevyTime(first.cells.start_time);
    const endText = first.cells.end_time;
    const end = endText === '' ? null : parseHevyTime(endText);
    if (rows.some((r) => r.cells.title !== title || r.cells.start_time !== first.cells.start_time || r.cells.end_time !== endText)) {
      at('ambiguous_workout', first, 'title', title);
    }
    if (!start) at('time_format', first, 'start_time', first.cells.start_time);
    if (endText === '') at('end_missing', first, 'end_time');
    else if (!end) at('time_format', first, 'end_time', endText);
    if (start && start.note !== 'ok') warn(start.note === 'gap' ? 'time_gap' : 'time_ambiguous', first, 'start_time', first.cells.start_time);
    if (end && end.note !== 'ok') warn(end.note === 'gap' ? 'time_gap' : 'time_ambiguous', first, 'end_time', endText);
    if (start && end && Date.parse(end.utc) < Date.parse(start.utc)) at('end_before_start', first, 'end_time', endText);
    if (start && end && Date.parse(end.utc) - Date.parse(start.utc) > 120 * 60_000) warn('long_workout', first, 'end_time', endText);

    const state = existing[`hevy:${key}`] ?? null;
    const unmatchedHere: string[] = [];
    const exercises: SavePayload['exercises'] = [];
    const cardio: SavePayload['cardio'] = [];
    let lastTitle: string | null = null;
    let lastIndex = -1;
    let cur: Instance | null = null;
    const instances: Instance[] = [];

    for (const r of rows) {
      const c = r.cells;
      const name = c.exercise_title;
      exerciseNames.add(name);
      const entry = catalogue.get(name.trim().toLowerCase());
      const choice = choices[name];
      let target: { exerciseId: string; kind: Kind; loadKind: string } | null = null;
      if (entry) target = entry;
      else if (choice?.type === 'exercise') target = choice;
      else if (choice?.type === 'skip') { skippedRows++; continue; }
      else {
        (unmatchedRows.get(name) ?? unmatchedRows.set(name, []).get(name)!).push(r);
        (unmatchedWorkouts.get(name) ?? unmatchedWorkouts.set(name, new Set()).get(name)!).add(key);
        unmatchedHere.push(name);
        continue;
      }
      // Numbers, exactly as in the file.
      const weight = c.weight_kg === '' ? null : toUnits(c.weight_kg, 3);
      if (weight && !weight.ok) at(weight.reason === 'precision' ? 'weight_precision' : 'number_format', r, 'weight_kg', c.weight_kg, name);
      else if (weight && weight.units > LIMITS.weightMax) at('weight_range', r, 'weight_kg', c.weight_kg, name);
      const reps = c.reps === '' ? null : /^\d+$/.test(c.reps) ? Number(c.reps) : NaN;
      if (reps !== null && (Number.isNaN(reps) || reps > LIMITS.repsMax)) at('reps', r, 'reps', c.reps, name);
      const duration = c.duration_seconds === '' ? null : /^\d+$/.test(c.duration_seconds) ? Number(c.duration_seconds) : NaN;
      if (duration !== null && (Number.isNaN(duration) || duration > 2_147_483_647)) at('duration', r, 'duration_seconds', c.duration_seconds, name);
      let rpe: string | null = null;
      if (c.rpe !== '') {
        const u = toUnits(c.rpe, 1);
        if (!u.ok || u.units < 10n || u.units > 100n || u.units % 5n !== 0n) at('rpe', r, 'rpe', c.rpe, name);
        else rpe = unitsToText(u.units, 1);
      }
      let distance: string | null = null;
      if (c.distance_km !== '') {
        const km = toUnits(c.distance_km, 4); // km with up to 4 decimals is metres with up to 1 decimal
        if (!km.ok) at(km.reason === 'precision' ? 'distance_precision' : 'number_format', r, 'distance_km', c.distance_km, name);
        else if (km.units / 10n > LIMITS.distanceMaxM) at('distance_range', r, 'distance_km', c.distance_km, name);
        else distance = unitsToText(km.units, 1);
      }
      const setIndex = /^\d+$/.test(c.set_index) ? Number(c.set_index) : NaN;
      if (Number.isNaN(setIndex)) at('set_index', r, 'set_index', c.set_index, name);
      const setType = SET_TYPES[c.set_type];
      if (!setType) at('set_type', r, 'set_type', c.set_type, name);
      let superset: number | null = null;
      if (c.superset_id !== '') {
        if (/^[1-9]\d*$/.test(c.superset_id)) superset = Number(c.superset_id);
        else at('superset', r, 'superset_id', c.superset_id, name);
      }
      const when = (start?.utc ?? '1970-01-01T00:00:00Z');

      if (target.kind === 'cardio') {
        if (reps !== null || weight !== null) warn('cardio_with_reps', r, 'reps', c.reps, name);
        cardio.push({
          id: ids.cardio(`hevy:${key}`, cardio.length), exercise_id: target.exerciseId, type: null, started_at: when,
          duration_s: duration, distance_m: distance, avg_hr: null, max_hr: null, rpe, source: 'hevy', import_id: input.importId,
          external_key: `hevy:${key}#c${cardio.length}`,
        });
        lastTitle = null;
        continue;
      }
      if (target.kind === 'time' && duration === null) warn('time_without_duration', r, 'duration_seconds', '', name);
      if (target.kind === 'time' && duration !== null && duration < 5) warn('short_plank', r, 'duration_seconds', c.duration_seconds, name);
      if (weight === null && reps === null && duration === null) { warn('empty_set', r, undefined, undefined, name); emptySets++; }
      const newInstance = lastTitle !== name || (!Number.isNaN(setIndex) && setIndex <= lastIndex);
      if (newInstance) {
        const ex: SavePayload['exercises'][number] = {
          id: ids.exercise(`hevy:${key}`, exercises.length), exercise_id: target.exerciseId, position: exercises.length,
          superset_group: superset, note: null, pain: false, sets: [],
        };
        exercises.push(ex);
        cur = { name, ex, notes: new Set(), groups: new Set(), lastWeights: [], rpes: [] };
        instances.push(cur);
      }
      const inst = cur!;
      if (c.exercise_notes !== '') inst.notes.add(c.exercise_notes);
      if (c.superset_id !== '') inst.groups.add(c.superset_id);
      lastTitle = name;
      lastIndex = Number.isNaN(setIndex) ? lastIndex : setIndex;
      inst.lastWeights.push(weight && weight.ok ? weight.units : null);
      inst.rpes.push(rpe === null ? null : Number(rpe));
      inst.ex.sets.push({
        id: ids.set(`hevy:${key}`, inst.ex.position, inst.ex.sets.length), position: inst.ex.sets.length, set_type: setType ?? 'normal',
        weight_kg: weight && weight.ok ? unitsToText(weight.units, 3).replace(/\.?0+$/, '') : null, reps: reps === null || Number.isNaN(reps) ? null : reps,
        duration_s: duration === null || Number.isNaN(duration) ? null : duration, rpe, completed_at: end?.utc ?? when,
      });
    }
    for (const inst of instances) {
      if (inst.notes.size > 1) warn('note_differs', first, 'exercise_notes', undefined, inst.name);
      if (inst.groups.size > 1) warn('superset_differs', first, 'superset_id', undefined, inst.name);
      inst.ex.note = [...inst.notes][0] ?? null;
      // A light first set before heavier ones may be a warm-up: only suggested, never changed on its own.
      const s0 = inst.ex.sets[0];
      const w0 = inst.lastWeights[0];
      if (inst.ex.sets.length > 1 && s0 && w0 !== null && inst.rpes[0] !== null && inst.rpes[0] <= 7 && s0.set_type === 'normal'
        && inst.lastWeights.slice(1).some((w) => w !== null && w > w0)) {
        warmups.push({ key, exercise: inst.name, setPosition: 0 });
        if (input.markWarmups) s0.set_type = 'warmup';
      }
    }
    const unmatchedUnique = [...new Set(unmatchedHere)];
    let status: WorkoutStatus;
    if (state === 'present') status = 'present';
    else if (state === 'owner_deleted') status = 'owner_deleted';
    else if (skipKeys.has(`hevy:${key}`)) status = 'skipped';
    else if (problems.length > 0 || unmatchedUnique.length > 0) status = 'blocked';
    else status = 'ready';
    const ready = status === 'ready' && start && end;
    const payload: SavePayload | null = ready
      ? {
          change_id: ids.change(`hevy:${key}`), base_revision: null,
          workout: {
            id: ids.workout(`hevy:${key}`), name: title || null, status: 'done', started_at: start.utc, ended_at: end.utc,
            note: first.cells.description || null, source: 'hevy', external_key: `hevy:${key}`, import_id: input.importId,
          },
          exercises, cardio,
        }
      : null;
    workouts.push({
      key: `hevy:${key}`, title, startedAt: start?.utc ?? null, endedAt: end?.utc ?? null, localDate: start ? localDateOf(start.utc) : null,
      status, rows: rows.length, problems: status === 'ready' || status === 'blocked' ? problems : [], warnings: wWarnings,
      unmatched: unmatchedUnique, payload,
    });
  }

  workouts.sort((a, b) => (a.startedAt ?? '').localeCompare(b.startedAt ?? '') || a.key.localeCompare(b.key));
  const counts = { ...base.counts };
  counts.rows = dataRows.filter((r) => !(r.length === 1 && r[0] === '')).length;
  counts.workouts = workouts.length;
  counts.hevyExercises = exerciseNames.size;
  counts.skippedRows = skippedRows;
  counts.emptySets = emptySets;
  for (const w of workouts) {
    if (w.status === 'ready') counts.ready++;
    else if (w.status === 'present') counts.present++;
    else if (w.status === 'owner_deleted') counts.ownerDeleted++;
    else if (w.status === 'blocked') counts.blocked++;
    else counts.skipped++;
    if (w.payload) {
      counts.exercises += w.payload.exercises.length;
      counts.cardio += w.payload.cardio.length;
      counts.sets += w.payload.exercises.reduce((n, e) => n + e.sets.length, 0);
    }
  }
  const dates = workouts.filter((w) => w.localDate).map((w) => w.localDate as string).sort();
  const live = workouts.filter((w) => w.status === 'ready' || w.status === 'blocked');
  const unmatched: Unmatched[] = [...unmatchedRows].map(([name, rows]) => ({
    name, rows: rows.length, workouts: unmatchedWorkouts.get(name)?.size ?? 0, guess: guessKind(rows),
  })).sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
  const allProblems = [...fileProblems, ...live.flatMap((w) => w.problems)];
  return {
    header: { ok: true, extra: header.extra }, workouts, unmatched, counts, warnings: [...warnings, ...workouts.flatMap((w) => w.warnings)],
    period: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null, warmupSuggestions: warmups,
    problems: allProblems,
    canImport: fileProblems.length === 0 && counts.blocked === 0 && counts.ready > 0,
    totalsReady: totalsOf(workouts.filter((w) => w.payload).map((w) => w.payload as SavePayload)),
  };
}
