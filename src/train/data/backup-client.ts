import type { SupabaseClient } from '@supabase/supabase-js';

import { BACKUP_TABLES, buildBackup, compareCounts, sharedExerciseIds, type BackupFile, type CountLine, type Row, type ServerCounts } from '../domain/backup';
import { DataError, readAll } from './hevy-import-client';

export type BackupResult = { ok: true; file: BackupFile; text: string; lines: CountLine[] } | { ok: false; lines: CountLine[] };

/**
 * Reads every row of the owner's data (deleted ones too), a page at a time, and only then asks the server how many rows
 * there are. The copy is "ready" only when every table matches; otherwise nothing is offered for saving.
 */
export async function readBackup(sb: SupabaseClient, userId: string, onTable?: (table: string, rows: number) => void, now = () => new Date(), phoneWorkouts: unknown[] = []): Promise<BackupResult> {
  const tables: Record<string, Row[]> = {};
  for (const table of BACKUP_TABLES) {
    tables[table] = await readAll<Row>((a, b) => sb.from(table).select('*').eq('user_id', userId).order('id').range(a, b));
    onTable?.(table, tables[table].length);
  }
  // The catalogue exercises the rows point at (the copy names them); read in small groups to keep the address short.
  const shared: Row[] = [];
  const ids = sharedExerciseIds(tables);
  for (let i = 0; i < ids.length; i += 100) {
    const part = await sb.from('train_exercises').select('*').in('id', ids.slice(i, i + 100)).order('id');
    if (part.error) throw new DataError(part.error.message, !part.error.code, part.error.code);
    shared.push(...((part.data ?? []) as Row[]));
  }
  const prof = await sb.from('train_profiles').select('*').eq('user_id', userId).maybeSingle();
  if (prof.error) throw new DataError(prof.error.message, !prof.error.code, prof.error.code);
  const counts = await sb.rpc('train_data_counts');
  if (counts.error) throw new DataError(counts.error.message, !counts.error.code, counts.error.code);
  const server = counts.data as ServerCounts;
  const cmp = compareCounts(tables, server);
  if (!cmp.ok) return { ok: false, lines: cmp.lines };
  const file = buildBackup({ now: now(), schemaVersion: server.schema_version, tables, profile: (prof.data as Row | null) ?? null, phoneWorkouts, sharedExercises: shared });
  return { ok: true, file, text: JSON.stringify(file), lines: cmp.lines };
}
