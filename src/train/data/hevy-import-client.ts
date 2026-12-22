import type { SupabaseClient } from '@supabase/supabase-js';
import { withOriginalSpans, type TrainSpan } from '../domain/hevy-overlap';

import { PAGE_SIZE } from '../domain/backup';
import type { CatalogueEntry, ExistingState, Kind, SavePayload, ServerTotals } from '../domain/hevy-import';

/** A failed call. `network` is true when the request never got an answer (no connection, timeout). */
export class DataError extends Error {
  constructor(message: string, readonly network: boolean, readonly code?: string, readonly status?: number, readonly authLost?: boolean) {
    super(message);
  }
}

type Err = { message?: string; code?: string } | null | undefined;

/**
 * Worth trying again later, like a lost connection: no answer at all (no code), a statement timeout (57014), a server
 * error (5xx), or a sign-in that ran out while the request was on its way (it renews itself).
 */
export function isTransient(error: NonNullable<Err>, status?: number): boolean {
  if (!error.code) return true;
  if (error.code === '57014' || /^PGRST30[0-3]$/.test(error.code)) return true;
  if (typeof status === 'number' && (status >= 500 || status === 408 || status === 429)) return true;
  if (/^PGRST00[0-3]$/.test(error.code) || /^(08|53|57)/.test(error.code) || error.code === '40001' || error.code === '40P01') return true;
  return /jwt expired/i.test(error.message ?? '');
}
/** `network` on the error means "transient": the import stops as unfinished and can be continued. */
function fail(error: NonNullable<Err>, status?: number): never {
  throw new DataError(error.message ?? 'error', isTransient(error, status), error.code, status);
}

/** Reads every row, a page at a time: the API returns at most 1000 rows, so one plain read would cut a long history. */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: Err }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) fail(error);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) return all;
  }
}

export type ExerciseOption = { id: string; nameLt: string; nameEn: string | null; category: string | null; aliases: string[]; kind: Kind; loadKind: string; own: boolean };
export type Catalogue = { entries: CatalogueEntry[]; options: ExerciseOption[] };

type ExerciseRow = { id: string; user_id: string | null; name_lt: string; name_en: string | null; category: string | null; kind: Kind; load_kind: string; archived_at: string | null };
type AliasRow = { external_name: string; exercise_id: string; user_id: string | null };

/** Exercises and the Hevy names that point at them. Names the owner linked are listed last, so they win over shared ones. */
export async function loadCatalogue(sb: SupabaseClient): Promise<Catalogue> {
  const exercises = await readAll<ExerciseRow>((a, b) =>
    sb.from('train_exercises').select('id,user_id,name_lt,name_en,category,kind,load_kind,archived_at').order('id').range(a, b));
  const aliases = await readAll<AliasRow>((a, b) =>
    sb.from('train_exercise_aliases').select('external_name,exercise_id,user_id').eq('source', 'hevy').is('deleted_at', null).order('id').range(a, b));
  const live = exercises.filter((e) => !e.archived_at);
  const entries: CatalogueEntry[] = [];
  for (const own of [false, true]) {
    for (const e of live) {
      const names = aliases.filter((x) => x.exercise_id === e.id && (x.user_id !== null) === own).map((x) => x.external_name);
      if (names.length > 0) entries.push({ exerciseId: e.id, kind: e.kind, loadKind: e.load_kind, names });
    }
  }
  const hevyNames = new Map<string, string[]>();
  for (const a of aliases) hevyNames.set(a.exercise_id, [...(hevyNames.get(a.exercise_id) ?? []), a.external_name]);
  // the list is sorted and searched by the same search as the other lists (exercise-search.tsx)
  const options = live.map((e) => ({
    id: e.id, nameLt: e.name_lt, nameEn: e.name_en, category: e.category, aliases: hevyNames.get(e.id) ?? [], kind: e.kind, loadKind: e.load_kind, own: e.user_id !== null,
  }));
  return { entries, options };
}

/**
 * Hevy workouts already in the database, deleted ones included (read from the tables, not the *_live views):
 * a workout the owner deleted by hand keeps its key and must not be brought back. Rows removed by an import undo free their key.
 */
