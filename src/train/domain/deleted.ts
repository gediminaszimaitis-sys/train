import type { Entry, QueueDoc } from './change-queue';
import { pendingDeletes } from './change-queue';
import type { HistoryRow } from './history';

/** One deleted workout or cardio record, as the "Ištrintos" list shows it. */
export type DeletedItem = {
  kind: 'workout' | 'cardio';
  id: string;
  name: string | null;
  local_date: string;
  started_at: string;
  revision: number;
  /** cardio: the exercise (to show its name). */
  exercise_id?: string | null;
  /** 'owner' = the owner deleted it (can be restored). 'import' = removed by an undone import (cannot be restored). */
  deleted_by: string | null;
  deleted_at: string;
};

/** The history list without the records that wait to be deleted: the phone shows what the owner did, also without a connection. */
export function hideDeleted(rows: HistoryRow[], q: QueueDoc): HistoryRow[] {
  const p = pendingDeletes(q);
  if (p.workouts.size === 0 && p.cardio.size === 0) return rows;
  return rows.filter((r) => (r.kind === 'workout' ? p.workouts : p.cardio).get(r.id) !== true);
}

export type DeletedView = {
  item: DeletedItem;
  /** The restore waits to be sent (it is not shown as restorable again). */
  restoring: boolean;
  /** The delete waits to be sent (it is in the list already, but the server still has it as it was). */
  deleting: boolean;
  /** Import-removed ones are only listed, not restorable. */
  restorable: boolean;
};

/**
 * The deleted list as it will be once the waiting changes are sent. Records that wait to be deleted are added (their name and
 * date were kept with the change); records that wait to be restored are marked, and not offered again.
 */
export function deletedList(server: DeletedItem[], q: QueueDoc, historyRows: HistoryRow[]): DeletedView[] {
  const p = pendingDeletes(q);
  const out: DeletedView[] = server.map((item) => ({
    item, restoring: (item.kind === 'workout' ? p.workouts : p.cardio).get(item.id) === false, deleting: false, restorable: item.deleted_by !== 'import',
  }));
  const seen = new Set(server.map((s) => `${s.kind}:${s.id}`));
  const entries: Entry[] = q.entries.filter((e) => (e.kind === 'wdelete' || e.kind === 'cdelete'));
  for (const e of entries) {
    const kind = e.kind === 'wdelete' ? 'workout' : 'cardio';
    if (seen.has(`${kind}:${e.target}`)) continue;
    if ((kind === 'workout' ? p.workouts : p.cardio).get(e.target) !== true) continue;
    seen.add(`${kind}:${e.target}`);
    const row = historyRows.find((r) => r.kind === kind && r.id === e.target);
    out.unshift({
      item: { kind, id: e.target, name: e.label ?? row?.name ?? null, local_date: row?.local_date ?? '', started_at: row?.started_at ?? '', revision: row?.revision ?? 0, deleted_by: 'owner', deleted_at: e.createdAt },
      restoring: false, deleting: true, restorable: false,
    });
  }
  return out.sort((a, b) => b.item.deleted_at.localeCompare(a.item.deleted_at));
}

/** "Last time" rows without the workouts that wait to be deleted: a deleted workout no longer counts, also before the send. */
export function withoutDeleted<R extends { workout_id?: string }>(rows: R[], q: QueueDoc): R[] {
  const gone = pendingDeletes(q).workouts;
  if (gone.size === 0) return rows;
  return rows.filter((r) => !(r.workout_id && gone.get(r.workout_id) === true));
}

/** The base of a delete or restore: the newest of what the history copy says and what the server last confirmed to this phone. */
export const baseForDelete = (shownRevision: number, confirmed: number | null): number => Math.max(shownRevision, confirmed ?? 0);
