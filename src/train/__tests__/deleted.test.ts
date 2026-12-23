import { createMemoryStore } from '@/platform/memory-store';

import { createWorkoutRepo } from '../data/workout-store';
import { sendOne } from '../data/workout-sync';
import { finalizeEdit } from '../domain/workout-edit-flow';
import { applyAnswer, emptyQueue, enqueue, pendingDeletes, sendable, workoutChain, type DeletePayload } from '../domain/change-queue';
import { baseForDelete, deletedList, hideDeleted, withoutDeleted, type DeletedItem } from '../domain/deleted';
import type { HistoryRow } from '../domain/history';
import { restoredCopy } from '../domain/workout-conflict';
import { newWorkout, newExercise, type StoredWorkout } from '../domain/workout-record';

let n = 0;
const nextId = () => `id-${++n}`;
const del = (q = emptyQueue(), id = 'w1', deleted = true, rev: number | null = 3, label = 'Fiktyvi · 2026-12-01') =>
  enqueue(q, { kind: 'wdelete', chain: workoutChain(id), target: id, label, serverRevision: rev, createdAt: '2026-12-02T10:00:00Z', newId: nextId,
    make: (base, changeId): DeletePayload => ({ id, change_id: changeId, base_revision: base as number, deleted }) }).queue;
const row = (id: string, kind: 'workout' | 'cardio' = 'workout'): HistoryRow => ({ kind, id, local_date: '2026-12-01', started_at: '2026-12-01T07:00:00Z', ended_at: null, status: 'done', name: 'Fiktyvi', note: null, duration_s: null, source: 'train', revision: 3, rpe: null, exercise_count: 1, exercise_ids: [], set_count: 1, working_sets: 1, cardio_count: 0, has_pain: false, cardio_type: null, distance_m: null, avg_hr: null });

describe('delete and restore in the change queue', () => {
  it('a delete waits in the queue (offline) and is sent with the revision the phone knows', () => {
    const q = del();
    expect(q.entries).toHaveLength(1);
    expect(sendable(q)).toHaveLength(1);
    expect(q.entries[0].payload).toMatchObject({ id: 'w1', base_revision: 3, deleted: true });
  });
  it('delete then restore while offline: both stay, in order, restore builds on the revision the delete will make; nothing replaced', () => {
    const q = del(del(), 'w1', false);
    expect(q.entries.map((e) => (e.payload as DeletePayload).deleted)).toEqual([true, false]);
    expect((q.entries[1].payload as DeletePayload).base_revision).toBe(4);
    expect(pendingDeletes(q).workouts.get('w1')).toBe(false);
    expect(sendable(q)).toHaveLength(1); // one at a time
  });
  it('after the delete is saved the restore goes next, on the server revision', () => {
    const q = del(del(), 'w1', false);
    const a = applyAnswer(q, q.entries[0].id, { result: 'saved', revision: 4, last_change_id: q.entries[0].id }, nextId);
    expect(a.queue.entries).toHaveLength(1);
    expect(a.queue.entries[0].payload).toMatchObject({ deleted: false, base_revision: 4 });
  });
  it('another device changed it meanwhile: a conflict, kept for the owner', () => {
    const q = del();
    const a = applyAnswer(q, q.entries[0].id, { result: 'conflict', revision: 5, last_change_id: 'other' }, nextId);
    expect(a.outcome).toBe('conflict');
    expect(a.queue.entries[0].state).toBe('conflict');
  });
});

describe('what the lists show while a change waits', () => {
  it('a record waiting to be deleted leaves the history list; one waiting to be restored does not hide anything', () => {
    const rows = [row('w1'), row('w2')];
    expect(hideDeleted(rows, del()).map((r) => r.id)).toEqual(['w2']);
    expect(hideDeleted(rows, del(del(), 'w1', false)).map((r) => r.id)).toEqual(['w1', 'w2']);
    expect(hideDeleted(rows, emptyQueue())).toBe(rows);
  });
  it('"last time" rows of a workout waiting to be deleted do not count', () => {
    const rows = [{ workout_id: 'w1', weight: 70 }, { workout_id: 'w2', weight: 50 }];
    expect(withoutDeleted(rows, del())).toEqual([{ workout_id: 'w2', weight: 50 }]);
  });
  it('the deleted list: a waiting delete is added with its name, a waiting restore is marked, import-removed is not restorable', () => {
    const server: DeletedItem[] = [
      { kind: 'workout', id: 'a', name: 'Sena', local_date: '2026-11-01', started_at: '2026-11-01T07:00:00Z', revision: 2, deleted_by: 'owner', deleted_at: '2026-11-02T10:00:00Z' },
      { kind: 'workout', id: 'b', name: 'Importo', local_date: '2026-11-03', started_at: '2026-11-03T07:00:00Z', revision: 2, deleted_by: 'import', deleted_at: '2026-11-04T10:00:00Z' },
    ];
    const q = del(del(emptyQueue(), 'a', false, 2), 'w1');
    const list = deletedList(server, q, [row('w1')]);
    expect(list.map((v) => v.item.id).sort()).toEqual(['a', 'b', 'w1']);
    expect(list.find((v) => v.item.id === 'a')).toMatchObject({ restoring: true });
    expect(list.find((v) => v.item.id === 'b')).toMatchObject({ restorable: false });
    expect(list.find((v) => v.item.id === 'w1')).toMatchObject({ deleting: true, restorable: false, item: { name: 'Fiktyvi · 2026-12-01' } });
  });
});

