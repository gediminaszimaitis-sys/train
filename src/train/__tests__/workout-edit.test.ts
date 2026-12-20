import { groupServerRows, lastFromWorkouts, lastSetFor, mergeLast, type LastRow } from '../domain/last-times';
import {
  addExercise, addSet, exerciseFromInfo, patchSet, removeExercise, removeSet, setPain, tickSet, untickSet, validRpe,
} from '../domain/workout-edit';
import { newWorkout, canTick, type StoredWorkout } from '../domain/workout-record';

const NOW = new Date('2026-05-01T10:00:00Z');
const strength = { id: 'ex-a', name: 'Spaudimas', kind: 'strength', loadKind: 'external' };
const plank = { id: 'ex-p', name: 'Lenta', kind: 'time', loadKind: 'bodyweight' };
const base = (): StoredWorkout => newWorkout({ userId: 'u', now: NOW, exercises: [exerciseFromInfo(strength, 2), exerciseFromInfo(plank, 1)] });
const ids = (w: StoredWorkout) => ({ e: w.exercises[0].id, s: w.exercises[0].sets[0].id, p: w.exercises[1].id, ps: w.exercises[1].sets[0].id });

describe('editing the workout in progress', () => {
  it('exercises come with their kind and name; time exercises are in seconds', () => {
    const w = base();
    expect(w.exercises[0]).toMatchObject({ exerciseId: 'ex-a', kind: 'strength', name: 'Spaudimas' });
    expect(w.exercises[1]).toMatchObject({ kind: 'time', loadKind: 'bodyweight' });
  });
  it('adds and removes exercises and sets; a ticked set cannot be removed', () => {
    let w = base();
    const { e, s } = ids(w);
    w = addSet(w, e);
    expect(w.exercises[0].sets).toHaveLength(3);
    w = tickSet(w, e, s, NOW, { weight: 50, reps: 5, durationS: null });
    w = removeSet(w, e, s);
    expect(w.exercises[0].sets).toHaveLength(3);
    w = removeSet(w, e, w.exercises[0].sets[2].id);
    expect(w.exercises[0].sets).toHaveLength(2);
    w = addExercise(w, exerciseFromInfo(plank, 1));
    expect(w.exercises).toHaveLength(3);
    expect(removeExercise(w, e).exercises).toHaveLength(2);
  });
  it('unknown stays null: an emptied or invalid number is null, never 0', () => {
    let w = base();
    const { e, s } = ids(w);
    w = patchSet(w, e, s, { weight: 62.5, reps: 8, rpe: 8.5 });
    expect(w.exercises[0].sets[0]).toMatchObject({ weight: 62.5, reps: 8, rpe: 8.5 });
    w = patchSet(w, e, s, { weight: null, reps: 0, rpe: 11 });
    expect(w.exercises[0].sets[0]).toMatchObject({ weight: null, reps: null, rpe: null });
    expect(validRpe(7.25)).toBeNull();
    expect(validRpe(7.5)).toBe(7.5);
  });
  it('ticking needs the number (reps / seconds) from the field or the grey value, and never copies RPE', () => {
    let w = base();
    const { e, s, p, ps } = ids(w);
    expect(tickSet(w, e, s, NOW, null)).toEqual(w); // no reps anywhere: nothing happens
    w = tickSet(w, e, s, NOW, { weight: 60, reps: 8, durationS: null });
    expect(w.exercises[0].sets[0]).toMatchObject({ done: true, weight: 60, reps: 8, rpe: null, completedAt: NOW.toISOString() });
    w = tickSet(w, p, ps, NOW, { weight: null, reps: null, durationS: 45 });
    expect(w.exercises[1].sets[0]).toMatchObject({ done: true, durationS: 45, reps: null, weight: null });
    expect(canTick(w.exercises[1].sets[0], 'time')).toBe(true);
  });
  it('typed numbers win over the grey ones; ticking right after typing keeps the typed numbers', () => {
    let w = base();
    const { e, s } = ids(w);
    w = patchSet(w, e, s, { weight: 80 });
    w = patchSet(w, e, s, { reps: 5 });
    w = tickSet(w, e, s, NOW, { weight: 60, reps: 8, durationS: null });
    expect(w.exercises[0].sets[0]).toMatchObject({ weight: 80, reps: 5, done: true });
  });
  it('a ticked set keeps its reps when the field is emptied', () => {
    let w = base();
    const { e, s } = ids(w);
    w = tickSet(patchSet(w, e, s, { reps: 6 }), e, s, NOW, null);
    w = patchSet(w, e, s, { reps: null });
    expect(w.exercises[0].sets[0].reps).toBe(6);
    expect(untickSet(w, e, s).exercises[0].sets[0]).toMatchObject({ done: false, completedAt: null });
  });
  it('pain flag and set type', () => {
    let w = base();
    const { e, s } = ids(w);
    w = patchSet(setPain(w, e, true), e, s, { type: 'warmup' });
    expect(w.exercises[0]).toMatchObject({ pain: true });
    expect(w.exercises[0].sets[0].type).toBe('warmup');
  });
});

const row = (id: string, at: string, pos: number, over: Partial<LastRow> = {}): LastRow => ({
  exercise_id: id, started_at: at, local_date: at.slice(0, 10), set_position: pos, set_type: 'normal', weight_kg: 50, reps: 8, duration_s: null, rpe: 8, ...over,
});

describe('last time', () => {
  it('groups the server rows by exercise, in set order', () => {
    const m = groupServerRows([row('a', '2026-04-01T10:00:00Z', 1, { reps: 7 }), row('a', '2026-04-01T10:00:00Z', 0, { reps: 9 }), row('b', '2026-03-01T10:00:00Z', 0)]);
    expect(m.get('a')!.sets.map((s) => s.reps)).toEqual([9, 7]);
    expect(m.get('b')!.localDate).toBe('2026-03-01');
  });
  it('a finished workout that is only on the phone is newer than the server when it started later', () => {
    const server = groupServerRows([row('ex-a', '2026-04-01T10:00:00Z', 0, { weight_kg: 50 })]);
    let w = base();
    const { e, s } = ids(w);
    w = tickSet(patchSet(w, e, s, { weight: 70, reps: 5 }), e, s, NOW, null);
    const phone = lastFromWorkouts([w]);
    expect(mergeLast(server, phone).get('ex-a')!.sets[0].weight).toBe(70);
    const older = newWorkout({ userId: 'u', now: new Date('2026-03-01T10:00:00Z'), exercises: w.exercises });
    expect(mergeLast(server, lastFromWorkouts([older])).get('ex-a')!.sets[0].weight).toBe(50);
  });
  it('unticked sets of a phone workout are not "last time"', () => {
    expect(lastFromWorkouts([base()]).size).toBe(0);
  });
  it('matches warm-up sets with warm-up sets and working sets with working sets; extra sets use the last working set', () => {
    const last = groupServerRows([
      row('a', 'x', 0, { set_type: 'warmup', weight_kg: 20 }), row('a', 'x', 1, { weight_kg: 60 }), row('a', 'x', 2, { weight_kg: 65 }),
    ]).get('a')!;
    expect(lastSetFor(last, ['warmup', 'normal', 'normal'], 0)!.weight).toBe(20);
    expect(lastSetFor(last, ['warmup', 'normal', 'normal'], 2)!.weight).toBe(65);
    expect(lastSetFor(last, ['normal', 'normal', 'normal', 'normal'], 3)!.weight).toBe(65);
    expect(lastSetFor(last, ['warmup', 'warmup'], 1)).toBeNull();
    expect(lastSetFor(undefined, ['normal'], 0)).toBeNull();
  });
});