export async function loadExisting(sb: SupabaseClient): Promise<Record<string, ExistingState>> {
  const rows = await readAll<{ external_key: string; deleted_by: string | null }>((a, b) =>
    sb.from('train_workouts').select('external_key,deleted_by').eq('source', 'hevy').not('external_key', 'is', null).order('id').range(a, b));
  const out: Record<string, ExistingState> = {};
  for (const r of rows) {
    if (r.deleted_by === 'import') continue;
    out[r.external_key] = r.deleted_by === null ? 'present' : 'owner_deleted';
  }
  return out;
}

/** The owner's own TRAIN workouts on the server (finished, not deleted): what a Hevy workout may overlap in time. */
export async function loadTrainSpans(sb: SupabaseClient): Promise<TrainSpan[]> {
  // The table itself, not the `_live` view: the view was made before the columns that remember the first time existed.
  const rows = await readAll<{ id: string; name: string | null; started_at: string; ended_at: string | null; original_started_at: string | null; original_ended_at: string | null }>((a, b) =>
    sb.from('train_workouts').select('id,name,started_at,ended_at,original_started_at,original_ended_at').eq('source', 'train').eq('status', 'done').is('deleted_at', null).order('id').range(a, b));
  return withOriginalSpans(rows);
}

const optionOf = (e: ExerciseRow): ExerciseOption => ({ id: e.id, nameLt: e.name_lt, nameEn: e.name_en ?? null, category: e.category ?? null, aliases: [], kind: e.kind, loadKind: e.load_kind, own: e.user_id !== null });

export async function loadExercise(sb: SupabaseClient, id: string): Promise<ExerciseOption> {
  const { data, error } = await sb.from('train_exercises').select('id,user_id,name_lt,kind,load_kind,archived_at').eq('id', id).single();
  if (error) fail(error);
  return optionOf(data as ExerciseRow);
}

/**
 * Makes the owner's Hevy name point at an exercise and returns the exercise it points at. If the name already has an
 * alias (an earlier try whose answer was lost, or one made by hand), that exercise wins over the one offered.
 */
export async function linkAlias(sb: SupabaseClient, userId: string, externalName: string, exerciseId: string): Promise<string> {
  const { error } = await sb.from('train_exercise_aliases').insert({ user_id: userId, source: 'hevy', external_name: externalName, exercise_id: exerciseId });
  if (!error) return exerciseId;
  if (error.code !== '23505') fail(error);
  const rows = await readAll<{ external_name: string; exercise_id: string }>((a, b) =>
    sb.from('train_exercise_aliases').select('external_name,exercise_id').eq('user_id', userId).eq('source', 'hevy').is('deleted_at', null).order('id').range(a, b));
  const want = externalName.trim().toLowerCase();
  return rows.find((r) => r.external_name.trim().toLowerCase() === want)?.exercise_id ?? exerciseId;
}

/** The id is given by the caller (see `exerciseIdFor`): a duplicate key means this exercise was already made. */
export async function createExercise(sb: SupabaseClient, userId: string, id: string, nameLt: string, kind: Kind): Promise<ExerciseOption> {
  const loadKind = kind === 'cardio' ? 'none' : kind === 'time' ? 'bodyweight' : 'external';
  const { error } = await sb.from('train_exercises').insert({ id, user_id: userId, name_lt: nameLt, kind, load_kind: loadKind });
  if (error) {
    if (error.code !== '23505') fail(error);
    return loadExercise(sb, id);
  }
  return { id, nameLt, nameEn: null, category: null, aliases: [], kind, loadKind, own: true };
}

export type ImportCounts = {
  status: 'running' | 'done' | 'continued'; planned: number; rows?: number; saved?: number; finished_at?: string;
};
export type ImportRow = { id: string; file_hash: string; counts: ImportCounts | null; undone_at: string | null; continues_import_id: string | null; created_at: string };

export async function listImports(sb: SupabaseClient): Promise<ImportRow[]> {
  const { data, error } = await sb.from('train_imports').select('id,file_hash,counts,undone_at,continues_import_id,created_at').eq('source', 'hevy').order('created_at', { ascending: false }).limit(50);
  if (error) fail(error);
  return (data ?? []) as ImportRow[];
}

