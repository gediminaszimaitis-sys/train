import { makeCustomExercise, nameProblem } from '../domain/custom-exercise';
import {
  addNewExercise, canMove, endsSupersetRound, exerciseFromInfo, joinSuperset, moveExercise, normalizeGroups, removeExercise,
  replaceExercise, setsLikeLast, splitSuperset, tickSet, usedNewExercises,
} from '../domain/workout-edit';
import { newWorkout, toWorkoutPayload, type StoredWorkout } from '../domain/workout-record';

const NOW = new Date('2026-05-01T10:00:00Z');
const info = (id: string, kind = 'strength', loadKind = 'external') => ({ id, name: `Pratimas ${id}`, kind, loadKind });
const mk = (n: number, sets = 3): StoredWorkout =>
  newWorkout({ userId: 'u', now: NOW, exercises: Array.from({ length: n }, (_, i) => exerciseFromInfo(info(`x${i + 1}`), sets)) });
const order = (w: StoredWorkout) => w.exercises.map((e) => e.exerciseId).join(',');
const groups = (w: StoredWorkout) => w.exercises.map((e) => String(e.supersetGroup)).join(',');
const tick = (w: StoredWorkout, ei: number, si: number) =>
  tickSet(w, w.exercises[ei].id, w.exercises[ei].sets[si].id, NOW, { weight: 50, reps: 5, durationS: null });

describe('changing an exercise (L6)', () => {
  it('ticked sets stay with the old exercise; unticked ones move to the new one with new ids and empty numbers', () => {
    let w = mk(1, 4);
    w = tick(w, 0, 0);
    w = tick(w, 0, 1);
    const oldIds = w.exercises[0].sets.map((s) => s.id);
    const r = replaceExercise(w, w.exercises[0].id, info('new'), 3);
    expect(order(r)).toBe('x1,new');
    expect(r.exercises[0].sets).toHaveLength(2);
    expect(r.exercises[0].sets.every((s) => s.done && s.weight === 50 && s.reps === 5)).toBe(true);
    expect(r.exercises[1].sets).toHaveLength(2);
    expect(r.exercises[1].sets.every((s) => !s.done && s.weight === null && s.reps === null)).toBe(true);
    expect(r.exercises[1].sets.some((s) => oldIds.includes(s.id))).toBe(false); // new ids
    expect(r.exercises[1].id).not.toBe(r.exercises[0].id);
  });
  it('with nothing ticked the new exercise simply takes the old one’s place', () => {
    const w = mk(3);
    const r = replaceExercise(w, w.exercises[1].id, info('new', 'time', 'bodyweight'), 3);
    expect(order(r)).toBe('x1,new,x3');
    expect(r.exercises[1].kind).toBe('time');
    expect(r.exercises[1].sets).toHaveLength(3);
  });
  it('with every set ticked the new exercise starts with the given number of sets; the same exercise changes nothing', () => {
    let w = mk(1, 1);
    w = tick(w, 0, 0);
    expect(replaceExercise(w, w.exercises[0].id, info('new'), 4).exercises[1].sets).toHaveLength(4);
    expect(replaceExercise(w, w.exercises[0].id, info('x1'), 4)).toBe(w);
  });
});

describe('changing a superset exercise', () => {
  it('the new exercise takes the old one’s group, so the superset stays whole (ticked sets kept or not)', () => {
    let w = mk(3, 2);
    w = joinSuperset(w, w.exercises[0].id); // x1+x2 in group 1, x3 alone
    w = tick(w, 1, 0); // x2 has a ticked set
    const kept = replaceExercise(w, w.exercises[1].id, info('new'), 3);
    expect(order(kept)).toBe('x1,x2,new,x3');
    expect(groups(kept)).toBe('1,1,1,null');
    // the round now ends after the new exercise only
    expect(endsSupersetRound(kept, kept.exercises[1].id)).toBe(false);
    expect(endsSupersetRound(kept, kept.exercises[2].id)).toBe(true);
    // the reported case: [a,1],[b,1] with b changed → [a,1],[b,1],[c,1], never [a,1],[c,null],[b,1]
    let w2 = mk(2, 2);
    w2 = joinSuperset(w2, w2.exercises[0].id);
    w2 = tick(w2, 0, 0);
    const r = replaceExercise(w2, w2.exercises[0].id, info('c'), 3); // a (ticked) changed to c
    expect(order(r)).toBe('x1,c,x2');
    expect(groups(r)).toBe('1,1,1');
  });
});

