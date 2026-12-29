import { readRecord, newWorkout, countDone, canFinish, checkFinish, finishRecord, toWorkoutPayload, lastCompletedAt, CARDIO_FORMAT, MAX_FORMAT, type StoredWorkout } from '../domain/workout-record';
import { addCardioCard, checkCardioCard, patchCardioCard, removeCardioCard, tickCardioCard, unrecordedCards, untickCardioCard, exerciseFromInfo, addExercise, tickSet, patchSet } from '../domain/workout-edit';
import { specFromRoutine } from '../components/today-routines';

const T0 = new Date('2026-12-30T08:00:00Z');
const RUN = 'run-id';
const start = (): StoredWorkout => newWorkout({ userId: 'u', name: 'Kojos', now: T0 });
const withCard = (): { w: StoredWorkout; id: string } => {
  const w = addCardioCard(start(), RUN, 'Bėgimas');
  return { w, id: w.cardioCards![0].id };
};
const typed = (w: StoredWorkout, id: string, p: Parameters<typeof patchCardioCard>[2]) => patchCardioCard(w, id, p);

describe('a cardio card in the workout in progress', () => {
  it('is written as format 2 only when the workout has cardio; a plain workout stays format 1', () => {
    expect(start().format).toBe(1);
    expect(withCard().w.format).toBe(CARDIO_FORMAT);
  });

  it('what is typed is kept as typed (comma stays a comma, nothing is turned into 0)', () => {
    const { w, id } = withCard();
    const c = typed(typed(w, id, { duration: '26:00' }), id, { distanceKm: '4,2' }).cardioCards![0];
    expect(c.duration).toBe('26:00');
    expect(c.distanceKm).toBe('4,2');
    expect(c.avgHr).toBe('');
    expect(c.values).toBeNull();
  });

  it('cannot be ticked without a number: nothing changes, and the form rules say why', () => {
    const { w, id } = withCard();
    expect(tickCardioCard(w, id, T0)).toBe(w);
    const r = checkCardioCard(w.cardioCards![0]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.duration).toBe('required');
  });

  it('ticks with a comma or a dot; unknown fields stay null (never 0); minutes as a bare number', () => {
    const { w, id } = withCard();
    const a = tickCardioCard(typed(typed(w, id, { duration: '45' }), id, { distanceKm: '8,5' }), id, new Date('2026-12-30T09:00:00Z')).cardioCards![0];
    expect(a.done).toBe(true);
    expect(a.values).toEqual({ type: null, durationS: 2700, distanceM: 8500, avgHr: null, maxHr: null, rpe: null });
    const b = tickCardioCard(typed(typed(w, id, { duration: '1:02:05' }), id, { distanceKm: '8.5' }), id, T0).cardioCards![0];
    expect(b.values).toMatchObject({ durationS: 3725, distanceM: 8500 });
    // only a heart rate is enough; the duration and the distance stay null
    const c = tickCardioCard(typed(w, id, { avgHr: '140' }), id, T0).cardioCards![0];
    expect(c.values).toEqual({ type: null, durationS: null, distanceM: null, avgHr: 140, maxHr: null, rpe: null });
  });

  it('refuses what the cardio form refuses: heart rate range, max below average, RPE steps, a bad duration', () => {
    const { w, id } = withCard();
    const bad = (p: Parameters<typeof patchCardioCard>[2]) => tickCardioCard(typed(typed(w, id, { duration: '20:00' }), id, p), id, T0).cardioCards![0].done;
    expect(bad({ avgHr: '20' })).toBe(false);
    expect(bad({ avgHr: '150', maxHr: '140' })).toBe(false);
    expect(bad({ rpe: '7,3' })).toBe(false);
    expect(bad({ rpe: '7,5' })).toBe(true);
    expect(tickCardioCard(typed(w, id, { duration: '12:75' }), id, T0).cardioCards![0].done).toBe(false);
  });

  it('a ticked card is locked; "Keisti" (untick) unlocks it and the typed text is still there', () => {
    const { w, id } = withCard();
    const ticked = tickCardioCard(typed(w, id, { duration: '30' }), id, T0);
    expect(patchCardioCard(ticked, id, { duration: '99' }).cardioCards![0].duration).toBe('30');
    const open = untickCardioCard(ticked, id).cardioCards![0];
    expect(open).toMatchObject({ done: false, completedAt: null, values: null, duration: '30' });
  });

  it('only a card that is not ticked can be removed; removing the last one returns the record to format 1', () => {
    const { w, id } = withCard();
    const ticked = tickCardioCard(typed(w, id, { duration: '30' }), id, T0);
    expect(removeCardioCard(ticked, id).cardioCards).toHaveLength(1);
    const gone = removeCardioCard(w, id);
    expect(gone.cardioCards).toBeUndefined();
    expect(gone.format).toBe(1);
  });
});

