import { describeError } from '../domain/db-error';
import { FIELDS, isChanged as settingsChanged, parseDraft, resetDraft, settingsDraft, toPayload as settingsPayload, type SettingsRow } from '../domain/exercise-settings';
import { indexNames, type NameIndex, type WorkoutDetail } from '../domain/history';
import {
  addExercise, assembleRoutines, exerciseOptions, isCardioRow, changeSets, draftOf, emptyDraft, isChanged, moveExercise, problemOf, removeExercise, routineFromWorkout, sameContent, toPayload,
  type Routine,
} from '../domain/routines';
import { runSave, savedNotice, type SaveResult } from '../domain/save-flow';

const names: NameIndex = indexNames([
  { id: 'sq', name: 'Pritūpimai', kind: 'strength', loadKind: 'external', stepKg: 2.5, aliases: [] },
  { id: 'bp', name: 'Spaudimas', kind: 'strength', loadKind: 'external', stepKg: 2.5, aliases: [] },
  { id: 'run', name: 'Bėgimas', kind: 'cardio', loadKind: 'none', stepKg: null, aliases: [] },
]);

const set = (type: string) => ({ id: type + Math.random(), position: 0, set_type: type, weight_kg: 50, reps: 8, duration_s: null, rpe: null });
const workout = (over: Partial<WorkoutDetail> = {}): WorkoutDetail => ({
  kind: 'workout', id: 'w1', revision: 1, name: 'Kojų diena', local_date: '2025-06-14', started_at: '2025-06-14T07:00:00Z', ended_at: null, session_rpe: null, note: null, source: 'train',
  exercises: [
    { id: 'e1', exercise_id: 'sq', position: 0, superset_group: 1, note: 'sena pastaba', pain: false, sets: [set('warmup'), set('normal'), set('normal'), set('normal')] },
    { id: 'e2', exercise_id: 'bp', position: 1, superset_group: null, note: null, pain: false, sets: [set('warmup'), set('warmup')] },
  ],
  cardio: [{ id: 'c1', exercise_id: 'run', type: 'easy', started_at: '2025-06-14T08:00:00Z', duration_s: 600, distance_m: 2000, avg_hr: null, max_hr: null, rpe: null }],
  ...over,
});

describe('a routine from a done workout', () => {
  const made = routineFromWorkout(workout(), names, 3);

  it('keeps the exercises in order with the number of working sets, and the supersets; no weights, no notes', () => {
    expect(made.draft.name).toBe('Kojų diena');
    expect(made.draft.position).toBe(3);
    expect(made.draft.exercises.map((e) => [e.exerciseId, e.sets, e.supersetGroup, e.note])).toEqual([['sq', 3, 1, null], ['bp', null, null, null], ['run', null, null, null]]);
    expect(made.draft.baseRevision).toBeNull();
  });

  it('a warm-up only exercise has an empty set count, never 0, and is reported', () => {
    expect(made.draft.exercises[1].sets).toBeNull();
    expect(made.warmupOnly).toEqual(['Spaudimas']);
    expect(toPayload(made.draft).exercises[1].sets).toBeNull();
  });

  it('cardio comes after the lifting exercises, without a set count (null, never 0)', () => {
    expect(made.draft.exercises.map((e) => [e.exerciseId, e.sets])).toEqual([['sq', 3], ['bp', null], ['run', null]]);
    expect(toPayload(made.draft).exercises[2]).toMatchObject({ exercise_id: 'run', sets: null, superset_group: null });
  });

  it('two cardio records of one workout are two routine rows, each with its own id', () => {
    const two = routineFromWorkout(workout({ cardio: [...workout().cardio, { ...workout().cardio[0], id: 'c2' }] }), names, 0);
    const run = two.draft.exercises.filter((e) => e.exerciseId === 'run');
    expect(run).toHaveLength(2);
    expect(run[0].id).not.toBe(run[1].id);
  });

  it('the picker offers cardio too, and a cardio row is recognised', () => {
    expect(exerciseOptions(names).some((e) => e.id === 'run')).toBe(true);
    expect(isCardioRow(names, 'run')).toBe(true);
    expect(isCardioRow(names, 'sq')).toBe(false);
    expect(isCardioRow(names, 'nezinomas')).toBe(false);
  });

  it('nothing is saved yet: the new routine is "changed" and needs a name only if it has none', () => {
    expect(isChanged(made.draft, null)).toBe(true);
    expect(problemOf(made.draft)).toBeNull();
    expect(problemOf(routineFromWorkout(workout({ name: null }), names, 0).draft)).toBe('name');
  });
});