/** The import that was started and not finished (and not undone): the latest one. */
export function pickUnfinished(imports: ImportRow[]): ImportRow | null {
  return imports.find((i) => i.undone_at === null && i.counts?.status === 'running') ?? null;
}

export async function countSaved(sb: SupabaseClient, importId: string): Promise<number> {
  const { count, error } = await sb.from('train_workouts_live').select('id', { count: 'exact', head: true }).eq('import_id', importId);
  if (error) fail(error);
  return count ?? 0;
}

export async function startImport(sb: SupabaseClient, userId: string, a: { fileHash: string; continuesId: string | null; planned: number; rows: number }): Promise<string> {
  const counts: ImportCounts = { status: 'running', planned: a.planned, rows: a.rows };
  const { data, error } = await sb.from('train_imports')
    .insert({ user_id: userId, source: 'hevy', file_hash: a.fileHash, continues_import_id: a.continuesId, counts })
    .select('id').single();
  if (error) fail(error);
  return (data as { id: string }).id;
}

export async function setImportCounts(sb: SupabaseClient, id: string, counts: ImportCounts): Promise<void> {
  const { error } = await sb.from('train_imports').update({ counts }).eq('id', id);
  if (error) fail(error);
}

export type SendOutcome = { sent: number; failed: { key: string; reason: string }[]; interrupted: boolean };
export type SendOptions = {
  onProgress?: (done: number, total: number) => void;
  shouldStop?: () => boolean;
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Sends the prepared workouts one at a time, oldest first. A lost connection is retried a few times and then ends the
 * run as "interrupted" - what was saved stays, and sending the same workouts again is harmless (same ids, answer
 * `duplicate`). An answer from the server that is not saved/duplicate is recorded as a failure and the run goes on.
 */
export async function sendWorkouts(sb: SupabaseClient, items: { key: string; payload: SavePayload }[], opt: SendOptions = {}): Promise<SendOutcome> {
  const retries = opt.retries ?? 3;
  const sleep = opt.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const out: SendOutcome = { sent: 0, failed: [], interrupted: false };
  for (let i = 0; i < items.length; i++) {
    if (opt.shouldStop?.()) {
      out.interrupted = true;
      return out;
    }
    const { key, payload } = items[i];
    let attempt = 0;
    for (;;) {
      let res: { data: unknown; error: Err; status?: number };
      try {
        res = await sb.rpc('train_save_workout', { p: payload });
      } catch {
        res = { data: null, error: { message: 'network' } };
      }
      if (!res.error) {
        const result = (res.data as { result?: string } | null)?.result;
        if (result === 'saved' || result === 'duplicate') out.sent++;
        else out.failed.push({ key, reason: String(result) });
        break;
      }
      if (!isTransient(res.error, res.status)) {
        out.failed.push({ key, reason: res.error.message ?? res.error.code ?? 'error' });
        break;
      }
      if (++attempt > retries) {
        out.interrupted = true;
        return out;
      }
      await sleep(500 * attempt);
    }
    opt.onProgress?.(i + 1, items.length);
  }
  return out;
}

export async function hevySummary(sb: SupabaseClient, keys: string[]): Promise<ServerTotals> {
  const { data, error } = await sb.rpc('train_hevy_summary', { p_keys: keys });
  if (error) fail(error);
  return data as ServerTotals;
}

export type UndoResult = { result: 'undone' | 'already_undone' | 'not_found'; workouts?: number; cardio?: number; kept_edited?: number };
export async function undoImport(sb: SupabaseClient, id: string, includeEdited: boolean): Promise<UndoResult> {
  const { data, error } = await sb.rpc('train_undo_import', { p_import_id: id, p_include_edited: includeEdited });
  if (error) fail(error);
  return data as UndoResult;
}

/** The signed-in owner, from the session saved on the phone (no network needed while it is valid). */
export async function currentUserId(sb: SupabaseClient): Promise<string> {
  const { data, error } = await sb.auth.getSession();
  if (error) fail(error);
  const id = data.session?.user.id;
  if (!id) throw new DataError('not signed in', false, 'no_session');
  return id;
}