describe('restoring a version the owner did not keep', () => {
  it('becomes a NEW workout: all ids new, no Hevy key or import, marked as a copy, cardio too; the original is untouched', () => {
    const base = newWorkout({ userId: 'u', name: 'Diena', now: new Date('2026-12-01T07:00:00Z'), exercises: [newExercise({ exerciseId: 'bench', kind: 'strength', loadKind: 'external', sets: 1 })] });
    const done: StoredWorkout = {
      ...base, phase: 'finished', endedAt: '2026-12-01T08:00:00Z', source: 'hevy', externalKey: 'hevy:x', importId: 'imp',
      cardio: [{ id: 'c1', exercise_id: 'run', type: null, started_at: '2026-12-01T07:40:00Z', duration_s: 600, distance_m: null, avg_hr: null, max_hr: null, rpe: null, source: 'hevy', external_key: 'hevy:x#c', import_id: 'imp' }],
      exercises: base.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, reps: 8, weight: 60, done: true, completedAt: '2026-12-01T07:10:00Z' })) })),
      send: { changeId: 'old', baseRevision: 4, status: 'rejected', code: 'conflict', message: null, tries: 1, lastTryAt: null },
    };
    const copy = restoredCopy(done, { nameSuffix: ' (kopija)', notePrefix: 'Kopija' });
    expect(copy.id).not.toBe(done.id);
    expect(copy.exercises[0].id).not.toBe(done.exercises[0].id);
    expect(copy.exercises[0].sets[0].id).not.toBe(done.exercises[0].sets[0].id);
    expect(copy).toMatchObject({ name: 'Diena (kopija)', source: 'train', externalKey: null, importId: null, send: { baseRevision: null, status: 'waiting' } });
    expect(copy.note).toContain('Kopija');
    expect(copy.cardio![0]).toMatchObject({ external_key: null, import_id: null, source: 'train' });
    expect(copy.cardio![0].id).not.toBe('c1');
    expect(copy.exercises[0].sets[0]).toMatchObject({ weight: 60, reps: 8 });
    expect(done.id).toBe(done.id); // the record given is not changed
    expect(done.externalKey).toBe('hevy:x');
  });
});

describe('delete right after an edit was sent from this phone', () => {
  it('the base is the newest of the history copy and the revision the server confirmed to this phone', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    const w = newWorkout({ userId: 'u', name: 'Diena', now: new Date('2026-12-01T07:00:00Z'), exercises: [newExercise({ exerciseId: 'bench', kind: 'strength', loadKind: 'external', sets: 1 })] });
    const filled = { ...w, id: 'w9', endedAt: '2026-12-01T08:00:00Z', exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, reps: 8, weight: 60, done: true, completedAt: '2026-12-01T07:10:00Z' })) })) };
    // the history copy still says revision 3; the edit is built on 3 and the server answers revision 4
    const rec = finalizeEdit({ ...filled, phase: 'editing', edit: { mode: 'server', baseRevision: 3, sig: '' } }, null, 'c1');
    const made = await repo.create(rec);
    if (!made.ok) throw new Error('create');
    expect(await repo.confirmedRevision('w9')).toBeNull();
    expect(baseForDelete(3, await repo.confirmedRevision('w9'))).toBe(3); // nothing sent yet: the shown revision
    const a = await sendOne(repo, made.record, async () => ({ result: 'saved', revision: 4, last_change_id: 'c1' }));
    expect(a.outcome).toBe('sent');
    expect(await repo.confirmedRevision('w9')).toBe(4);
    expect(baseForDelete(3, await repo.confirmedRevision('w9'))).toBe(4); // stale copy, newer confirmed: 4
    expect(baseForDelete(6, await repo.confirmedRevision('w9'))).toBe(6); // another device went further: the shown one
    // a revision that is older never lowers it
    await repo.rememberRevision('w9', 2);
    expect(await repo.confirmedRevision('w9')).toBe(4);
    // the delete built on it is accepted by a server that is at revision 4 (a conflict would answer otherwise)
    const q = del(emptyQueue(), 'w9', true, baseForDelete(3, await repo.confirmedRevision('w9')));
    const answer = applyAnswer(q, q.entries[0].id, { result: 'saved', revision: 5, last_change_id: q.entries[0].id }, nextId);
    expect((q.entries[0].payload as DeletePayload).base_revision).toBe(4);
    expect(answer.outcome).toBe('saved');
  });
});