describe('editing a routine draft', () => {
  const saved: Routine = {
    id: 'r1', name: 'A', position: 0, archived_at: null, revision: 4, last_change_id: null, updated_at: 'x',
    exercises: [
      { id: 'x1', routine_id: 'r1', exercise_id: 'sq', position: 0, sets: 3, superset_group: null, note: null },
      { id: 'x2', routine_id: 'r1', exercise_id: 'bp', position: 1, sets: null, superset_group: null, note: null },
    ],
  };

  it('a draft equal to the saved routine is unchanged; any edit makes it changed; undoing it makes it unchanged again', () => {
    const d = draftOf(saved);
    expect(isChanged(d, saved)).toBe(false);
    const moved = moveExercise(d, 0, 1);
    expect(isChanged(moved, saved)).toBe(true);
    expect(isChanged(moveExercise(moved, 1, -1), saved)).toBe(false);
    expect(isChanged({ ...d, name: 'B' }, saved)).toBe(true);
  });

  it('up / down move by one and stop at the ends; the order is sent as positions 0, 1, …', () => {
    const d = draftOf(saved);
    expect(moveExercise(d, 0, -1)).toBe(d);
    expect(moveExercise(d, 1, 1)).toBe(d);
    expect(toPayload(moveExercise(d, 0, 1)).exercises.map((e) => [e.exercise_id, e.position])).toEqual([['bp', 0], ['sq', 1]]);
  });

  it('the set count goes up and down by one between 1 and 50; an unknown count starts at 3 and never becomes 0', () => {
    let d = draftOf(saved);
    expect(changeSets(d, 1, -1).exercises[1].sets).toBeNull();
    d = changeSets(d, 1, 1);
    expect(d.exercises[1].sets).toBe(3);
    expect(changeSets(changeSets(changeSets(d, 1, -1), 1, -1), 1, -1).exercises[1].sets).toBeNull(); // 3 → 2 → 1 → empty, not 0
    let big = draftOf({ ...saved, exercises: [{ ...saved.exercises[0], sets: 50 }] });
    big = changeSets(big, 0, 1);
    expect(big.exercises[0].sets).toBe(50);
  });

  it('removing and adding an exercise', () => {
    const d = removeExercise(draftOf(saved), 0);
    expect(toPayload(d).exercises.map((e) => e.exercise_id)).toEqual(['bp']);
    expect(addExercise(d, 'run').exercises).toHaveLength(2);
  });

  it('the sent name is trimmed, the stored order is kept by position, then creation, then id', () => {
    expect(toPayload({ ...emptyDraft(0), name: '  Mano  ' }).routine.name).toBe('Mano');
    const list = assembleRoutines(
      [{ id: 'b', name: 'B', position: 1, archived_at: null, revision: 1, last_change_id: null, updated_at: '' }, { id: 'a', name: 'A', position: 0, archived_at: null, revision: 1, last_change_id: null, updated_at: '' }],
      [{ id: 'e2', routine_id: 'a', exercise_id: 'bp', position: 1, sets: 3, superset_group: null, note: null }, { id: 'e1', routine_id: 'a', exercise_id: 'sq', position: 0, sets: 3, superset_group: null, note: null }],
    );
    expect(list.map((r) => r.id)).toEqual(['a', 'b']);
    expect(list[0].exercises.map((e) => e.id)).toEqual(['e1', 'e2']);
  });
});

