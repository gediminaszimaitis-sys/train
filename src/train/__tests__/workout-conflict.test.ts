import type { WorkoutDetail } from '../domain/history';
import { detailText, expiresOn, keepBothRecord, keepMineRecord, rejectedExpired, sameDay, summaryOfDetail, summaryOfRecord } from '../domain/workout-conflict';
import { finishRecord, newExercise, newWorkout, toWorkoutPayload, type StoredWorkout } from '../domain/workout-record';

function finished(): StoredWorkout {
  const ex = newExercise({ exerciseId: '00000000-0000-4000-8000-0000000000b1', kind: 'strength', loadKind: 'external', sets: 3 });
  ex.sets[0] = { ...ex.sets[0], weight: 60, reps: 8, done: true, completedAt: '2026-12-22T07:10:00.000Z' };
  ex.sets[1] = { ...ex.sets[1], weight: 60, reps: 7, done: true, completedAt: '2026-12-22T07:15:00.000Z' };
  const w = { ...newWorkout({ userId: 'u', name: 'Stūmimas', now: new Date('2026-12-22T07:00:00.000Z'), exercises: [ex] }), note: 'gerai' };
  return finishRecord(w, new Date('2026-12-22T07:30:00.000Z'));
}
const detail = (): WorkoutDetail => ({
  kind: 'workout', id: 'x', revision: 3, name: 'Stūmimas (kitas telefonas)', local_date: '2026-12-22', started_at: '2026-12-22T06:00:00Z', ended_at: '2026-12-22T06:40:00Z',
  session_rpe: null, note: null, source: 'train', cardio: [],
  exercises: [{ id: 'e', exercise_id: 'b1', position: 0, superset_group: null, note: null, pain: false, sets: [{ id: 's', position: 0, set_type: 'normal', weight_kg: 70, reps: 5, duration_s: null, rpe: null }] }],
});

describe('what the owner compares', () => {
  test('summaries count only ticked sets on the phone and the server\'s sets', () => {
    expect(summaryOfRecord(finished())).toMatchObject({ name: 'Stūmimas', localDate: '2026-12-22', sets: 2, exercises: 1 });
    expect(summaryOfDetail(detail())).toMatchObject({ localDate: '2026-12-22', sets: 1, exercises: 1 });
  });
  test('the same local day is recognised (Vilnius time, not UTC)', () => {
    const late = { ...finished(), startedAt: '2026-12-21T22:30:00.000Z' }; // 00:30 on the 22nd in Vilnius
    expect(sameDay(summaryOfRecord(late), summaryOfDetail(detail()))).toBe(true);
  });
});

describe('keep mine', () => {
  test('the same workout, the same ids, a new change on top of the server\'s revision, waiting again', () => {
    const w = finished();
    const k = keepMineRecord({ ...w, send: { ...w.send!, status: 'rejected', code: 'conflict' } }, 3, 'new-change');
    expect(k.id).toBe(w.id);
    expect(k.send).toMatchObject({ status: 'waiting', code: null, changeId: 'new-change', baseRevision: 3 });
    const p = toWorkoutPayload(k);
    expect(p.base_revision).toBe(3);
    expect(p.change_id).toBe('new-change');
    expect(p.workout.id).toBe(w.id);
  });
  test('a workout the server has never seen is sent with base_revision null', () => {
    expect(toWorkoutPayload(finished()).base_revision).toBeNull();
  });
});

describe('keep both', () => {
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const marks = { nameSuffix: ' (kopija po konflikto)', notePrefix: 'Kopija po konflikto.' };
  test('every id is new, so nothing of the server\'s workout is touched; it is marked and waits as a new workout', () => {
    const w = finished();
    const b = keepBothRecord({ ...w, send: { ...w.send!, status: 'rejected', code: 'conflict' } }, marks, id);
    const ids = (r: StoredWorkout) => [r.id, ...r.exercises.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)])];
    const old = new Set(ids(w));
    for (const x of ids(b)) expect(old.has(x)).toBe(false);
    expect(new Set(ids(b)).size).toBe(ids(b).length);
    expect(b.name).toBe('Stūmimas (kopija po konflikto)');
    expect(b.note).toBe('Kopija po konflikto.\ngerai');
    expect(b.send).toMatchObject({ status: 'waiting', code: null, baseRevision: null, tries: 0 });
    expect(b.send!.changeId).not.toBe(w.send!.changeId);
    const p = toWorkoutPayload(b);
    expect(p.base_revision).toBeNull();
    expect(p.exercises[0].sets).toHaveLength(2); // the same ticked sets
    expect(p.exercises[0].sets.map((s) => [s.weight_kg, s.reps])).toEqual([[60, 8], [60, 7]]);
  });
  test('an unnamed workout still gets a name that says it is a copy', () => {
    const w = finished();
    expect(keepBothRecord({ ...w, name: '' }, marks, id).name).toBe('(kopija po konflikto)');
  });
});

describe('the rejected version stays 30 days', () => {
  test('not expired on day 30, expired after it; the end date is shown', () => {
    const v = { keptAt: '2026-12-22T08:00:00.000Z' };
    expect(rejectedExpired(v, new Date('2027-01-21T08:00:00.000Z'))).toBe(false);
    expect(rejectedExpired(v, new Date('2027-01-21T08:00:01.000Z'))).toBe(true);
    expect(expiresOn(v)).toBe('2027-01-21');
  });
  test('the server\'s version can be read as text', () => {
    const t = detailText(detail(), () => 'Štangos spaudimas');
    expect(t).toContain('Štangos spaudimas');
    expect(t).toContain('1. normal 70 kg × 5');
  });
});
