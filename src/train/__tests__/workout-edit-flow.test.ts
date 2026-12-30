import fs from 'node:fs';
import path from 'node:path';

import { createMemoryStore } from '@/platform/memory-store';

import { discardEdit, openEdit, saveEdit } from '../data/workout-edit-store';
import { createWorkoutRepo } from '../data/workout-store';
import { sendOne, type SendFn } from '../data/workout-sync';
import type { WorkoutDetail } from '../domain/history';
import { planImport, type CatalogueEntry } from '../domain/hevy-import';
import { findOverlaps, mergeSpans, phoneSpans, withOriginalSpans } from '../domain/hevy-overlap';
import { groupServerRows, lastFromWorkouts, mergeLast } from '../domain/last-times';
import { exerciseFromInfo, patchSet, setWorkoutTimes, swapExerciseInEdit } from '../domain/workout-edit';
import {
  contentSignature, draftFromDetail, draftFromUnsent, finalizeEdit, isUnchanged, localToUtcIso, timesFromText, timesToText, validateEdit,
} from '../domain/workout-edit-flow';
import { newWorkout, toWorkoutPayload } from '../domain/workout-record';

const NOW = new Date('2026-05-01T10:00:00Z');
const meta: Record<string, { name: string; kind: string; loadKind: string }> = {
  bench: { name: 'Spaudimas', kind: 'strength', loadKind: 'external' },
  assist: { name: 'Prisitraukimai su pagalba', kind: 'strength', loadKind: 'assisted' },
  plank: { name: 'Lenta', kind: 'time', loadKind: 'bodyweight' },
  run: { name: 'Bėgimas', kind: 'cardio', loadKind: 'none' },
  machine: { name: 'Treniruoklis', kind: 'strength', loadKind: 'machine' },
};
const detail = (over: Partial<WorkoutDetail> = {}): WorkoutDetail => ({
  kind: 'workout', id: 'w1', revision: 4, name: 'Fiktyvi diena', local_date: '2026-05-01', started_at: '2026-05-01T07:00:00Z', ended_at: '2026-05-01T08:00:00Z',
  session_rpe: null, note: null, source: 'hevy', routine_id: 'r1', external_key: 'hevy:abc', import_id: 'imp1',
  exercises: [
    { id: 'we1', exercise_id: 'bench', position: 0, superset_group: null, note: null, pain: false, sets: [
      { id: 's1', position: 0, set_type: 'normal', weight_kg: 60, reps: 8, duration_s: null, rpe: null, completed_at: '2026-05-01T07:10:00Z' },
      { id: 's2', position: 1, set_type: 'normal', weight_kg: 62.5, reps: 6, duration_s: null, rpe: 8, completed_at: '2026-05-01T07:15:00Z' },
    ] },
    { id: 'we2', exercise_id: 'assist', position: 1, superset_group: null, note: null, pain: false, sets: [
      { id: 's3', position: 0, set_type: 'normal', weight_kg: 20, reps: 5, duration_s: null, rpe: null, completed_at: '2026-05-01T07:30:00Z' },
    ] },
  ],
  cardio: [{ id: 'c1', exercise_id: 'run', type: null, started_at: '2026-05-01T07:40:00Z', duration_s: 600, distance_m: null, avg_hr: null, max_hr: null, rpe: null, source: 'hevy', external_key: 'hevy:abc:c', import_id: 'imp1' }],
  ...over,
} as WorkoutDetail);
const draft = () => {
  const r = draftFromDetail(detail(), 'u1', (id) => meta[id]);
  if (!r.ok) throw new Error('draft');
  return r.draft;
};

