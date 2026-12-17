import type { SetResult } from '../domain/metrics';
import {
  addExercise, addSet, countUndone, createDraft, finishDraft, moveExercise, removeSet, replaceExercise, rememberReps, restoreReps, setNote,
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

  describe('reps are a whole number from 1', () => {
    const blank = () => createDraft({ name: 'T', routineId: null, items: [{ exerciseId: 'new', sets: 1 }], startedAt: 0, lastTime });

    it.each([0, -3, 2.5, null, 1001])('reps %p are unknown (null) and the set cannot be ticked', (value) => {
      const d = blank();
      const e = d.exercises[0];
      const typed = updateSet(d, e.key, e.sets[0].id, { reps: value });
      expect(typed.exercises[0].sets[0].reps).toBeNull();
      expect(toggleSet(typed, e.key, e.sets[0].id).ticked).toBe(false);
    });

    it('accepts 1 and a ticked set records it', () => {
      const d = blank();
      const e = d.exercises[0];
      const r = toggleSet(updateSet(d, e.key, e.sets[0].id, { reps: 1 }), e.key, e.sets[0].id);
      expect(r.ticked).toBe(true);
      expect(r.draft.exercises[0].sets[0].reps).toBe(1);
    });

    it('a grey hint that is not a valid number does not let the set be ticked', () => {
      const d = createDraft({ name: 'T', routineId: null, items: [{ exerciseId: 'bad', sets: 1 }], startedAt: 0, lastTime: () => [{ type: 'normal', weight: 10, reps: 0, rpe: null }] });
      const e = d.exercises[0];
      expect(e.sets[0].hint.reps).toBeNull();
      expect(toggleSet(d, e.key, e.sets[0].id).ticked).toBe(false);
    });

    it('a ticked set whose reps are cleared gets the number it had on entering the field back', () => {
      let d = make();
      const e = d.exercises[0];
      d = toggleSet(updateSet(d, e.key, e.sets[0].id, { reps: 9 }), e.key, e.sets[0].id).draft;
      d = rememberReps(d, e.key, e.sets[0].id); // field entered
      d = updateSet(d, e.key, e.sets[0].id, { reps: null });
      expect(d.exercises[0].sets[0]).toMatchObject({ done: true, reps: null });
      d = restoreReps(d, e.key, e.sets[0].id);
      expect(d.exercises[0].sets[0]).toMatchObject({ done: true, reps: 9 });
      d = rememberReps(d, e.key, e.sets[0].id);
      d = updateSet(d, e.key, e.sets[0].id, { reps: 0 });
      expect(restoreReps(d, e.key, e.sets[0].id).exercises[0].sets[0].reps).toBe(9);
    });

    it('deleting digits one by one restores the value from before, not an in-between digit', () => {
      let d = make();
      const e = d.exercises[0];
      d = toggleSet(updateSet(d, e.key, e.sets[0].id, { reps: 12 }), e.key, e.sets[0].id).draft;
      d = rememberReps(d, e.key, e.sets[0].id);
      d = updateSet(d, e.key, e.sets[0].id, { reps: 1 }); // Backspace once: "1"
      d = updateSet(d, e.key, e.sets[0].id, { reps: null }); // Backspace twice: ""
      expect(restoreReps(d, e.key, e.sets[0].id).exercises[0].sets[0].reps).toBe(12);
    });

    it('typing a new number over a ticked set keeps the new number', () => {
      let d = make();
      const e = d.exercises[0];
      d = toggleSet(d, e.key, e.sets[0].id).draft;
      d = rememberReps(d, e.key, e.sets[0].id);
      d = updateSet(d, e.key, e.sets[0].id, { reps: null });
      d = updateSet(d, e.key, e.sets[0].id, { reps: 7 });
      expect(restoreReps(d, e.key, e.sets[0].id).exercises[0].sets[0].reps).toBe(7);
    });

    it('after a new number is kept, the next time the field is entered it is the remembered one', () => {
      let d = make();
      const e = d.exercises[0];
      d = toggleSet(d, e.key, e.sets[0].id).draft;
      d = updateSet(d, e.key, e.sets[0].id, { reps: 7 });
      d = restoreReps(d, e.key, e.sets[0].id);
      d = rememberReps(d, e.key, e.sets[0].id);
      d = updateSet(d, e.key, e.sets[0].id, { reps: null });
      expect(restoreReps(d, e.key, e.sets[0].id).exercises[0].sets[0].reps).toBe(7);
    });

    it('does not touch an unticked set when leaving the field', () => {
      const d = make();
      const e = d.exercises[0];
      expect(restoreReps(d, e.key, e.sets[0].id)).toEqual(d);
    });

    it('the − button never goes below 1', () => {
      const s = make().exercises[1].sets[0]; // grey hint: 10 reps
      expect(stepReps({ ...s, reps: 1 }, -1)).toBe(1);
      expect(stepReps({ ...s, reps: null, hint: { weight: null, reps: null } }, -1)).toBe(1);
    });
  });

  describe('replacing an exercise (SPEC L6)', () => {
    it('with no ticked sets the exercise is replaced in place, keeping typed values', () => {
      let d = make();
      const e = d.exercises[0];
      d = updateSet(d, e.key, e.sets[0].id, { weight: 62.5, reps: 8 });
      d = replaceExercise(d, e.key, 'row', lastTime);
      expect(d.exercises.map((x) => x.exerciseId)).toEqual(['row', 'row']);
      const sets = d.exercises[0].sets;
      expect(d.exercises[0].key).toBe(e.key);
      expect(sets).toHaveLength(3);
      expect(sets[0]).toMatchObject({ weight: 62.5, reps: 8 });
      expect(sets[1].hint).toEqual({ weight: 40, reps: 10 }); // untouched sets get the new exercise's numbers
    });

    it('ticked sets stay with the old exercise; the new one follows it with the remaining sets', () => {
      let d = make();
      const e = d.exercises[0];
      d = toggleSet(d, e.key, e.sets[0].id).draft;
      d = updateSet(d, e.key, e.sets[1].id, { weight: 55 });
      d = replaceExercise(d, e.key, 'row', lastTime);
      expect(d.exercises.map((x) => x.exerciseId)).toEqual(['press', 'row', 'row']);
      const [old, moved] = d.exercises;
      expect(old.key).toBe(e.key);
      expect(old.sets).toHaveLength(1);
      expect(old.sets[0]).toMatchObject({ done: true, weight: 60, reps: 12 });
      expect(moved.sets).toHaveLength(2);
      expect(moved.sets.every((s) => !s.done)).toBe(true);
      expect(moved.sets[0].weight).toBe(55); // a value typed before the swap is not lost
      expect(moved.sets[1].hint).toEqual({ weight: 40, reps: 10 });
      expect(moved.key).not.toBe(e.key);
    });

    it('when every set is ticked the new exercise gets one empty set', () => {
      let d = make();
      const e = d.exercises[0];
      for (const s of e.sets) d = toggleSet(d, e.key, s.id).draft;
      d = replaceExercise(d, e.key, 'row', lastTime);
      expect(d.exercises[0].sets).toHaveLength(3);
      expect(d.exercises[1]).toMatchObject({ exerciseId: 'row' });
      expect(d.exercises[1].sets).toHaveLength(1);
      expect(d.exercises[1].sets[0]).toMatchObject({ done: false, weight: null, reps: null });
    });

    it('the old exercise keeps its note; the new one starts without', () => {
      let d = make();
      const e = d.exercises[0];
      d = setNote(d, e.key, 'sėdynė 4');
      d = toggleSet(d, e.key, e.sets[0].id).draft;
      d = replaceExercise(d, e.key, 'row', lastTime);
      expect(d.exercises.map((x) => x.note)).toEqual(['sėdynė 4', '', '']);
    });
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
    expect(stepWeight({ ...s, weight: 60 }, 1.25, 1)).toBe(61.25); // default step, one press
    expect(stepWeight({ ...s, weight: 60 }, 1.25, -1)).toBe(58.75);
    expect(stepWeight({ ...s, weight: 101.25 }, 0.5, 1)).toBe(101.75);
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
