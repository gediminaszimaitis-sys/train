import type { SetResult } from '../domain/metrics';
import {
  addExercise, addSet, countUndone, createDraft, finishDraft, moveExercise, removeSet, replaceExercise,
  setBadge, stepReps, stepWeight, summarize, toggleSet, updateSet, type LastTime,
} from '../domain/workout-draft';

const last: Record<string, SetResult[]> = {
  press: [
    { type: 'normal', weight: 60, reps: 12, rpe: 8 },
    { type: 'normal', weight: 60, reps: 12, rpe: 8.5 },
  ],
  row: [{ type: 'normal', weight: 40, reps: 10, rpe: null }],
};
const lastTime: LastTime = (id) => last[id] ?? [];

const make = () =>
  createDraft({ name: 'Test', routineId: null, items: [{ exerciseId: 'press', sets: 3 }, { exerciseId: 'row', sets: 1 }], startedAt: 0, lastTime });

describe('workout draft', () => {
  it('pre-fills from the last workout in grey, without making the values real', () => {
    const d = make();
    const [s1, s2, s3] = d.exercises[0].sets;
    expect(s1.hint).toEqual({ weight: 60, reps: 12 });
    expect(s2.hint).toEqual({ weight: 60, reps: 12 });
    expect(s3.hint).toEqual({ weight: 60, reps: 12 }); // beyond last time: repeats the last set
    expect(s1.weight).toBeNull();
    expect(s1.reps).toBeNull();
    expect(s1.rpe).toBeNull();
    expect(s1.done).toBe(false);
  });

  it('one tick records the grey values and leaves RPE unknown', () => {
    const d = make();
    const { draft, ticked } = toggleSet(d, d.exercises[0].key, d.exercises[0].sets[0].id);
    const s = draft.exercises[0].sets[0];
    expect(ticked).toBe(true);
    expect(s).toMatchObject({ done: true, weight: 60, reps: 12, rpe: null });
  });

  it('a set can be ticked without RPE and the RPE can be added later', () => {
    let d = make();
    const e = d.exercises[0];
    d = toggleSet(d, e.key, e.sets[0].id).draft;
    d = updateSet(d, e.key, e.sets[0].id, { rpe: 9 });
    expect(d.exercises[0].sets[0]).toMatchObject({ done: true, rpe: 9 });
  });

  it('a set with no reps at all cannot be ticked', () => {
    const d = createDraft({ name: 'T', routineId: null, items: [{ exerciseId: 'new', sets: 1 }], startedAt: 0, lastTime });
    const e = d.exercises[0];
    expect(toggleSet(d, e.key, e.sets[0].id).ticked).toBe(false);
    const typed = updateSet(d, e.key, e.sets[0].id, { reps: 8 });
    const r = toggleSet(typed, e.key, e.sets[0].id);
    expect(r.ticked).toBe(true);
    expect(r.draft.exercises[0].sets[0].weight).toBeNull(); // unknown stays null, not 0
  });

  it('un-ticking keeps the entered values', () => {
    let d = make();
    const e = d.exercises[0];
    d = toggleSet(d, e.key, e.sets[0].id).draft;
    d = toggleSet(d, e.key, e.sets[0].id).draft;
    expect(d.exercises[0].sets[0]).toMatchObject({ done: false, weight: 60, reps: 12 });
  });

  it('a new set copies the previous set', () => {
    let d = make();
    const e = d.exercises[0];
    d = updateSet(d, e.key, e.sets[2].id, { weight: 62.5, reps: 10 });
    d = addSet(d, e.key, lastTime);
    const added = d.exercises[0].sets[3];
    expect(added.hint).toEqual({ weight: 62.5, reps: 10 });
    expect(added.weight).toBeNull();
  });

  it('removes only sets that are not ticked', () => {
    let d = make();
    const e = d.exercises[0];
    d = toggleSet(d, e.key, e.sets[0].id).draft;
    d = removeSet(d, e.key, e.sets[0].id);
    expect(d.exercises[0].sets).toHaveLength(3);
    d = removeSet(d, e.key, e.sets[1].id);
    expect(d.exercises[0].sets).toHaveLength(2);
  });

  it('replacing an exercise keeps the entered sets', () => {
    let d = make();
    const e = d.exercises[0];
    d = toggleSet(d, e.key, e.sets[0].id).draft;
    d = replaceExercise(d, e.key, 'row', lastTime);
    const sets = d.exercises[0].sets;
    expect(d.exercises[0].exerciseId).toBe('row');
    expect(sets[0]).toMatchObject({ done: true, weight: 60, reps: 12 });
    expect(sets[1].hint).toEqual({ weight: 40, reps: 10 }); // untouched sets get the new exercise's numbers
  });

  it('adds and moves exercises', () => {
    let d = make();
    d = addExercise(d, 'row', lastTime);
    expect(d.exercises.map((e) => e.exerciseId)).toEqual(['press', 'row', 'row']);
    const key = d.exercises[2].key;
    d = moveExercise(d, key, -1);
    d = moveExercise(d, key, -1);
    expect(d.exercises[0].key).toBe(key);
    expect(moveExercise(d, key, -1)).toBe(d);
  });

  it('weight steps by the exercise step, from the grey value when nothing is entered', () => {
    const d = make();
    const s = d.exercises[0].sets[0];
    expect(stepWeight(s, 2.5, 1)).toBe(62.5);
    expect(stepWeight(s, 5, -1)).toBe(55);
    expect(stepWeight({ ...s, hint: { weight: null, reps: null } }, 2.5, -1)).toBe(0);
    expect(stepReps(s, 1)).toBe(13);
  });

  it('numbers working sets and letters the others', () => {
    let d = make();
    const e = d.exercises[0];
    d = updateSet(d, e.key, e.sets[0].id, { type: 'warmup' });
    d = updateSet(d, e.key, e.sets[2].id, { type: 'failure' });
    const sets = d.exercises[0].sets;
    expect([0, 1, 2].map((i) => setBadge(sets, i))).toEqual(['A', '1', 'N']);
  });

  it('summary excludes warm-ups from working sets and unticked sets entirely', () => {
    let d = make();
    const e = d.exercises[0];
    d = updateSet(d, e.key, e.sets[0].id, { type: 'warmup' });
    for (const s of e.sets.slice(0, 2)) d = toggleSet(d, e.key, s.id).draft;
    expect(countUndone(d)).toBe(2);
    d = finishDraft(d, 50 * 60_000);
    expect(summarize(d)).toEqual({ exercises: 1, workingSets: 1, warmupSets: 1, minutes: 50 });
  });
});