describe('finishing with cardio', () => {
  const ready = () => {
    const { w, id } = withCard();
    return { id, w: tickCardioCard(typed(typed(w, id, { duration: '25:00' }), id, { distanceKm: '4,2' }), id, new Date('2026-12-30T09:00:00Z')) };
  };

  it('a ticked card alone is something to finish; with no tick at all it is not', () => {
    const { w } = ready();
    expect(countDone(w)).toBe(1);
    expect(canFinish(w)).toBe(true);
    expect(checkFinish(w, new Date('2026-12-30T09:10:00Z'))).toEqual({ ok: true });
    expect(canFinish(withCard().w)).toBe(false);
  });

  it('the finished workout sends the card as its cardio: same id, start = tick minus duration, unknown null, no cards left', () => {
    const { w, id } = ready();
    const done = finishRecord(w, new Date('2026-12-30T09:05:00Z'));
    expect(done.cardioCards).toBeUndefined();
    expect(done.format).toBe(1);
    const p = toWorkoutPayload(done);
    expect(p.exercises).toEqual([]);
    expect(p.cardio).toEqual([{
      id, exercise_id: RUN, type: null, started_at: '2026-12-30T08:35:00.000Z', duration_s: 1500, distance_m: 4200,
      avg_hr: null, max_hr: null, rpe: null, source: 'train', external_key: null, import_id: null,
    }]);
    // every send of the same finished workout carries the same ids and the same change id (no duplicates on a retry)
    expect(toWorkoutPayload(done).cardio[0].id).toBe(id);
    expect(toWorkoutPayload(done).change_id).toBe(p.change_id);
  });

  it('the start is never before the workout began (a long duration typed for a short workout)', () => {
    const { w, id } = withCard();
    const t = tickCardioCard(typed(w, id, { duration: '5:00:00' }), id, new Date('2026-12-30T08:30:00Z'));
    expect(toWorkoutPayload(finishRecord(t, new Date('2026-12-30T08:40:00Z'))).cardio[0].started_at).toBe(T0.toISOString());
  });

  it('sets and cardio go together; a card that is not ticked is not sent but is named in the warning list', () => {
    let w = start();
    w = addExercise(w, exerciseFromInfo({ id: 'sq', name: 'Pritūpimai', kind: 'strength', loadKind: 'external' }, 1));
    const exId = w.exercises[0].id;
    const setId = w.exercises[0].sets[0].id;
    w = tickSet(patchSet(w, exId, setId, { weight: 60, reps: 5 }), exId, setId, new Date('2026-12-30T08:20:00Z'), null);
    w = addCardioCard(w, RUN, 'Bėgimas');
    const left = unrecordedCards(typed(w, w.cardioCards![0].id, { duration: '10:00' }));
    expect(left).toEqual([{ id: w.cardioCards![0].id, exerciseId: RUN, name: 'Bėgimas', typed: true }]);
    expect(unrecordedCards(w)[0].typed).toBe(false);
    const p = toWorkoutPayload(finishRecord(w, new Date('2026-12-30T08:40:00Z')));
    expect(p.exercises).toHaveLength(1);
    expect(p.cardio).toEqual([]);
  });

  it('cardio carried from an earlier edit is kept next to the new cards', () => {
    const { w } = ready();
    const carried = { id: 'old', exercise_id: RUN, type: null, started_at: '2026-12-30T08:01:00Z', duration_s: 60, distance_m: null, avg_hr: null, max_hr: null, rpe: null };
    const p = toWorkoutPayload(finishRecord({ ...w, cardio: [carried] }, new Date('2026-12-30T09:05:00Z')));
    expect(p.cardio.map((c) => c.id)).toEqual(['old', w.cardioCards![0].id]);
  });

  it('the offered end of an idle workout counts a ticked card too', () => {
    expect(lastCompletedAt(ready().w)).toBe('2026-12-30T09:00:00.000Z');
  });
});

describe('reading the record', () => {
  it('format 2 is read; a newer one is left alone; nothing is upgraded just by reading', () => {
    const w = withCard().w;
    const again = readRecord(JSON.parse(JSON.stringify(w)));
    expect(again.kind).toBe('ok');
    expect(again.kind === 'ok' && again.record.format).toBe(CARDIO_FORMAT);
    expect(readRecord({ ...w, format: MAX_FORMAT + 1 }).kind).toBe('newer');
    const plain = readRecord(JSON.parse(JSON.stringify(start())));
    expect(plain.kind === 'ok' && plain.record.format).toBe(1);
  });
});

describe('a routine with cardio starts a workout with cardio cards', () => {
  const names = new Map([
    ['sq', { id: 'sq', name: 'Pritūpimai', kind: 'strength', loadKind: 'external' }],
    [RUN, { id: RUN, name: 'Bėgimas', kind: 'cardio', loadKind: 'none' }],
  ]);
  const routine = {
    id: 'r', name: 'A', position: 0, archived_at: null, revision: 1, last_change_id: null, updated_at: 'x',
    exercises: [
      { id: 'x1', routine_id: 'r', exercise_id: 'sq', position: 0, sets: 3, superset_group: null, note: null },
      { id: 'x2', routine_id: 'r', exercise_id: RUN, position: 1, sets: null, superset_group: null, note: null },
    ],
  };
  it('the sets stay sets, the cardio becomes a card; no card means format 1', () => {
    const spec = specFromRoutine(routine, names);
    expect(spec.exercises.map((e) => e.exerciseId)).toEqual(['sq']);
    expect(spec.cardio).toEqual([{ exerciseId: RUN, name: 'Bėgimas' }]);
    const w = newWorkout({ userId: 'u', now: T0, exercises: spec.exercises, cardio: spec.cardio });
    expect(w.cardioCards).toHaveLength(1);
    expect(w.cardioCards![0]).toMatchObject({ exerciseId: RUN, done: false, duration: '', values: null });
    expect(w.format).toBe(CARDIO_FORMAT);
    expect(newWorkout({ userId: 'u', now: T0, exercises: spec.exercises, cardio: [] }).format).toBe(1);
  });
});
