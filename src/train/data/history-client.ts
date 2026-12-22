import type { SupabaseClient } from '@supabase/supabase-js';

import type { LocalStore } from '@/platform/local-store-types';

import {
  assembleWorkout, type CardioDetail, type Detail, type DetailCardio, type ExerciseName, type HistoryRow, type WorkoutDetail,
} from '../domain/history';
import { pruneDetails, writeCopy } from './history-cache';
import { prefetchCards } from './exercise-card-client';
import { DataError, readAll } from './hevy-import-client';

/**
 * Gives up waiting after `ms` and says "no connection". A sign-in that ran out while offline can make a request wait for
 * a long time, and the owner must not be left looking at "updating" for ever.
 */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DataError('timeout', true)), ms);
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Every history row, newest first, a page at a time (the API gives 1000 rows at most). The order is stable, so no row is skipped or repeated. */
export async function loadHistoryRows(sb: SupabaseClient): Promise<HistoryRow[]> {
  return readAll<HistoryRow>((a, b) =>
    sb.from('train_history_summary').select('*').order('local_date', { ascending: false }).order('started_at', { ascending: false }).order('id').range(a, b));
}

/** Names of the exercises with the other (Hevy) names they are known by, so that a search finds either. */
export async function loadExerciseNames(sb: SupabaseClient): Promise<ExerciseName[]> {
  const exercises = await readAll<{ id: string; name_lt: string; kind: string; load_kind: string; step_kg: number | null; name_en: string | null; category: string | null; equipment: string | null; movement: string | null }>((a, b) =>
    sb.from('train_exercises').select('id,name_lt,name_en,category,equipment,movement,kind,load_kind,step_kg').order('id').range(a, b));
  const aliases = await readAll<{ exercise_id: string; external_name: string }>((a, b) =>
    sb.from('train_exercise_aliases').select('exercise_id,external_name').is('deleted_at', null).order('id').range(a, b));
  const byExercise = new Map<string, string[]>();
  for (const x of aliases) byExercise.set(x.exercise_id, [...(byExercise.get(x.exercise_id) ?? []), x.external_name]);
  return exercises.map((e) => ({ id: e.id, name: e.name_lt, kind: e.kind, loadKind: e.load_kind, stepKg: e.step_kg === null ? null : Number(e.step_kg), aliases: byExercise.get(e.id) ?? [], nameEn: e.name_en, category: e.category, equipment: e.equipment, movement: e.movement }));
}

/** `saved: false`: the data were read, but the phone could not keep a copy (storage full, blocked or not answering). */
export type Fresh = { rows: HistoryRow[]; names: ExerciseName[]; savedAt: string; saved: boolean };

/**
 * Reads the whole list and the exercise names, and only then replaces the phone's copy. If any page fails the error is
 * thrown before anything is written, so the old copy stays as it was. Deleted workouts, an undone import and edited
 * workouts are cleaned out of the opened-workout copies at the same time.
 */
export async function refreshHistory(
  sb: SupabaseClient, store: LocalStore, userId: string, now: () => Date = () => new Date(), stillSignedIn: () => boolean = () => true,
  /** Called as soon as everything is read, before the copy is written: the screen must not wait for a slow phone storage. */
  onRead?: (data: Omit<Fresh, 'saved'>) => void,
): Promise<Fresh> {
  const rows = await loadHistoryRows(sb);
  const names = await loadExerciseNames(sb);
  const savedAt = now().toISOString();
  // Signed out while reading: the owner's data must not be written to the phone after the copies were cleared.
  if (!stillSignedIn()) throw new DataError('signed out', false);
  onRead?.({ rows, names, savedAt });
  // What the server said is always returned; a storage that fails only means there is no copy for later.
  let saved = true;
  try {
    await writeCopy(store, userId, 'exercises', names, savedAt);
    await writeCopy(store, userId, 'history', rows, savedAt);
    await pruneDetails(store, userId, rows);
  } catch {
    saved = false;
  }
  // the cards of the exercises done so far, for opening them without a connection (best effort; never hides the history)
  if (saved) {
    try {
      await prefetchCards(sb, store, userId, rows.flatMap((r) => r.exercise_ids), savedAt);
    } catch {
      // a card that was not kept is read when it is opened
    }
  }
  return { rows, names, savedAt, saved };
}

const CHUNK = 40;
const cardioColumns = 'id,exercise_id,type,started_at,duration_s,distance_m,avg_hr,max_hr,rpe';

function check<T>(r: { data: T; error: { message?: string; code?: string } | null }): T {
  if (r.error) throw new DataError(r.error.message ?? 'error', !r.error.code, r.error.code);
  return r.data;
}

/** One workout or cardio record from the live views; `null` when it is gone (deleted meanwhile). */
export async function loadDetail(sb: SupabaseClient, row: Pick<HistoryRow, 'kind' | 'id'>): Promise<Detail | null> {
  if (row.kind === 'cardio') {
    const c = check(await sb.from('train_cardio_live').select(`${cardioColumns},revision,local_date,source,workout_id`).eq('id', row.id).is('workout_id', null).maybeSingle());
    if (!c) return null;
    const { workout_id: _unused, ...rest } = c as DetailCardio & { revision: number; local_date: string; source: string; workout_id: null };
    return { kind: 'cardio', ...rest } as CardioDetail;
  }
  const w = check(await sb.from('train_workouts_live')
    .select('id,revision,name,local_date,started_at,ended_at,session_rpe,note,source,routine_id,external_key,import_id').eq('id', row.id).maybeSingle());
  if (!w) return null;
  const exercises = await readAll<WorkoutExercise>((a, b) =>
    sb.from('train_workout_exercises_live').select('id,exercise_id,position,superset_group,note,pain').eq('workout_id', row.id).order('id').range(a, b));
  const sets: SetRow[] = [];
  for (let i = 0; i < exercises.length; i += CHUNK) {
    const ids = exercises.slice(i, i + CHUNK).map((e) => e.id);
    sets.push(...(await readAll<SetRow>((a, b) =>
      sb.from('train_sets_live').select('id,workout_exercise_id,position,set_type,weight_kg,reps,duration_s,rpe,completed_at').in('workout_exercise_id', ids).order('id').range(a, b))));
  }
  const cardio = await readAll<DetailCardio>((a, b) =>
    sb.from('train_cardio_live').select(`${cardioColumns},source,external_key,import_id`).eq('workout_id', row.id).order('id').range(a, b));
  return assembleWorkout(w as Omit<WorkoutDetail, 'kind' | 'exercises' | 'cardio'>, exercises, sets, cardio);
}

type WorkoutExercise = { id: string; exercise_id: string; position: number; superset_group: number | null; note: string | null; pain: boolean };
type SetRow = { id: string; workout_exercise_id: string; position: number; set_type: string; weight_kg: number | null; reps: number | null; duration_s: number | null; rpe: number | null; completed_at: string | null };