describe('a server workout as a draft', () => {
  it('keeps everything the server holds: set times, routine, source ids, cardio; unknown stays null', () => {
    const d = draft();
    expect(d).toMatchObject({ phase: 'editing', id: 'w1', routineId: 'r1', source: 'hevy', externalKey: 'hevy:abc', importId: 'imp1', edit: { mode: 'server', baseRevision: 4 } });
    expect(d.exercises[0].sets[0]).toMatchObject({ weight: 60, completedAt: '2026-05-01T07:10:00Z', rpe: null, durationS: null, done: true });
    expect(d.cardio).toHaveLength(1);
  });
  it('an exercise that cannot be edited here stops the whole thing, nothing half-opened', () => {
    const r = draftFromDetail(detail({ exercises: [{ id: 'we', exercise_id: 'run', position: 0, superset_group: null, note: null, pain: false, sets: [] }] }), 'u1', (id) => meta[id]);
    expect(r.ok).toBe(false);
    expect(draftFromDetail(detail(), 'u1', () => undefined).ok).toBe(false);
  });
  it('the saved payload builds on the server revision and never changes source, external_key, import_id', () => {
    const d = draft();
    const edited = patchSet(d, d.exercises[0].id, 's1', { weight: 65 });
    const fin = finalizeEdit(edited, null, 'change-2');
    const p = toWorkoutPayload(fin);
    expect(p).toMatchObject({ base_revision: 4, change_id: 'change-2' });
    expect(p.workout).toMatchObject({ id: 'w1', source: 'hevy', external_key: 'hevy:abc', import_id: 'imp1', routine_id: 'r1' });
    expect(p.cardio.map((c) => c.id)).toEqual(['c1']);
    expect(p.exercises[0].sets[0]).toMatchObject({ id: 's1', weight_kg: 65, completed_at: '2026-05-01T07:10:00Z' });
  });
  it('nothing changed = nothing to send; a change shows', () => {
    const d = draft();
    expect(isUnchanged(d)).toBe(true);
    expect(isUnchanged(patchSet(d, d.exercises[0].id, 's1', { weight: 65 }))).toBe(false);
    expect(contentSignature(d)).toBe(contentSignature({ ...d, version: 9 }));
  });
});

describe('what must be right before saving', () => {
  it('needs a set, an end that is not before the start, and numbers on every set', () => {
    const d = draft();
    expect(validateEdit(d)).toEqual([]);
    expect(validateEdit({ ...d, exercises: [] }).map((p) => p.code)).toContain('no_sets');
    expect(validateEdit(setWorkoutTimes(d, '2026-05-01T08:00:00Z', '2026-05-01T07:00:00Z')).map((p) => p.code)).toContain('end_before_start');
    // a set that is ticked cannot be emptied by the editor (patchSet keeps it valid); a bad stored one is still caught
    const broken = { ...d, exercises: d.exercises.map((e, i) => (i === 0 ? { ...e, sets: e.sets.map((x) => ({ ...x, reps: null })) } : e)) };
    expect(validateEdit(broken).map((p) => p.code)).toContain('set_needs_number');
  });
});

describe('date and time in Vilnius time', () => {
  it('round trip; a time the owner did not touch keeps its exact instant', () => {
    const t = timesToText('2026-05-01T07:00:30Z', '2026-05-01T08:00:10Z');
    expect(t).toEqual({ date: '2026-05-01', start: '10:00', end: '11:00' });
    expect(timesFromText(t, { startedAt: '2026-05-01T07:00:30Z', endedAt: '2026-05-01T08:00:10Z' })).toEqual({ startedAt: '2026-05-01T07:00:30Z', endedAt: '2026-05-01T08:00:10Z', nextDay: false });
  });
  it('a new date and time, over midnight, and wrong text', () => {
    const cur = { startedAt: '2026-05-01T07:00:00Z', endedAt: '2026-05-01T08:00:00Z' };
    expect(timesFromText({ date: '2026-04-30', start: '23:30', end: '00:20' }, cur)).toEqual({ startedAt: '2026-04-30T20:30:00Z', endedAt: '2026-04-30T21:20:00Z', nextDay: true });
    expect(timesFromText({ date: '2026-02-30', start: '10:00', end: '11:00' }, cur)).toBeNull();
    expect(timesFromText({ date: '2026-05-01', start: '25:00', end: '11:00' }, cur)).toBeNull();
    expect(localToUtcIso('2026-12-22', '18:05')).toBe('2026-12-22T16:05:00Z');
  });
});

describe('changing an exercise after the fact', () => {
  it('same way of loading: weights stay. Another way: weights become unknown, reps stay, never converted', () => {
    const d = draft();
    const same = swapExerciseInEdit(d, d.exercises[0].id, { id: 'machine', ...meta.machine, kind: 'strength' });
    expect(same.ok && same.weightsCleared).toBe(true); // external -> machine reads weight differently
    const keep = swapExerciseInEdit(d, d.exercises[0].id, { id: 'bench2', name: 'Kitas', kind: 'strength', loadKind: 'external' });
    expect(keep.ok && keep.weightsCleared).toBe(false);
    expect(keep.ok && keep.next.exercises[0].sets[0].weight).toBe(60);
    if (same.ok) expect(same.next.exercises[0].sets.map((s) => [s.weight, s.reps, s.id])).toEqual([[null, 8, 's1'], [null, 6, 's2']]);
  });
  it('assisted weight is not turned into a load', () => {
    const d = draft();
    const r = swapExerciseInEdit(d, d.exercises[1].id, { id: 'bench', ...meta.bench, kind: 'strength' });
    if (!r.ok) throw new Error('swap');
    expect(r.weightsCleared).toBe(true);
    expect(r.next.exercises[1].sets[0].weight).toBeNull();
  });
  it('strength and time are not swapped for each other', () => {
    const d = draft();
    expect(swapExerciseInEdit(d, d.exercises[0].id, { id: 'plank', ...meta.plank, kind: 'time' }).ok).toBe(false);
  });
});

