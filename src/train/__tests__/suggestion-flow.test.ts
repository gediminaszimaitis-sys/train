import {
  applyAnswer, baseOf, emptyQueue, enqueue, inConflict, sendable, suggestionChain, type DecidePayload, type SuggestPayload,
} from '../domain/change-queue';
import type { SetType } from '../domain/metrics';
import { overlayProgress, type ProgressExercise, type ProgressSet, type ProgressWorkout } from '../domain/progress';
import {
  canFill, decidedKeys, fillPlan, keyOf, lastAnyDateOf, offerFor, openRowFor, recordOf, sessionsOf, type SuggestionRecord,
} from '../domain/suggestion-flow';
import type { StoredExercise, StoredSet, StoredWorkout } from '../domain/workout-record';
import { buildSuggestionHistory, chooseEntries } from '../data/suggestion-client';

// Fictional data only; every number is worked out by hand in the comment above its test.
const BENCH = 'e-bench';
const ROW = 'e-row';
const set = (weight: number | null, reps: number | null, rpe: number | null = null, type: SetType = 'normal'): ProgressSet => ({ type, weight, reps, durationS: null, rpe });
const ex = (exerciseId: string, sets: ProgressSet[], pain = false): ProgressExercise => ({ exerciseId, kind: 'strength', loadKind: 'external', sets, pain });
const wk = (id: string, localDate: string, exercises: ProgressExercise[]): ProgressWorkout => ({ id, localDate, startedAt: `${localDate}T08:00:00.000Z`, exercises });
const base = { kind: 'strength', loadKind: 'external' } as const;

describe('sessionsOf / lastAnyDateOf', () => {
  const ws = [
    wk('w1', '2026-12-01', [ex(BENCH, [set(60, 12, 8)])]),
    wk('w3', '2026-12-15', [ex(BENCH, [set(62.5, 10, 8)], true), ex(ROW, [set(30, 10, 8)])]),
    wk('w2', '2026-12-08', [ex(ROW, [set(30, 12, 8)])]),
  ];
  test('the exercise\'s workouts, newest first, with the pain mark of each', () => {
    const { sessions, ids } = sessionsOf(ws, BENCH);
    expect(ids).toEqual(['w3', 'w1']);
    expect(sessions.map((s) => [s.localDate, s.pain])).toEqual([['2026-12-15', true], ['2026-12-01', false]]);
  });
  test('an exercise done twice in one workout is one session (pain if either was marked)', () => {
    const w = wk('w9', '2026-12-20', [ex(BENCH, [set(60, 10, 8)]), ex(BENCH, [set(60, 8, 9)], true)]);
    const { sessions } = sessionsOf([w], BENCH);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].sets).toHaveLength(2);
    expect(sessions[0].pain).toBe(true);
  });
  test('the latest day of any workout or cardio, never after today', () => {
    expect(lastAnyDateOf(ws, ['2026-12-17'], '2026-12-20')).toBe('2026-12-17');
    expect(lastAnyDateOf(ws, ['2026-12-17'], '2026-12-16')).toBe('2026-12-15');
    expect(lastAnyDateOf([], [], '2026-12-16')).toBeNull();
  });
});