describe('order and supersets', () => {
  it('moves one step up and down; the ends cannot move', () => {
    const w = mk(3);
    expect(canMove(w, w.exercises[0].id, 'up')).toBe(false);
    expect(canMove(w, w.exercises[2].id, 'down')).toBe(false);
    expect(order(moveExercise(w, w.exercises[2].id, 'up'))).toBe('x1,x3,x2');
    expect(order(moveExercise(w, w.exercises[0].id, 'down'))).toBe('x2,x1,x3');
    expect(moveExercise(w, w.exercises[0].id, 'up')).toBe(w);
  });
  it('joins an exercise with the one below it and splits it out again', () => {
    let w = mk(4);
    w = joinSuperset(w, w.exercises[1].id);
    expect(groups(w)).toBe('null,1,1,null');
    w = joinSuperset(w, w.exercises[2].id); // x3 joins x4 too: one group of three
    expect(groups(w)).toBe('null,1,1,1');
    w = splitSuperset(w, w.exercises[2].id); // middle: x2 stays alone with nobody → no group; x4 alone → no group
    expect(groups(w)).toBe('null,null,null,null');
    w = joinSuperset(mk(3), mk(3).exercises[0].id);
    expect(groups(w)).toBe('null,null,null'); // other ids: nothing joined
  });
  it('splitting the end of a group leaves the rest together', () => {
    let w = mk(3);
    w = joinSuperset(joinSuperset(w, w.exercises[0].id), w.exercises[1].id);
    expect(groups(w)).toBe('1,1,1');
    expect(groups(splitSuperset(w, w.exercises[2].id))).toBe('1,1,null');
    expect(groups(splitSuperset(w, w.exercises[0].id))).toBe('null,1,1');
  });
  it('a superset is never torn apart by moving: the block moves as one', () => {
    let w = mk(4);
    w = joinSuperset(w, w.exercises[1].id); // x2+x3
    const down = moveExercise(w, w.exercises[0].id, 'down'); // x1 steps over the whole block
    expect(order(down)).toBe('x2,x3,x1,x4');
    expect(groups(down)).toBe('1,1,null,null');
    const up = moveExercise(w, w.exercises[3].id, 'up');
    expect(order(up)).toBe('x1,x4,x2,x3');
    const inside = moveExercise(w, w.exercises[2].id, 'up'); // inside the group: swaps with its neighbour
    expect(order(inside)).toBe('x1,x3,x2,x4');
    expect(groups(inside)).toBe('null,1,1,null');
  });
  it('removing an exercise leaves no group of one', () => {
    let w = mk(3);
    w = joinSuperset(w, w.exercises[0].id);
    expect(groups(removeExercise(w, w.exercises[1].id))).toBe('null,null');
  });
  it('the rest after a round of a superset starts only after its last exercise', () => {
    let w = mk(3);
    w = joinSuperset(w, w.exercises[0].id); // x1+x2, x3 alone
    expect(endsSupersetRound(w, w.exercises[0].id)).toBe(false);
    expect(endsSupersetRound(w, w.exercises[1].id)).toBe(true);
    expect(endsSupersetRound(w, w.exercises[2].id)).toBe(true);
  });
  it('group numbers are 1, 2, … in order', () => {
    const w = mk(4);
    const list = normalizeGroups(w.exercises.map((e, i) => ({ ...e, supersetGroup: i < 2 ? 5 : 9 })));
    expect(list.map((e) => e.supersetGroup)).toEqual([1, 1, 2, 2]);
  });
  it('the superset group is sent with the workout', () => {
    let w = mk(2, 1);
    w = joinSuperset(w, w.exercises[0].id);
    w = tick(tick(w, 0, 0), 1, 0);
    const p = toWorkoutPayload({ ...w, endedAt: NOW.toISOString(), send: { changeId: 'c', status: 'waiting', code: null, message: null, tries: 0, lastTryAt: null } });
    expect(p.exercises.map((e) => e.superset_group)).toEqual([1, 1]);
  });
});

describe('sets of a new exercise and own exercises', () => {
  it('as many sets as last time, three when there is no history', () => {
    expect(setsLikeLast(5)).toBe(5);
    expect(setsLikeLast(undefined)).toBe(3);
    expect(setsLikeLast(0)).toBe(3);
    expect(setsLikeLast(40)).toBe(12);
  });
  it('an own exercise is kept in the workout with its definition and only sent when used', () => {
    const def = makeCustomExercise('  Mano   pratimas ', 'per_hand');
    expect(def).toMatchObject({ name: 'Mano pratimas', kind: 'strength', loadKind: 'per_hand' });
    expect(makeCustomExercise('Kybojimas', 'time')).toMatchObject({ kind: 'time', loadKind: 'bodyweight' });
    let w = addNewExercise(mk(1), def, 3);
    expect(w.exercises[1]).toMatchObject({ exerciseId: def.id, name: 'Mano pratimas', loadKind: 'per_hand' });
    expect(usedNewExercises(w)).toEqual([def]);
    w = removeExercise(w, w.exercises[1].id);
    expect(usedNewExercises(w)).toEqual([]);
  });
  it('names: empty, too long and ones that exist are refused', () => {
    expect(nameProblem('   ', [])).toBe('empty');
    expect(nameProblem('x'.repeat(81), [])).toBe('long');
    expect(nameProblem(' štanga  ', ['Štanga'])).toBe('exists');
    expect(nameProblem('Nauja', ['Štanga'])).toBeNull();
  });
});