describe('saving: a lost answer is not a conflict with itself', () => {
  // a tiny server: one routine, revision and last_change_id, like train_save_routine
  function server() {
    const s = { revision: null as number | null, last: null as string | null, name: '', writes: 0, lose: 0 };
    const send = async (p: ReturnType<typeof toPayload>): Promise<SaveResult> => {
      let r: SaveResult;
      if (s.last === p.change_id) r = { result: 'duplicate', revision: s.revision, last_change_id: s.last };
      else if (p.base_revision !== s.revision) r = { result: 'conflict', revision: s.revision, last_change_id: s.last };
      else {
        s.revision = (s.revision ?? 0) + 1;
        s.last = p.change_id;
        s.name = p.routine.name;
        s.writes++;
        r = { result: 'saved', revision: s.revision, last_change_id: s.last };
      }
      if (s.lose > 0) {
        s.lose--;
        throw new Error('network'); // written (or not), but no answer
      }
      return r;
    };
    return { s, send };
  }
  const run = (d: ReturnType<typeof emptyDraft>, send: ReturnType<typeof server>['send']) =>
    runSave(d, send, toPayload, sameContent, () => `c${Math.random()}`, () => true);

  it('answer lost after the write, then try again: one write, the same revision, nothing pending', async () => {
    const { s, send } = server();
    s.lose = 1;
    const first = await run({ ...emptyDraft(0), name: 'A' }, send);
    expect(first.kind).toBe('unsure');
    expect(first.draft.pending).not.toBeNull();
    const again = await run(first.draft, send);
    expect(again.kind).toBe('saved');
    expect(s.writes).toBe(1);
    expect(s.revision).toBe(1);
    expect(again.draft.pending).toBeNull();
    expect(again.draft.baseRevision).toBe(1);
  });

  it('a change made after the lost answer is sent next, on the revision the server answered: the latest wins, no conflict', async () => {
    const { s, send } = server();
    s.lose = 1;
    const first = await run({ ...emptyDraft(0), name: 'A' }, send);
    const edited = { ...first.draft, name: 'B' };
    const again = await run(edited, send);
    expect(again.kind).toBe('saved');
    expect(s.name).toBe('B');
    expect(s.writes).toBe(2);
    expect(s.revision).toBe(2);
  });

  it('answer lost and the write never happened: trying again writes it once', async () => {
    const { s, send } = server();
    const lost = async (p: ReturnType<typeof toPayload>) => {
      throw new Error('network before the server ' + p.change_id);
    };
    const first = await run({ ...emptyDraft(0), name: 'A' }, lost as never);
    expect(first.kind).toBe('unsure');
    const again = await run(first.draft, send);
    expect(again.kind).toBe('saved');
    expect(s.writes).toBe(1);
  });

  it('a real conflict is reported and the owner version stays untouched', async () => {
    const { s, send } = server();
    const d = { ...emptyDraft(0), name: 'A' };
    expect((await run(d, send)).kind).toBe('saved');
    s.revision = 5; // someone else changed it
    const out = await run({ ...d, baseRevision: 1, changeId: 'x', name: 'Mano' }, send);
    expect(out.kind).toBe('conflict');
    expect(out.draft.name).toBe('Mano');
    expect(s.name).toBe('A');
  });

  it('an error with a code is a failure, not "unsure"', async () => {
    const out = await runSave({ ...emptyDraft(0), name: 'A' }, async () => { throw Object.assign(new Error('x'), { code: '42501' }); }, toPayload, sameContent, () => 'n', () => false);
    expect(out.kind).toBe('failed');
  });
});