describe('the draft is kept apart; saving an unsent workout replaces it', () => {
  const setup = () => {
    const store = createMemoryStore();
    return { workouts: createWorkoutRepo(store, 'u1', () => NOW), drafts: createWorkoutRepo(store, 'u1', () => NOW, undefined, 'e') };
  };
  const load = async () => detail();
  const m = (id: string) => meta[id];

  it('opens from the server (fresh read), stores the draft apart from the workout in progress', async () => {
    const { workouts, drafts } = setup();
    const running = await workouts.create(newWorkout({ userId: 'u1', now: NOW, exercises: [exerciseFromInfo({ id: 'bench', ...meta.bench }, 1)] }));
    if (!running.ok) throw new Error('create');
    const o = await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load, meta: m });
    expect(o.kind).toBe('ok');
    expect((await drafts.get('w1'))?.phase).toBe('editing');
    expect((await workouts.get('w1'))).toBeNull();
    expect((await workouts.getActive())?.id).toBe(running.record.id); // the running workout never sees the draft
    expect((await workouts.unsent())).toHaveLength(0);
  });

  it('the screen asks twice at once: both get the editor, one draft is kept, never "storage did not answer"', async () => {
    const { workouts, drafts } = setup();
    const slow: typeof load = async () => {
      await new Promise((r) => setTimeout(r, 5));
      return load();
    };
    const [a, b] = await Promise.all([
      openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load: slow, meta: m }),
      openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load: slow, meta: m }),
    ]);
    expect(a.kind).toBe('ok');
    expect(b.kind).toBe('ok');
    expect((await drafts.records()).length).toBe(1);
  });

  it('no connection and nothing on the phone: nothing starts', async () => {
    const { workouts, drafts } = setup();
    const o = await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load: async () => { throw new Error('offline'); }, meta: m });
    expect(o.kind).toBe('offline');
    expect(await drafts.get('w1')).toBeNull();
  });

  it('a second open resumes the same draft', async () => {
    const { workouts, drafts } = setup();
    await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load, meta: m });
    const o = await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load: async () => { throw new Error('offline'); }, meta: m });
    expect(o).toMatchObject({ kind: 'ok', resumed: true });
  });

  it('save: one waiting record; edit again before it is sent: the SAME record is replaced, not a second one', async () => {
    const { workouts, drafts } = setup();
    const o1 = await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load, meta: m });
    if (o1.kind !== 'ok') throw new Error('open');
    const d1 = patchSet(o1.draft, o1.draft.exercises[0].id, 's1', { weight: 65 });
    expect(await saveEdit(workouts, drafts, d1)).toEqual({ ok: true, unchanged: false });
    const first = (await workouts.unsent())[0];
    expect(first.send).toMatchObject({ baseRevision: 4, status: 'waiting' });
    expect(await drafts.get('w1')).toBeNull();

    const o2 = await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load: async () => { throw new Error('offline'); }, meta: m });
    if (o2.kind !== 'ok') throw new Error('open2'); // no connection needed: it is on the phone
    expect(o2.draft.edit?.mode).toBe('unsent');
    expect(o2.draft.exercises[0].sets[0].weight).toBe(65);
    const d2 = patchSet(o2.draft, o2.draft.exercises[0].id, 's1', { weight: 70 });
    expect(await saveEdit(workouts, drafts, d2)).toEqual({ ok: true, unchanged: false });
    const all = await workouts.unsent();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe('w1');
    expect(all[0].exercises[0].sets[0].weight).toBe(70);
    expect(all[0].send?.baseRevision).toBe(4);
    expect(all[0].send?.changeId).not.toBe(first.send?.changeId);
  });

  it('invalid draft: nothing is written; unchanged draft: nothing is sent', async () => {
    const { workouts, drafts } = setup();
    const o = await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load, meta: m });
    if (o.kind !== 'ok') throw new Error('open');
    expect(await saveEdit(workouts, drafts, { ...o.draft, exercises: [] })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await saveEdit(workouts, drafts, o.draft)).toEqual({ ok: true, unchanged: true });
    expect(await workouts.unsent()).toHaveLength(0);
    expect(await drafts.get('w1')).toBeNull();
  });

  it('an unsent workout with a conflict opens the conflict first, not an editor', async () => {
    const { workouts, drafts } = setup();
    const o = await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load, meta: m });
    if (o.kind !== 'ok') throw new Error('open');
    await saveEdit(workouts, drafts, patchSet(o.draft, o.draft.exercises[0].id, 's1', { weight: 65 }));
    const rec = (await workouts.unsent())[0];
    await workouts.write({ ...rec, send: { ...rec.send!, status: 'rejected', code: 'conflict', message: null } }, rec.version);
    expect((await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load, meta: m })).kind).toBe('conflict');
  });

  it('discard removes only the draft', async () => {
    const { workouts, drafts } = setup();
    await openEdit({ workouts, drafts, userId: 'u1', workoutId: 'w1', load, meta: m });
    await discardEdit(drafts, 'w1');
    expect(await drafts.get('w1')).toBeNull();
  });

  it('an unsent record became a draft without its unticked sets; its tried change ids are kept', () => {
    const d = draft();
    const fin = finalizeEdit(patchSet(d, d.exercises[0].id, 's1', { weight: 65 }), null, 'c1');
    const again = draftFromUnsent({ ...fin, send: { ...fin.send!, sentIds: ['c0', 'c1'] } });
    const fin2 = finalizeEdit(again, { ...fin, send: { ...fin.send!, sentIds: ['c0', 'c1'] } }, 'c2');
    expect(fin2.send).toMatchObject({ changeId: 'c2', baseRevision: 4, sentIds: ['c0', 'c1'] });
  });
});

