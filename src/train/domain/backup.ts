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

export type BackupFile = {
  format: 'train-backup';
  version: 1;
  created_at: string;
  schema_version: string | null;
  row_counts: Record<string, TableCount>;
  tables: Record<string, Row[]>;
  profile: Row | null;
  /**
   * Workouts that are only on this phone: the one in progress, finished ones the server does not have yet, cancelled ones
   * kept for 7 days. They are NOT in `tables` and not in `row_counts` (the server does not have them).
   */
  phone_workouts: unknown[];
};

export function buildBackup(args: { now: Date; schemaVersion: string | null; tables: Record<string, Row[]>; profile: Row | null; phoneWorkouts?: unknown[] }): BackupFile {
  const row_counts: Record<string, TableCount> = {};
  for (const t of BACKUP_TABLES) row_counts[t] = countRows(t, args.tables[t] ?? []);
  return {
    format: 'train-backup', version: 1, created_at: args.now.toISOString(), schema_version: args.schemaVersion,
    row_counts, tables: args.tables, profile: args.profile, phone_workouts: args.phoneWorkouts ?? [],
  };
}

/** File name with the Vilnius-independent UTC date, e.g. `train-kopija-2026-12-19.json`. */
export function backupFileName(now: Date): string {
  return `train-kopija-${now.toISOString().slice(0, 10)}.json`;
}
