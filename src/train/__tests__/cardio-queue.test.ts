import { cardioChain, applyAnswer, emptyQueue, enqueue, pendingCardio, sendable, type CardioPayload, type QueueDoc } from '../domain/change-queue';
import { overlayCardioRows, pendingCardioDetail } from '../domain/cardio-overlay';
import { hideDeleted } from '../domain/deleted';
import type { CardioRecord } from '../domain/cardio';
import type { HistoryRow } from '../domain/history';

let n = 0;
const nextId = () => `id-${++n}`;
const rec = (over: Partial<CardioRecord> = {}): CardioRecord => ({ id: 'c1', exercise_id: 'run', type: null, started_at: '2026-12-05T07:00:00Z', duration_s: 1560, distance_m: 5200, avg_hr: null, max_hr: null, rpe: null, ...over });
const add = (q: QueueDoc, r: CardioRecord, serverRevision: number | null) =>
  enqueue(q, { kind: 'cardio', chain: cardioChain(r.id), target: r.id, label: 'Bėgimas', serverRevision, createdAt: '2026-12-05T08:00:00Z', newId: nextId,
    make: (base, changeId): CardioPayload => ({ change_id: changeId, base_revision: base, cardio: r }) }).queue;
const serverRow = (over: Partial<HistoryRow> = {}): HistoryRow => ({ kind: 'cardio', id: 'c1', local_date: '2026-12-05', started_at: '2026-12-05T07:00:00Z', ended_at: null, status: 'done', name: null, note: null, duration_s: 600, source: 'train', revision: 2, rpe: null, exercise_count: 0, exercise_ids: ['run'], set_count: 0, working_sets: 0, cardio_count: 0, has_pain: false, cardio_type: null, distance_m: null, avg_hr: null, ...over });

describe('cardio through the change queue', () => {
  it('a new record waits with no base; a second edit before sending replaces it (still no base)', () => {
    let q = add(emptyQueue(), rec(), null);
    expect(sendable(q)).toHaveLength(1);
    expect((q.entries[0].payload as CardioPayload).base_revision).toBeNull();
    q = add(q, rec({ duration_s: 1700 }), null);
    expect(q.entries).toHaveLength(1);
    expect((q.entries[0].payload as CardioPayload).base_revision).toBeNull();
    expect(pendingCardio(q).get('c1')?.duration_s).toBe(1700);
  });
  it('a change to a record on the server builds on its revision', () => {
    const q = add(emptyQueue(), rec(), 3);
    expect((q.entries[0].payload as CardioPayload).base_revision).toBe(3);
  });
  it('the server answer clears the entry and remembers the revision', () => {
    const q = add(emptyQueue(), rec(), null);
    const a = applyAnswer(q, q.entries[0].id, { result: 'saved', revision: 1, last_change_id: null } as never, nextId);
    expect(a.outcome).toBe('saved');
    expect(a.queue.entries).toHaveLength(0);
    expect(a.queue.known['c:c1']).toBe(1);
  });
  it('a conflict stays waiting for the owner', () => {
    const q = add(emptyQueue(), rec(), 2);
    const a = applyAnswer(q, q.entries[0].id, { result: 'conflict', revision: 5, last_change_id: 'other' } as never, nextId);
    expect(a.outcome).toBe('conflict');
    expect(a.queue.entries[0].state).toBe('conflict');
  });
});

describe('what the history shows while cardio waits', () => {
  it('a new record is in the list at once, with its numbers', () => {
    const q = add(emptyQueue(), rec(), null);
    const rows = overlayCardioRows([], q);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'cardio', id: 'c1', local_date: '2026-12-05', duration_s: 1560, distance_m: 5200 });
  });
  it('a changed record shows its new numbers; the others stay', () => {
    const q = add(emptyQueue(), rec({ duration_s: 900, distance_m: null }), 2);
    const rows = overlayCardioRows([serverRow(), serverRow({ id: 'c2', duration_s: 100 })], q);
    expect(rows.find((r) => r.id === 'c1')).toMatchObject({ duration_s: 900, distance_m: null, revision: 2 });
    expect(rows.find((r) => r.id === 'c2')?.duration_s).toBe(100);
  });
  it('nothing waiting: the same list', () => {
    const rows = [serverRow()];
    expect(overlayCardioRows(rows, emptyQueue())).toBe(rows);
  });
  it('the waiting version is also the detail (unknown stays null)', () => {
    const q = add(emptyQueue(), rec({ distance_m: null }), null);
    const d = pendingCardioDetail('c1', q, null);
    expect(d).toMatchObject({ kind: 'cardio', duration_s: 1560, distance_m: null, revision: 0 });
    expect(pendingCardioDetail('zzz', q, null)).toBeNull();
  });
  it('a record deleted after a waiting change is not shown', () => {
    let q = add(emptyQueue(), rec(), null);
    q = enqueue(q, { kind: 'cdelete', chain: cardioChain('c1'), target: 'c1', serverRevision: null, createdAt: 'x', newId: nextId,
      make: (base, changeId) => ({ id: 'c1', change_id: changeId, base_revision: base as number, deleted: true }) }).queue;
    expect(q.entries).toHaveLength(2);
    expect(hideDeleted(overlayCardioRows([], q), q)).toHaveLength(0);
  });
});