describe('sending: the phone recognises its own earlier send', () => {
  const finishedEdit = async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1', () => NOW);
    const d = draft();
    const r = await repo.create(finalizeEdit(patchSet(d, d.exercises[0].id, 's1', { weight: 65 }), null, 'c1'));
    if (!r.ok) throw new Error('create');
    return { repo, rec: r.record };
  };

  it('the answer was lost, the workout was edited and sent again: the server says "conflict" naming OUR earlier change -> sent again on the new revision, silently', async () => {
    const { repo, rec } = await finishedEdit();
    const seen: string[] = [];
    // first try: the server saved it (revision 5) but the answer never came
    await sendOne(repo, rec, async (p) => { seen.push(`${p.change_id}:${p.base_revision}`); throw Object.assign(new Error('x'), { network: true }); });
    // the owner edits again while it is waiting (a new change id, still built on revision 4)
    const waiting = (await repo.unsent())[0];
    expect(waiting.send?.sentIds).toEqual(['c1']);
    const next = finalizeEdit(draftFromUnsent(waiting), waiting, 'c2');
    const w = await repo.write(next, waiting.version);
    if (!w.ok) throw new Error('write');
    const send: SendFn = async (p) => {
      seen.push(`${p.change_id}:${p.base_revision}`);
      return p.base_revision === 4 ? { result: 'conflict', revision: 5, last_change_id: 'c1' } : { result: 'saved', revision: 6, last_change_id: p.change_id };
    };
    const a = await sendOne(repo, w.record, send);
    expect(a.outcome).toBe('sent');
    expect(seen.map((s) => s.split(':')[1])).toEqual(['4', '4', '5']);
    expect(await repo.unsent()).toHaveLength(0);
  });

  it('a conflict with a change this phone never sent is kept for the owner (conflict screen)', async () => {
    const { repo, rec } = await finishedEdit();
    const a = await sendOne(repo, rec, async () => ({ result: 'conflict', revision: 5, last_change_id: 'other-device' }));
    expect(a).toMatchObject({ outcome: 'rejected', code: 'conflict' });
    expect((await repo.unsent())[0].send).toMatchObject({ status: 'rejected', code: 'conflict' });
  });
});