describe('offerFor: the owner\'s hand-worked cases', () => {
  const offer = (workouts: ProgressWorkout[], over: Partial<Parameters<typeof offerFor>[0]> = {}) =>
    offerFor({ exercise: { exerciseId: BENCH, ...base }, workouts, cardioDates: [], today: '2026-12-20', settings: null, defaultStepKg: 2.5, ...over });

  // 60 kg 12/12/12, RPE 8.5/9/9 three days ago: every set at the top (12), RPE <= 9 -> + one step 62.5 kg, reps from the bottom: 10/10/10
  test('every set at the top of the range, RPE 9 or less: 62.5 kg x 10/10/10', () => {
    const o = offer([wk('w1', '2026-12-17', [ex(BENCH, [set(60, 12, 8.5), set(60, 12, 9), set(60, 12, 9)])])])!;
    expect(o.suggestion).toMatchObject({ code: 'step_up', weight: 62.5, reps: [10, 10, 10] });
    expect(o.basedOnWorkoutId).toBe('w1');
    expect(o.key).toBe(keyOf(BENCH, 'w1', 'dp-1'));
  });
  // 22.5 kg, step 2.5, 20 days since ANY workout (> 14): break, 22.5 x 0.9 = 20.25 -> nearest step 20
  test('break: 22.5 kg, step 2.5 -> 20 kg', () => {
    const o = offer([wk('w1', '2026-11-30', [ex(BENCH, [set(22.5, 10, 8)])])])!;
    expect(o.suggestion).toMatchObject({ code: 'break', weight: 20 });
  });
  // the exercise was done 20 days ago, but another workout 3 days ago (and 28 days is not passed): not a break
  test('an exercise that rotated out is not a break (another workout 3 days ago)', () => {
    const o = offer([wk('w1', '2026-11-30', [ex(BENCH, [set(60, 12, 8), set(60, 12, 8)])]), wk('w2', '2026-12-17', [ex(ROW, [set(30, 10, 8)])])])!;
    expect(o.suggestion.code).toBe('step_up');
  });
  test('cardio on its own counts as a workout for the break rule', () => {
    const o = offer([wk('w1', '2026-11-30', [ex(BENCH, [set(60, 12, 8), set(60, 12, 8)])])], { cardioDates: ['2026-12-18'] })!;
    expect(o.suggestion.code).toBe('step_up');
  });
  test('pain: the weight is not raised, and the specialist is advised', () => {
    const o = offer([wk('w1', '2026-12-17', [ex(BENCH, [set(60, 12, 8), set(60, 12, 8)], true)])])!;
    expect(o.suggestion).toMatchObject({ code: 'pain', weight: 60, adviseSpecialist: true });
  });
  test('the owner\'s settings are used: range 6-8 and step 5', () => {
    const o = offer([wk('w1', '2026-12-17', [ex(BENCH, [set(100, 8, 8), set(100, 8, 8)])])], { settings: { repMin: 6, repMax: 8, targetRpe: null, stepKg: 5 } })!;
    expect(o.suggestion).toMatchObject({ code: 'step_up', weight: 105, reps: [6, 6] });
  });
  test('nothing to offer: no earlier workout, or an exercise with seconds instead of reps', () => {
    expect(offer([])).toBeNull();
    expect(offer([wk('w1', '2026-12-17', [ex(ROW, [set(30, 10, 8)])])])).toBeNull();
    expect(offerFor({ exercise: { exerciseId: BENCH, kind: 'time', loadKind: 'bodyweight' }, workouts: [wk('w1', '2026-12-17', [{ ...ex(BENCH, [set(null, null)]), kind: 'time' }])], cardioDates: [], today: '2026-12-20', settings: null, defaultStepKg: null })).toBeNull();
  });
  test('the record the server stores carries the rule version, the code and the reason facts', () => {
    const o = offer([wk('w1', '2026-12-17', [ex(BENCH, [set(60, 12, 8), set(60, 12, 8)])])])!;
    const r = recordOf('s1', BENCH, o);
    expect(r).toMatchObject({ id: 's1', exercise_id: BENCH, based_on_workout_id: 'w1', rule_version: 'dp-1', rule_code: 'step_up', weight_kg: 62.5, reps: [10, 10], advise_specialist: false });
    expect(r.facts).toMatchObject({ lastWeight: 60 });
  });
});

const sset = (id: string, over: Partial<StoredSet> = {}): StoredSet => ({ id, type: 'normal', weight: null, reps: null, durationS: null, rpe: null, done: false, completedAt: null, ...over });
const sex = (sets: StoredSet[], over: Partial<StoredExercise> = {}): StoredExercise => ({ id: 'x1', exerciseId: BENCH, kind: 'strength', loadKind: 'external', supersetGroup: null, note: '', pain: false, sets, ...over });

describe('fillPlan: accepting only fills in planned numbers, it never ticks', () => {
  test('the sets that are not ticked, in order: the i-th set gets the i-th reps; warm-up and ticked sets stay', () => {
    const e = sex([sset('a', { type: 'warmup', weight: 20, reps: 10 }), sset('b', { done: true, weight: 60, reps: 10 }), sset('c'), sset('d'), sset('e')]);
    expect(fillPlan(e, 62.5, [10, 9])).toEqual([{ setId: 'c', weight: 62.5, reps: 10 }, { setId: 'd', weight: 62.5, reps: 9 }, { setId: 'e', weight: 62.5 }]);
  });
  test('a drop set (and any other type) is left alone: only normal and failure sets get the numbers', () => {
    const e = sex([sset('a'), sset('b', { type: 'failure' }), sset('c', { type: 'drop', weight: 40, reps: 12 }), sset('d', { type: 'warmup' })]);
    expect(fillPlan(e, 62.5, [10, 9, 8])).toEqual([{ setId: 'a', weight: 62.5, reps: 10 }, { setId: 'b', weight: 62.5, reps: 9 }]);
    expect(canFill(sex([sset('c', { type: 'drop' })]))).toBe(false);
  });
  test('fewer sets than suggested reps: no set is added', () => {
    expect(fillPlan(sex([sset('a')]), 60, [10, 10, 10])).toEqual([{ setId: 'a', weight: 60, reps: 10 }]);
  });
  test('an exercise with no weight in kg (assisted): only reps, the weight stays unknown (null, never 0)', () => {
    expect(fillPlan(sex([sset('a')], { loadKind: 'assisted' }), null, [8])).toEqual([{ setId: 'a', reps: 8 }]);
  });
  test('all ticked or only warm-ups: nothing to fill; a time exercise is never filled', () => {
    expect(fillPlan(sex([sset('a', { done: true })]), 60, [10])).toEqual([]);
    expect(canFill(sex([sset('a', { done: true }), sset('b', { type: 'warmup' })]))).toBe(false);
    expect(canFill(sex([sset('a')]))).toBe(true);
    expect(fillPlan(sex([sset('a')], { kind: 'time' }), 60, [10])).toEqual([]);
  });
});

