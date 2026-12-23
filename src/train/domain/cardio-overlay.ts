import { pendingCardio, type QueueDoc } from './change-queue';
import type { CardioDetail, HistoryRow } from './history';
import { localDateOf } from './vilnius-time';

/**
 * The history list with the cardio records that wait to be sent: a new one is added, a changed one shows its new numbers,
 * so the phone shows what the owner did (also without a connection).
 */
export function overlayCardioRows(rows: HistoryRow[], q: QueueDoc): HistoryRow[] {
  const pending = pendingCardio(q);
  if (pending.size === 0) return rows;
  const made = new Map<string, HistoryRow>();
  for (const [id, c] of pending) {
    const was = rows.find((r) => r.kind === 'cardio' && r.id === id);
    made.set(id, {
      kind: 'cardio', id, local_date: localDateOf(c.started_at), started_at: c.started_at,
      ended_at: c.duration_s === null ? null : new Date(Date.parse(c.started_at) + c.duration_s * 1000).toISOString(), status: 'done', name: null, note: null,
      duration_s: c.duration_s, source: was?.source ?? 'train', revision: was?.revision ?? 0, rpe: c.rpe, exercise_count: 0, exercise_ids: [c.exercise_id],
      set_count: 0, working_sets: 0, cardio_count: 0, has_pain: false, cardio_type: c.type, distance_m: c.distance_m, avg_hr: c.avg_hr,
    });
  }
  const out = rows.map((r) => (r.kind === 'cardio' && made.has(r.id) ? (made.get(r.id) as HistoryRow) : r));
  const have = new Set(rows.filter((r) => r.kind === 'cardio').map((r) => r.id));
  const added = [...made.values()].filter((r) => !have.has(r.id));
  return [...added, ...out].sort((a, b) => b.local_date.localeCompare(a.local_date) || b.started_at.localeCompare(a.started_at));
}

/** The waiting version of a cardio record as a detail, to show it before the server has it (`null`: nothing waits). */
export function pendingCardioDetail(id: string, q: QueueDoc, was: CardioDetail | null): CardioDetail | null {
  const c = pendingCardio(q).get(id);
  if (!c) return null;
  return {
    kind: 'cardio', id, exercise_id: c.exercise_id, type: c.type, started_at: c.started_at, duration_s: c.duration_s, distance_m: c.distance_m,
    avg_hr: c.avg_hr, max_hr: c.max_hr, rpe: c.rpe, revision: was?.revision ?? 0, local_date: localDateOf(c.started_at), source: was?.source ?? 'train',
  };
}