describe('"last time" with an edit waiting', () => {
  const row = (workout: string, ex: string, at: string) => ({ exercise_id: ex, workout_id: workout, started_at: at, local_date: at.slice(0, 10), set_position: 0, set_type: 'normal' as const, weight_kg: 60, reps: 8, duration_s: null, rpe: null });
  it('an edit of an OLD workout never beats a newer workout on the server', () => {
    const server = groupServerRows([row('new', 'bench', '2026-05-10T07:00:00Z')]);
    const d = draft();
    const fin = finalizeEdit(patchSet(d, d.exercises[0].id, 's1', { weight: 99 }), null, 'c1');
    expect(mergeLast(server, lastFromWorkouts([fin]), [fin]).get('bench')?.sets[0].weight).toBe(60);
  });
  it('an edit that took the exercise out hides the server numbers that came from that workout', () => {
    const server = groupServerRows([row('w1', 'assist', '2026-05-01T07:00:00Z')]);
    const d = draft();
    const gone = { ...d, exercises: d.exercises.filter((e) => e.exerciseId !== 'assist') };
    const fin = finalizeEdit(gone, null, 'c1');
    expect(mergeLast(server, lastFromWorkouts([fin]), [fin]).has('assist')).toBe(false);
  });
});

describe('Hevy import after editing (fictional file)', () => {
  const CSV = fs.readFileSync(path.join(__dirname, 'fixtures', 'hevy-pavyzdys.csv'), 'utf8');
  const catalogue: CatalogueEntry[] = [
    ['Chest Press (Machine)', 'strength'], ['Decline Crunch', 'strength'], ['Plank', 'time'], ['Running', 'cardio'], ['Pull Up (Assisted)', 'strength'], ['Lunge (Dumbbell)', 'strength'],
  ].map(([n, k]) => ({ exerciseId: n, kind: k as 'strength', loadKind: 'external', names: [n] }));
  const choices = { 'Išgalvotas pratimas': { type: 'exercise' as const, exerciseId: 'new', kind: 'strength' as const, loadKind: 'external' } };
  const input = { csv: CSV, importId: 'i', catalogue, choices };

  it('an imported (then edited) workout keeps its key, so the same or a newer file adds nothing and undoes nothing', () => {
    const first = planImport(input);
    const keys = first.workouts.filter((w) => w.status === 'ready').map((w) => w.key);
    expect(keys.length).toBeGreaterThan(0);
    const existing = Object.fromEntries(keys.map((k) => [k, 'present' as const]));
    const again = planImport({ ...input, existing });
    expect(again.workouts.filter((w) => w.status === 'ready')).toHaveLength(0); // nothing new to import
    // a newer file = same rows + one more workout: only the new one is ready
    const newer = CSV + '"Naujas","31 Mar 2026, 18:00","31 Mar 2026, 18:30","","Plank",,"",0,"normal",,,,60,\n';
    const plan = planImport({ ...input, csv: newer, existing });
    expect(plan.workouts.filter((w) => w.status === 'ready')).toHaveLength(1);
  });

  it('a TRAIN workout moved to another time is still the same training as the Hevy one: its first time is remembered', () => {
    const plan = planImport(input);
    const w1 = plan.workouts.find((w) => w.status === 'ready')!;
    // the TRAIN workout was recorded at the Hevy time, then the owner moved it two days later
    const rows = [{ id: 't1', name: null, started_at: '2026-06-01T07:00:00Z', ended_at: '2026-06-01T08:00:00Z', original_started_at: w1.startedAt!, original_ended_at: w1.endedAt }];
    expect(findOverlaps(plan.workouts, withOriginalSpans([{ ...rows[0], original_started_at: null, original_ended_at: null }])).map((o) => o.key)).not.toContain(w1.key); // without memory: a duplicate would be offered
    expect(findOverlaps(plan.workouts, withOriginalSpans(rows)).map((o) => o.key)).toContain(w1.key);
  });

  it('an edit waiting on the phone with a new time: both the server span and the phone span count', () => {
    const plan = planImport(input);
    const w1 = plan.workouts.find((w) => w.status === 'ready')!;
    const d = draft();
    const moved = finalizeEdit(setWorkoutTimes(d, w1.startedAt!, w1.endedAt!), null, 'c1');
    const server = withOriginalSpans([{ id: 'w1', name: null, started_at: '2026-05-01T07:00:00Z', ended_at: '2026-05-01T08:00:00Z', original_started_at: null, original_ended_at: null }]);
    const merged = mergeSpans(server, phoneSpans([moved]));
    expect(merged).toHaveLength(2);
    expect(findOverlaps(plan.workouts, merged).map((o) => o.key)).toContain(w1.key);
  });
});