describe('decided suggestions are not asked again', () => {
  const rows = [
    { id: 's1', exercise_id: BENCH, based_on_workout_id: 'w1', rule_version: 'dp-1', status: 'rejected', revision: 2 },
    { id: 's2', exercise_id: ROW, based_on_workout_id: 'w2', rule_version: 'dp-1', status: 'proposed', revision: 1 },
  ];
  const waiting: SuggestionRecord = { id: 's3', exercise_id: 'e-squat', based_on_workout_id: 'w3', rule_version: 'dp-1', rule_code: 'more_reps', weight_kg: 80, reps: [8], facts: {}, advise_specialist: false };
  test('a decided one (on the server or waiting on the phone) is hidden; a written but undecided one is not', () => {
    const d = decidedKeys(rows, [waiting]);
    expect(d.has(keyOf(BENCH, 'w1', 'dp-1'))).toBe(true);
    expect(d.has(keyOf('e-squat', 'w3', 'dp-1'))).toBe(true);
    expect(d.has(keyOf(ROW, 'w2', 'dp-1'))).toBe(false);
    expect(openRowFor(rows, keyOf(ROW, 'w2', 'dp-1'))?.id).toBe('s2');
    expect(openRowFor(rows, keyOf(BENCH, 'w1', 'dp-1'))).toBeNull();
  });
  test('another rule version asks again', () => {
    expect(decidedKeys(rows, []).has(keyOf(BENCH, 'w1', 'dp-2'))).toBe(false);
  });
});

describe('the decision goes through the queue', () => {
  let n = 0;
  const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const T = '2026-12-27T08:00:00.000Z';
  const record: SuggestionRecord = { id: 's1', exercise_id: BENCH, based_on_workout_id: 'w1', rule_version: 'dp-1', rule_code: 'step_up', weight_kg: 62.5, reps: [10, 10], facts: {}, advise_specialist: false };
  const add = (q = emptyQueue(), open: number | null = null, decision: 'accept' | 'reject' = 'accept') => {
    let cur = q;
    if (open === null) {
      cur = enqueue(cur, { kind: 'suggest', chain: suggestionChain('s1'), target: 's1', serverRevision: null, createdAt: T, newId: ids, make: (_b, c): SuggestPayload => ({ change_id: c, base_revision: null, suggestion: record }) }).queue;
    }
    return enqueue(cur, { kind: 'decide', chain: suggestionChain('s1'), target: 's1', serverRevision: open ?? 1, createdAt: T, newId: ids, make: (b, c): DecidePayload => ({ id: 's1', change_id: c, base_revision: b as number, decision }) }).queue;
  };

  test('a new suggestion: written first, the decision after it on revision 1; one entry is sent at a time', () => {
    const q = add();
    expect(q.entries.map((e) => e.kind)).toEqual(['suggest', 'decide']);
    expect(baseOf(q.entries[1])).toBe(1);
    expect(sendable(q).map((e) => e.kind)).toEqual(['suggest']);
  });
  test('after "saved" the decision is the next to send, on the revision the server made', () => {
    const q = add();
    const a = applyAnswer(q, q.entries[0].id, { result: 'saved', revision: 1, last_change_id: q.entries[0].id }, ids);
    expect(a.queue.entries.map((e) => e.kind)).toEqual(['decide']);
    expect(baseOf(a.queue.entries[0])).toBe(1);
    const b = applyAnswer(a.queue, a.queue.entries[0].id, { result: 'saved', revision: 2, last_change_id: a.queue.entries[0].id }, ids);
    expect(b.queue.entries).toEqual([]);
  });
  test('a suggestion already on the server (written, not decided): only the decision, on its revision', () => {
    const q = add(emptyQueue(), 1);
    expect(q.entries.map((e) => e.kind)).toEqual(['decide']);
    expect(baseOf(q.entries[0])).toBe(1);
  });
  test('two decisions are never merged into one (a decision does not replace the earlier one)', () => {
    const q = add(add(emptyQueue(), 1, 'accept'), 1, 'reject');
    expect(q.entries.filter((e) => e.kind === 'decide')).toHaveLength(2);
  });
  test('decided on another phone: "conflict" waits for the owner, nothing is overwritten or dropped silently', () => {
    const q = add(emptyQueue(), 1);
    const a = applyAnswer(q, q.entries[0].id, { result: 'conflict', revision: 2, last_change_id: 'other' }, ids);
    expect(a.outcome).toBe('conflict');
    expect(a.queue.entries[0].state).toBe('conflict');
    expect(inConflict(a.queue, suggestionChain('s1'))).toBe(true);
  });
  test('"stale" and "not_found" are refusals the owner sees', () => {
    const q = add();
    expect(applyAnswer(q, q.entries[0].id, { result: 'stale', revision: null, last_change_id: null }, ids).queue.entries[0].state).toBe('failed');
    expect(applyAnswer(q, q.entries[0].id, { result: 'not_found', revision: null, last_change_id: null }, ids).queue.entries[0].state).toBe('failed');
  });
});

