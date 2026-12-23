import { sha1, utf8 } from './uuid-v5';

/** The data copy (JSON). Pure: reading the rows is data-layer work; this decides whether what was read is complete. */
export const BACKUP_TABLES = [
  'train_exercises', 'train_exercise_muscles', 'train_exercise_aliases', 'train_exercise_settings', 'train_routines',
  'train_routine_exercises', 'train_imports', 'train_workouts', 'train_workout_exercises', 'train_sets', 'train_cardio',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

/** One page is what the API returns at most (`max_rows` = 1000). */
export const PAGE_SIZE = 1000;

export type Row = Record<string, unknown>;
export type TableCount = { total: number; deleted: number };
export type ServerCounts = { schema_version: string | null; tables: Record<string, TableCount> };
export type CountLine = { table: string; read: TableCount; server: TableCount; ok: boolean };

/** Imports are "deleted" when undone; the other tables use `deleted_at`. */
export function countRows(table: string, rows: Row[]): TableCount {
  const key = table === 'train_imports' ? 'undone_at' : 'deleted_at';
  return { total: rows.length, deleted: rows.filter((r) => r[key] !== null && r[key] !== undefined).length };
}

export function compareCounts(read: Record<string, Row[]>, server: ServerCounts): { ok: boolean; lines: CountLine[] } {
  const lines = BACKUP_TABLES.map((table) => {
    const r = countRows(table, read[table] ?? []);
    const s = server.tables[table] ?? { total: -1, deleted: -1 };
    return { table, read: r, server: s, ok: r.total === s.total && r.deleted === s.deleted };
  });
  return { ok: lines.every((l) => l.ok), lines };
}

/** Version 2 adds `checksum` and `shared_exercises`; version 1 files (no checksum) are still readable. */
export const BACKUP_VERSION = 2;

/** Identifies the content of `tables` as written in the file (not a security feature: it tells a damaged or edited file apart). */
export const tablesChecksum = (tables: Record<string, Row[]>): string => 'sha1:' + sha1(utf8(JSON.stringify(tables))).map((b) => b.toString(16).padStart(2, '0')).join('');

export type BackupFile = {
  format: 'train-backup';
  version: number;
  created_at: string;
  schema_version: string | null;
  row_counts: Record<string, TableCount>;
  tables: Record<string, Row[]>;
  /** Version 2: `tablesChecksum(tables)`. */
  checksum?: string;
  /**
   * Version 2: the shared catalogue exercises that the owner's data points at (the owner's own exercises are in `tables`). The
   * ids are what the rest of the file refers to; the names make a CSV and a restore readable. They are not restored (they
   * come with the database).
   */
  shared_exercises?: Row[];
  profile: Row | null;
  /**
   * Workouts that are only on this phone: the one in progress, finished ones the server does not have yet, cancelled ones
   * kept for 7 days. They are NOT in `tables` and not in `row_counts` (the server does not have them).
   */
  phone_workouts: unknown[];
};

export function buildBackup(args: { now: Date; schemaVersion: string | null; tables: Record<string, Row[]>; profile: Row | null; phoneWorkouts?: unknown[]; sharedExercises?: Row[] }): BackupFile {
  const row_counts: Record<string, TableCount> = {};
  for (const t of BACKUP_TABLES) row_counts[t] = countRows(t, args.tables[t] ?? []);
  return {
    format: 'train-backup', version: BACKUP_VERSION, created_at: args.now.toISOString(), schema_version: args.schemaVersion,
    row_counts, tables: args.tables, checksum: tablesChecksum(args.tables), shared_exercises: args.sharedExercises ?? [], profile: args.profile, phone_workouts: args.phoneWorkouts ?? [],
  };
}

/** File name with the Vilnius-independent UTC date, e.g. `train-kopija-2026-12-19.json`. */
export function backupFileName(now: Date): string {
  return `train-kopija-${now.toISOString().slice(0, 10)}.json`;
}

/** Catalogue exercises (not the owner's own) that the owner's rows refer to: their ids, so the copy can name them. */
export function sharedExerciseIds(tables: Record<string, Row[]>): string[] {
  const own = new Set((tables.train_exercises ?? []).map((r) => String(r.id)));
  const used = new Set<string>();
  for (const t of ['train_workout_exercises', 'train_cardio', 'train_routine_exercises', 'train_exercise_settings', 'train_exercise_aliases']) {
    for (const r of tables[t] ?? []) {
      const id = r.exercise_id;
      if (typeof id === 'string' && !own.has(id)) used.add(id);
    }
  }
  return [...used].sort();
}