describe('exercise settings: empty means the default (null), never 0', () => {
  const row: SettingsRow = { exercise_id: 'sq', rep_min: 6, rep_max: 10, target_rpe: 8.5, rest_s: 120, button_step_kg: 2.5, step_kg: 2, revision: 3, last_change_id: null };

  it('an exercise with no row has all fields empty and sends nulls', () => {
    const d = settingsDraft('sq', null);
    expect(FIELDS.every((f) => d.text[f] === '')).toBe(true);
    expect(settingsPayload(d).settings).toEqual({ exercise_id: 'sq', rep_min: null, rep_max: null, target_rpe: null, rest_s: null, button_step_kg: null, step_kg: null });
    expect(settingsChanged(d, null)).toBe(false);
  });

  it('numbers accept a comma and a dot', () => {
    const d = settingsDraft('sq', null);
    const a = parseDraft({ ...d, text: { ...d.text, buttonStep: '1,25', targetRpe: '8.5' } });
    expect(a.invalid).toEqual([]);
    expect(a.values.buttonStep).toBe(1.25);
    expect(a.values.targetRpe).toBe(8.5);
  });

  it('checks the ranges', () => {
    const d = settingsDraft('sq', null);
    const bad = (text: Partial<typeof d.text>) => parseDraft({ ...d, text: { ...d.text, ...text } }).invalid;
    expect(bad({ restS: '-1' })).toEqual(['restS']);
    expect(bad({ restS: '90,5' })).toEqual(['restS']);
    expect(bad({ restS: '0' })).toEqual([]);
    expect(bad({ repMin: '0' })).toEqual(['repMin']);
    expect(bad({ repMin: '10', repMax: '8' })).toEqual(['repMax']);
    expect(bad({ targetRpe: '8,3' })).toEqual(['targetRpe']);
    expect(bad({ targetRpe: '11' })).toEqual(['targetRpe']);
    expect(bad({ buttonStep: '0,2' })).toEqual(['buttonStep']);
    expect(bad({ stepKg: '0' })).toEqual(['stepKg']);
    expect(bad({ restS: 'abc' })).toEqual(['restS']);
  });

  it('"back to the default" empties every field and sends nulls', () => {
    const d = settingsDraft('sq', row);
    expect(d.text.restS).toBe('120');
    expect(settingsChanged(d, row)).toBe(false);
    const reset = resetDraft(d);
    expect(settingsChanged(reset, row)).toBe(true);
    expect(settingsPayload(reset).settings).toEqual({ exercise_id: 'sq', rep_min: null, rep_max: null, target_rpe: null, rest_s: null, button_step_kg: null, step_kg: null });
    expect(JSON.stringify(settingsPayload(reset))).not.toContain(':0');
  });

  it('the default weight step is shown as an empty field', () => {
    expect(settingsDraft('sq', { ...row, button_step_kg: 1.25 }).text.buttonStep).toBe('');
    expect(settingsChanged(settingsDraft('sq', { ...row, button_step_kg: 1.25 }), { ...row, button_step_kg: 1.25 })).toBe(false);
  });
});

describe('what an error screen may show', () => {
  it('a missing table, view or function means the database is not updated yet', () => {
    for (const code of ['PGRST205', 'PGRST202', '42P01', '42883']) expect(describeError({ code, message: 'secret' })).toEqual({ code, dbMissing: true });
  });
  it('another code is shown as a code only; a message, a key or no code is never shown', () => {
    expect(describeError({ code: '57014', message: 'timeout' })).toEqual({ code: '57014', dbMissing: false });
    expect(describeError(new Error('Bearer sb_secret_abc'))).toEqual({ code: null, dbMissing: false });
    expect(describeError({ code: 'sb_secret_abc with spaces and long text' })).toEqual({ code: null, dbMissing: false });
    expect(describeError(null)).toEqual({ code: null, dbMissing: false });
  });
});

describe('the line after "Išsaugoti" follows what is true now', () => {
  it('waiting without a connection: it will be sent later; waiting with one: it is being sent', () => {
    expect(savedNotice({ waiting: 1, needsOwner: 0, online: false })).toBe('offline');
    expect(savedNotice({ waiting: 2, needsOwner: 0, online: true })).toBe('sending');
  });
  it('nothing waits any more: it is sent (never "will be sent when there is a connection")', () => {
    expect(savedNotice({ waiting: 0, needsOwner: 0, online: true })).toBe('sent');
    expect(savedNotice({ waiting: 0, needsOwner: 0, online: false })).toBe('sent');
  });
  it('a conflict or a refusal waits for the owner: no claim is made', () => {
    expect(savedNotice({ waiting: 0, needsOwner: 1, online: true })).toBeNull();
    expect(savedNotice({ waiting: 1, needsOwner: 1, online: false })).toBeNull();
  });
});

describe('cardio in a routine', () => {
  it('a new cardio row has no set count and is sent as null, never 0', () => {
    const d = addExercise(emptyDraft(0), 'run');
    expect(d.exercises[0].sets).toBeNull();
    expect(toPayload({ ...d, name: 'A' }).exercises[0].sets).toBeNull();
  });
  it('a saved routine with cardio opens as it was and is not "changed"', () => {
    const saved: Routine = {
      id: 'r', name: 'A', position: 0, archived_at: null, revision: 1, last_change_id: null, updated_at: 'x',
      exercises: [{ id: 'x1', routine_id: 'r', exercise_id: 'run', position: 0, sets: null, superset_group: null, note: null }],
    };
    expect(isChanged(draftOf(saved), saved)).toBe(false);
  });
});