describe('the phone\'s own finished workout counts at once, with its pain mark', () => {
  const sw: StoredWorkout = {
    id: 'w-new', name: null, phase: 'finished', startedAt: '2026-12-26T08:00:00.000Z', endedAt: '2026-12-26T09:00:00.000Z', routineId: null, sessionRpe: null, note: '',
    exercises: [sex([sset('a', { weight: 60, reps: 12, rpe: 8, done: true, completedAt: '2026-12-26T08:10:00.000Z' })], { pain: true })],
  } as unknown as StoredWorkout;
  test('overlayProgress carries pain, so a suggestion made offline right after a workout with pain does not raise the weight', () => {
    const merged = overlayProgress([wk('w-old', '2026-12-01', [ex(BENCH, [set(60, 12, 8), set(60, 12, 8)])])], [sw], null);
    const o = offerFor({ exercise: { exerciseId: BENCH, ...base }, workouts: merged, cardioDates: [], today: '2026-12-27', settings: null, defaultStepKg: 2.5 })!;
    expect(o.basedOnWorkoutId).toBe('w-new');
    expect(o.suggestion.code).toBe('pain');
  });
});

describe('the history read: the last two workouts of each exercise, with pain', () => {
  const workouts = [
    { id: 'w1', local_date: '2026-12-01', started_at: '2026-12-01T08:00:00Z' },
    { id: 'w2', local_date: '2026-12-08', started_at: '2026-12-08T08:00:00Z' },
    { id: 'w3', local_date: '2026-12-15', started_at: '2026-12-15T08:00:00Z' },
  ];
  const entries = [
    { id: 'n1', workout_id: 'w1', exercise_id: BENCH, position: 0, pain: false },
    { id: 'n2', workout_id: 'w2', exercise_id: BENCH, position: 0, pain: true },
    { id: 'n3', workout_id: 'w3', exercise_id: BENCH, position: 0, pain: false },
    { id: 'n4', workout_id: 'w3', exercise_id: 'e-run', position: 1, pain: false },
    { id: 'n5', workout_id: 'unfinished', exercise_id: BENCH, position: 0, pain: false },
  ];
  test('only the two latest workouts of an exercise are chosen; entries of unfinished workouts are not', () => {
    expect(chooseEntries(entries, workouts).map((e) => e.id).sort()).toEqual(['n2', 'n3', 'n4']);
  });
  test('the workouts keep their days (the rule needs them), sets only for the chosen entries, unknown stays null', () => {
    const built = buildSuggestionHistory(
      [{ id: BENCH, kind: 'strength', load_kind: 'external' }, { id: 'e-run', kind: 'cardio', load_kind: 'none' }],
      workouts, chooseEntries(entries, workouts),
      [{ workout_exercise_id: 'n2', position: 0, set_type: 'normal', weight_kg: '60.000', reps: 10, duration_s: null, rpe: null }, { workout_exercise_id: 'n3', position: 0, set_type: 'normal', weight_kg: '62.500', reps: 8, duration_s: null, rpe: '8.5' }],
    );
    expect(built.map((w) => w.localDate)).toEqual(['2026-12-01', '2026-12-08', '2026-12-15']);
    expect(built[0].exercises).toEqual([]);
    expect(built[1].exercises[0]).toMatchObject({ exerciseId: BENCH, pain: true, sets: [{ weight: 60, reps: 10, rpe: null }] });
    expect(built[2].exercises).toHaveLength(1); // the cardio exercise is not a strength or time exercise
    expect(built[2].exercises[0].sets[0]).toMatchObject({ weight: 62.5, rpe: 8.5 });
  });
});
