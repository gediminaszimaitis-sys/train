// TR-1.1 data model tests against LOCAL Supabase (`npx supabase start` first). Fictional users and data only.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { parseCatalogue, uuidV5 } from './make-exercise-seed.mjs';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const url = status.API_URL;
const publishable = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const admin = createClient(url, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const fresh = () => createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const users = [];

function psql(sql) {
  return execFileSync('docker', ['exec', `supabase_db_${status.PROJECT_ID ?? 'train'}`, 'psql', '-U', 'postgres', '-tAc', sql], { encoding: 'utf8' }).trim();
}

async function makeUser(label) {
  const email = `${label}-${uuid().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(error, null);
  const client = fresh();
  assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
  const user = { id: data.user.id, email, client };
  users.push(user);
  return user;
}

const catalogue = parseCatalogue(readFileSync('data/train/pratimai.csv', 'utf8'));
const sharedId = (hevy) => uuidV5('exercise:' + hevy);
const BENCH = sharedId('Bench Press (Barbell)');
const SQUAT = sharedId('Squat (Barbell)');
const RUNNING = sharedId('Running');
const CYCLING = sharedId('Cycling');

/** A save payload in the shape the phone sends. */
function payload({ id = uuid(), change = uuid(), base = null, name = 'Stūmimas', status: st = 'active', started = '2026-12-14T06:40:00Z', ended = null, exercises, cardio = [], workout = {} } = {}) {
  return {
    change_id: change,
    base_revision: base,
    workout: { id, name, status: st, started_at: started, ended_at: ended, ...workout },
    exercises: exercises ?? [{ id: uuid(), exercise_id: BENCH, sets: [{ id: uuid(), weight_kg: 60, reps: 8, rpe: 7.5, completed_at: '2026-12-14T06:50:00Z' }] }],
    cardio,
  };
}
const save = (u, p) => u.client.rpc('train_save_workout', { p });
async function saved(u, p) {
  const { data, error } = await save(u, p);
  assert.equal(error, null, JSON.stringify(error));
  return data;
}
const rows = async (table, filter) => {
  let q = admin.from(table).select('*');
  for (const [k, v] of Object.entries(filter)) q = q.eq(k, v);
  const { data, error } = await q;
  assert.equal(error, null);
  return data;
};
const workoutRow = async (id) => (await rows('train_workouts', { id }))[0];
// Routines and exercise settings are written only by functions (TR-1.3 A); these are the shapes the phone sends.
const routineSave = (u, { id = uuid(), name = 'Rutina', exercises = [], base = null } = {}) =>
  u.client.rpc('train_save_routine', { p: { change_id: uuid(), base_revision: base, routine: { id, name }, exercises } });
const settingsSave = (u, settings, base = null) =>
  u.client.rpc('train_save_exercise_settings', { p: { change_id: uuid(), base_revision: base, settings } });

describe('TRAIN data model (local)', () => {
  let a;
  let b;
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  describe('starting exercises', () => {
    it('62 shared exercises with 62 Hevy names, the same as the CSV', async () => {
      // the owner's 62 (the catalogue of TR-1.7 adds more shared exercises later; test-db-catalogue.mjs counts those)
      const ours = new Set(catalogue.map((r) => sharedId(r.hevy)));
      const ex = (await admin.from('train_exercises').select('*').is('user_id', null).in('id', [...ours])).data;
      const al = (await admin.from('train_exercise_aliases').select('*').is('user_id', null).eq('source', 'hevy')).data;
      assert.equal(ex.length, 62);
      assert.equal(al.length, 62);
      assert.equal(catalogue.length, 62);
      const kinds = Object.fromEntries(['strength', 'time', 'cardio'].map((k) => [k, ex.filter((e) => e.kind === k).length]));
      assert.deepEqual(kinds, { strength: 56, time: 2, cardio: 4 });
      for (const row of catalogue) {
        const hit = al.find((x) => x.external_name === row.hevy);
        assert.ok(hit, `no Hevy name ${row.hevy}`);
        assert.equal(hit.exercise_id, sharedId(row.hevy));
        assert.equal(ex.find((e) => e.id === hit.exercise_id).name_lt, row.nameLt);
      }
    });

    it('a signed-in owner finds every Hevy name through the app, a visitor finds nothing', async () => {
      const { data, error } = await a.client.from('train_exercise_aliases').select('external_name, exercise_id').eq('source', 'hevy').limit(1000);
      assert.equal(error, null);
      assert.equal(data.length, 62);
      const anon = await fresh().from('train_exercises').select('id');
      assert.ok(anon.error || anon.data.length === 0);
      assert.ok((await fresh().rpc('train_save_workout', { p: payload() })).error);
    });

    it('every strength or time exercise has exactly one main muscle, a cardio exercise has none', async () => {
      const page = async (table, columns) => {
        const out = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await admin.from(table).select(columns).is('user_id', null).order('id').range(from, from + 999);
          assert.equal(error, null);
          out.push(...data);
          if (data.length < 1000) return out;
        }
      };
      const ex = await page('train_exercises', 'id, kind');
      const mu = await page('train_exercise_muscles', 'id, exercise_id, muscle, share');
      for (const e of ex) {
        const own = mu.filter((m) => m.exercise_id === e.id);
        if (e.kind === 'cardio') assert.equal(own.length, 0, e.id);
        else {
          assert.equal(own.filter((m) => Number(m.share) === 1).length, 1, e.id);
          assert.ok(own.every((m) => [1, 0.5].includes(Number(m.share))));
        }
      }
      const csv = catalogue.find((r) => r.hevy === 'Bench Press (Barbell)');
      const bench = mu.filter((m) => m.exercise_id === BENCH).map((m) => `${m.muscle}:${Number(m.share)}`).sort();
      assert.deepEqual(bench, [`${csv.primary}:1`, ...csv.secondary.map((m) => `${m}:0.5`)].sort());
    });

    it('the app cannot create, change, archive or delete a shared exercise, muscle or name', async () => {
      const ins = await a.client.from('train_exercises').insert({ user_id: null, name_lt: 'Mano bendras', kind: 'strength', load_kind: 'external' });
      assert.ok(ins.error, 'a user must not create a shared exercise');
      const upd = await a.client.from('train_exercises').update({ name_lt: 'Pakeista', archived_at: new Date().toISOString() }).eq('id', BENCH).select();
      assert.deepEqual(upd.data, []);
      const mu = await a.client.from('train_exercise_muscles').insert({ user_id: a.id, exercise_id: BENCH, muscle: 'calves', share: 0.5 });
      assert.ok(mu.error, 'muscles of a shared exercise cannot be added');
      const muUpd = await a.client.from('train_exercise_muscles').update({ share: 0.5 }).eq('exercise_id', BENCH).select();
      assert.deepEqual(muUpd.data, []);
      const alUpd = await a.client.from('train_exercise_aliases').update({ exercise_id: SQUAT }).eq('exercise_id', BENCH).is('user_id', null).select();
      assert.deepEqual(alUpd.data, []);
      const del = await a.client.from('train_exercises').delete().eq('id', BENCH).select();
      assert.ok(del.error || del.data.length === 0);
      assert.equal((await rows('train_exercises', { id: BENCH }))[0].name_lt, catalogue.find((r) => r.hevy === 'Bench Press (Barbell)').nameLt);
    });
  });

  describe('own exercises, names, muscles', () => {
    let mine;
    it('the owner makes an exercise, gives it muscles and a name; another user sees none of it', async () => {
      mine = uuid();
      const ex = await a.client.from('train_exercises').insert({ id: mine, user_id: a.id, name_lt: 'Mano pratimas', kind: 'strength', load_kind: 'external' });
      assert.equal(ex.error, null);
      const m1 = await a.client.from('train_exercise_muscles').insert({ user_id: a.id, exercise_id: mine, muscle: 'chest', share: 1 });
      assert.equal(m1.error, null);
      const m2 = await a.client.from('train_exercise_muscles').insert({ user_id: a.id, exercise_id: mine, muscle: 'triceps', share: 0.5 });
      assert.equal(m2.error, null);
      const two = await a.client.from('train_exercise_muscles').insert({ user_id: a.id, exercise_id: mine, muscle: 'back', share: 1 });
      assert.ok(two.error, 'only one main muscle');
      const al = await a.client.from('train_exercise_aliases').insert({ user_id: a.id, source: 'manual', external_name: 'Mano pavadinimas', exercise_id: BENCH });
      assert.equal(al.error, null);
      assert.deepEqual((await b.client.from('train_exercises').select('id').eq('id', mine)).data, []);
      assert.deepEqual((await b.client.from('train_exercise_muscles').select('id').eq('exercise_id', mine)).data, []);
      assert.deepEqual((await b.client.from('train_exercise_aliases').select('id').eq('external_name', 'Mano pavadinimas')).data, []);
    });

    it('a cardio exercise has no muscles, and muscles stay with the owner of the exercise', async () => {
      const cardio = uuid();
      await a.client.from('train_exercises').insert({ id: cardio, user_id: a.id, name_lt: 'Mano kardio', kind: 'cardio', load_kind: 'none' });
      assert.ok((await a.client.from('train_exercise_muscles').insert({ user_id: a.id, exercise_id: cardio, muscle: 'quads', share: 1 })).error);
      assert.ok((await b.client.from('train_exercise_muscles').insert({ user_id: b.id, exercise_id: mine, muscle: 'abs', share: 0.5 })).error, 'muscles of another owner exercise');
      assert.ok((await b.client.from('train_exercise_aliases').insert({ user_id: b.id, source: 'manual', external_name: 'x', exercise_id: mine })).error);
    });

    it('a removed muscle or name can be added again, and an exercise that does not fit is refused', async () => {
      const del = await a.client.from('train_exercise_muscles').update({ deleted_at: new Date().toISOString() }).eq('exercise_id', mine).eq('muscle', 'triceps').select();
      assert.equal(del.data.length, 1);
      assert.equal((await a.client.from('train_exercise_muscles').insert({ user_id: a.id, exercise_id: mine, muscle: 'triceps', share: 0.5 })).error, null);
      const gone = await a.client.from('train_exercise_aliases').update({ deleted_at: new Date().toISOString() }).eq('external_name', 'Mano pavadinimas').select();
      assert.equal(gone.data.length, 1);
      assert.equal((await a.client.from('train_exercise_aliases').insert({ user_id: a.id, source: 'manual', external_name: 'mano pavadinimas', exercise_id: SQUAT })).error, null);
      assert.ok((await a.client.from('train_exercise_aliases').insert({ user_id: a.id, source: 'manual', external_name: 'MANO PAVADINIMAS', exercise_id: BENCH })).error, 'one live name only');
    });

    it('a user alias may repeat a shared Hevy name; settings are the owner only and keep unknown as null', async () => {
      assert.equal((await a.client.from('train_exercise_aliases').insert({ user_id: a.id, source: 'hevy', external_name: 'Bench Press (Barbell)', exercise_id: mine })).error, null);
      const saved = await settingsSave(a, { exercise_id: BENCH });
      assert.equal(saved.error, null);
      assert.equal(saved.data.result, 'saved');
      const set = await a.client.from('train_exercise_settings').select('*').eq('exercise_id', BENCH).single();
      assert.equal(set.error, null);
      assert.equal(set.data.rest_s, null);
      assert.equal(set.data.rep_min, null);
      assert.equal(Number(set.data.button_step_kg), 1.25);
      assert.ok((await settingsSave(a, { exercise_id: BENCH, button_step_kg: 0.1 }, 1)).error);
      assert.ok((await settingsSave(a, { exercise_id: BENCH, rep_min: 12, rep_max: 8 }, 1)).error);
      assert.deepEqual((await b.client.from('train_exercise_settings').select('id')).data, []);
    });
  });

  describe('using an exercise that is not yours', () => {
    let theirs;
    before(async () => {
      theirs = uuid();
      const r = await b.client.from('train_exercises').insert({ id: theirs, user_id: b.id, name_lt: 'B pratimas', kind: 'strength', load_kind: 'external' });
      assert.equal(r.error, null);
      assert.equal((await b.client.from('train_exercises').insert({ id: uuid(), user_id: b.id, name_lt: 'B kardio', kind: 'cardio', load_kind: 'none' })).error, null);
    });

    it('workout, routine, settings, cardio and names refuse it; shared and own work', async () => {
      const id = uuid();
      const before = await saved(a, payload({ id }));
      assert.equal(before.result, 'saved');
      const bad = await save(a, payload({ id, base: 1, exercises: [{ id: uuid(), exercise_id: theirs, sets: [] }] }));
      assert.ok(bad.error, 'a workout with another user exercise');
      assert.equal((await workoutRow(id)).revision, 1, 'nothing changed');
      const routine = uuid();
      assert.equal((await routineSave(a, { id: routine })).error, null);
      assert.ok((await routineSave(a, { id: routine, base: 1, exercises: [{ id: uuid(), exercise_id: theirs }] })).error);
      assert.ok((await settingsSave(a, { exercise_id: theirs })).error);
      assert.ok((await a.client.from('train_exercise_aliases').insert({ user_id: a.id, source: 'manual', external_name: 'svetimas', exercise_id: theirs })).error);
      const cardio = (await admin.from('train_exercises').select('id').eq('user_id', b.id).eq('kind', 'cardio')).data[0].id;
      const c = await save(a, payload({ cardio: [{ id: uuid(), exercise_id: cardio, started_at: '2026-12-14T07:00:00Z' }] }));
      assert.ok(c.error, 'cardio with another user exercise');
      const own = uuid();
      await a.client.from('train_exercises').insert({ id: own, user_id: a.id, name_lt: 'A pratimas', kind: 'strength', load_kind: 'per_hand' });
      assert.equal((await routineSave(a, { id: routine, base: 1, exercises: [{ id: uuid(), exercise_id: own }, { id: uuid(), exercise_id: BENCH }] })).error, null);
      assert.equal((await saved(a, payload({ exercises: [{ id: uuid(), exercise_id: own, sets: [] }, { id: uuid(), exercise_id: SQUAT, sets: [] }] }))).result, 'saved');
    });

    it('a cardio exercise is not a workout lifting exercise, and a strength exercise is not cardio (a routine may hold cardio since 20261229160000: see test-db-history)', async () => {
      assert.ok((await save(a, payload({ exercises: [{ id: uuid(), exercise_id: RUNNING, sets: [] }] }))).error);
      assert.ok((await save(a, payload({ cardio: [{ id: uuid(), exercise_id: BENCH, started_at: '2026-12-14T07:00:00Z' }] }))).error);
      const routine = uuid();
      assert.equal((await routineSave(a, { id: routine, name: 'Kita' })).error, null);
      // a routine takes cardio only without a set count (20261229160000)
      assert.ok((await routineSave(a, { id: routine, name: 'Kita', base: 1, exercises: [{ id: uuid(), exercise_id: RUNNING, sets: 3 }] })).error);
    });
  });

  describe("another user's records", () => {
    let wid;
    let exerciseRecord;
    let setRecord;
    before(async () => {
      wid = uuid();
      exerciseRecord = uuid();
      setRecord = uuid();
      await saved(a, payload({ id: wid, name: 'A treniruotė', exercises: [{ id: exerciseRecord, exercise_id: BENCH, sets: [{ id: setRecord, weight_kg: 50, reps: 5 }] }] }));
    });

    it('cannot be saved over, deleted, joined or read', async () => {
      const over = await save(b, payload({ id: wid, name: 'Užgrobta', base: 1 }));
      assert.ok(over.error || over.data.result !== 'saved');
      const del = await b.client.rpc('train_set_workout_deleted', { p_id: wid, p_base_revision: 1, p_change_id: uuid(), p_deleted: true });
      assert.equal(del.data.result, 'not_found');
      const w = await workoutRow(wid);
      assert.equal(w.name, 'A treniruotė');
      assert.equal(w.revision, 1);
      assert.equal(w.deleted_at, null);
      for (const t of ['train_workouts', 'train_workout_exercises', 'train_sets']) {
        const r = await b.client.from(t).select('id');
        assert.deepEqual(r.data, [], t);
      }
    });

    it('cannot be joined by a record id from a workout of another user, or from the same user', async () => {
      const exFromA = await save(b, payload({ exercises: [{ id: exerciseRecord, exercise_id: BENCH, sets: [] }] }));
      assert.ok(exFromA.error, 'exercise record of another user');
      const setFromA = await save(b, payload({ exercises: [{ id: uuid(), exercise_id: BENCH, sets: [{ id: setRecord, reps: 1 }] }] }));
      assert.ok(setFromA.error, 'set record of another user');
      // Own records of another workout cannot be pulled into this one either.
      const other = uuid();
      const otherEx = uuid();
      await saved(a, payload({ id: other, exercises: [{ id: otherEx, exercise_id: BENCH, sets: [] }] }));
      assert.ok((await save(a, payload({ id: wid, base: 1, exercises: [{ id: otherEx, exercise_id: BENCH, sets: [] }] }))).error);
      assert.equal((await workoutRow(wid)).revision, 1);
      assert.equal((await rows('train_workout_exercises', { id: otherEx }))[0].workout_id, other);
    });

    it('cannot get a row by writing to the tables directly', async () => {
      const w = await b.client.from('train_workouts').insert({ id: uuid(), user_id: b.id, status: 'active', started_at: new Date().toISOString(), local_date: '2026-12-14' });
      assert.ok(w.error, 'direct write must be refused even for the owner');
      const s = await a.client.from('train_sets').update({ reps: 99 }).eq('id', setRecord).select();
      assert.ok(s.error, 'owner too must use the save function');
      assert.equal((await rows('train_sets', { id: setRecord }))[0].reps, 5);
      const routineA = uuid();
      assert.equal((await routineSave(a, { id: routineA, name: 'A rutina' })).error, null);
      const re = await b.client.from('train_routine_exercises').insert({ user_id: b.id, routine_id: routineA, exercise_id: BENCH });
      assert.ok(re.error, 'routine of another user');
      const wr = await b.client.from('train_routines').insert({ user_id: a.id, name: 'Užgrobta' });
      assert.ok(wr.error);
    });

    it('a user_id inside the data is ignored: the rows belong to the signed-in user', async () => {
      const id = uuid();
      const p = payload({ id, workout: { user_id: b.id } });
      p.user_id = b.id;
      p.exercises[0].user_id = b.id;
      p.exercises[0].sets[0].user_id = b.id;
      await saved(a, p);
      const w = await workoutRow(id);
      assert.equal(w.user_id, a.id);
      const e = await rows('train_workout_exercises', { workout_id: id });
      assert.equal(e[0].user_id, a.id);
      assert.equal((await rows('train_sets', { workout_exercise_id: e[0].id }))[0].user_id, a.id);
    });

    it('anything wrong stops the whole save: no half a workout', async () => {
      const id = uuid();
      const p = payload({ id, exercises: [
        { id: uuid(), exercise_id: BENCH, sets: [{ id: uuid(), weight_kg: 60, reps: 8 }] },
        { id: uuid(), exercise_id: SQUAT, sets: [{ id: uuid(), weight_kg: 60, reps: 8, rpe: 11 }] },
      ] });
      assert.ok((await save(a, p)).error);
      assert.deepEqual(await rows('train_workouts', { id }), []);
    });
  });

  describe('unknown is null, never 0', () => {
    it('empty RPE, weight and reps stay null; 0 stays 0; a comma is a decimal point', async () => {
      const id = uuid();
      const [s1, s2, s3, s4] = [uuid(), uuid(), uuid(), uuid()];
      const ex = uuid();
      await saved(a, payload({ id, exercises: [{ id: ex, exercise_id: BENCH, sets: [
        { id: s1, weight_kg: 60, reps: 8, rpe: '' },
        { id: s2, weight_kg: null, reps: null },
        { id: s3, weight_kg: 0, reps: 0, rpe: null },
        { id: s4, weight_kg: '62,5', reps: '10', rpe: '7,5' },
      ] }], workout: { session_rpe: '', note: '   ' } }));
      const by = Object.fromEntries((await rows('train_sets', { workout_exercise_id: ex })).map((r) => [r.id, r]));
      assert.equal(by[s1].rpe, null);
      assert.equal(Number(by[s1].weight_kg), 60);
      assert.equal(by[s2].weight_kg, null);
      assert.equal(by[s2].reps, null);
      assert.equal(by[s2].rpe, null);
      assert.equal(by[s2].completed_at, null);
      assert.equal(Number(by[s3].weight_kg), 0);
      assert.equal(by[s3].reps, 0);
      assert.equal(Number(by[s4].weight_kg), 62.5);
      assert.equal(by[s4].reps, 10);
      assert.equal(Number(by[s4].rpe), 7.5);
      const w = await workoutRow(id);
      assert.equal(w.session_rpe, null);
      assert.equal(w.note, null);
    });

    it('values outside the limits are refused and nothing is saved', async () => {
      for (const set of [{ rpe: 0 }, { rpe: 11 }, { rpe: 7.3 }, { weight_kg: 1001 }, { weight_kg: -1 }, { reps: -1 }, { reps: 1001 }, { set_type: 'kitas' }]) {
        const id = uuid();
        const r = await save(a, payload({ id, exercises: [{ id: uuid(), exercise_id: BENCH, sets: [{ id: uuid(), ...set }] }] }));
        assert.ok(r.error, JSON.stringify(set));
        assert.deepEqual(await rows('train_workouts', { id }), [], JSON.stringify(set));
      }
      assert.ok((await save(a, payload({ workout: { session_rpe: 0 } }))).error);
    });

    it('a workout that is not finished is saved too, and finished later; "done" needs an end', async () => {
      const id = uuid();
      assert.equal((await saved(a, payload({ id, status: 'active' }))).result, 'saved');
      let w = await workoutRow(id);
      assert.equal(w.status, 'active');
      assert.equal(w.ended_at, null);
      assert.ok((await save(a, payload({ id, base: 1, status: 'done' }))).error, 'done without an end');
      assert.ok((await save(a, payload({ id, base: 1, status: 'done', ended: '2026-12-14T05:00:00Z' }))).error, 'end before start');
      assert.equal((await workoutRow(id)).revision, 1);
      assert.equal((await saved(a, payload({ id, base: 1, status: 'done', ended: '2026-12-14T07:40:00Z' }))).result, 'saved');
      w = await workoutRow(id);
      assert.equal(w.status, 'done');
      assert.equal(w.revision, 2);
    });

    it('the local day is counted in Europe/Vilnius, summer and winter', async () => {
      const cases = [['2026-12-14T21:59:00Z', '2026-12-14'], ['2026-12-14T22:30:00Z', '2026-12-15'], ['2026-06-30T20:59:00Z', '2026-06-30'], ['2026-06-30T21:30:00Z', '2026-07-01']];
      for (const [started, day] of cases) {
        const id = uuid();
        await saved(a, payload({ id, started, exercises: [], workout: { local_date: '1999-01-01' } }));
        assert.equal((await workoutRow(id)).local_date, day, started);
      }
    });
  });

  describe('sending again and two phones', () => {
    it('the same change twice, even at the same moment, makes one workout and one revision', async () => {
      const p = payload();
      const [r1, r2] = await Promise.all([save(a, p), save(a, p)]);
      assert.equal(r1.error, null);
      assert.equal(r2.error, null);
      assert.deepEqual([r1.data.result, r2.data.result].sort(), ['duplicate', 'saved']);
      const again = await saved(a, p);
      assert.equal(again.result, 'duplicate');
      assert.equal(again.revision, 1);
      assert.equal((await rows('train_workouts', { id: p.workout.id })).length, 1);
      assert.equal((await rows('train_workout_exercises', { workout_id: p.workout.id })).length, 1);
      assert.equal((await rows('train_sets', { workout_exercise_id: p.exercises[0].id })).length, 1);
    });

    it('a later change bumps the revision; an older base is a conflict that changes nothing and says what is on the server', async () => {
      const id = uuid();
      const ex = uuid();
      const first = payload({ id, name: 'v1', exercises: [{ id: ex, exercise_id: BENCH, sets: [{ id: uuid(), reps: 5 }] }] });
      await saved(a, first);
      const phone1 = payload({ id, base: 1, name: 'telefonas 1', exercises: first.exercises });
      assert.deepEqual(await saved(a, phone1), { result: 'saved', revision: 2, last_change_id: phone1.change_id });
      const phone2 = payload({ id, base: 1, name: 'telefonas 2', exercises: [] });
      const conflict = await saved(a, phone2);
      assert.equal(conflict.result, 'conflict');
      assert.equal(conflict.revision, 2);
      assert.equal(conflict.last_change_id, phone1.change_id);
      const w = await workoutRow(id);
      assert.equal(w.name, 'telefonas 1');
      assert.equal(w.revision, 2);
      assert.equal((await rows('train_workout_exercises', { workout_id: id }))[0].deleted_at, null, 'the other phone removed nothing');
    });

    it('a lost answer is not a conflict with yourself: the phone recognises its own change and goes on', async () => {
      const id = uuid();
      const ex = uuid();
      const set = uuid();
      await saved(a, payload({ id, exercises: [{ id: ex, exercise_id: BENCH, sets: [{ id: set, reps: 5 }] }] }));
      // A goes out, the server writes it, the answer is lost.
      const A = payload({ id, base: 1, name: 'A', exercises: [{ id: ex, exercise_id: BENCH, sets: [{ id: set, reps: 6 }] }] });
      await saved(a, A);
      // The owner changes the set; B is sent with the revision the phone still believes in.
      const B = payload({ id, base: 1, name: 'B', exercises: [{ id: ex, exercise_id: BENCH, sets: [{ id: set, reps: 7 }] }] });
      const c = await saved(a, B);
      assert.equal(c.result, 'conflict');
      assert.equal(c.revision, 2);
      assert.equal(c.last_change_id, A.change_id, 'the phone sent A itself and has not seen it confirmed');
      assert.equal((await rows('train_sets', { id: set }))[0].reps, 6, 'nothing was changed by the conflict');
      // The phone sends B again on top of what the server has.
      const B2 = { ...B, base_revision: c.revision };
      assert.deepEqual(await saved(a, B2), { result: 'saved', revision: 3, last_change_id: B.change_id });
      assert.equal((await rows('train_sets', { id: set }))[0].reps, 7);
      assert.equal((await rows('train_workouts', { id })).length, 1);
      assert.equal((await rows('train_sets', { workout_exercise_id: ex })).length, 1);
    });

    it('a change from another phone is told apart from your own by last_change_id', async () => {
      const id = uuid();
      await saved(a, payload({ id }));
      const otherPhone = payload({ id, base: 1, name: 'kitas telefonas' });
      await saved(a, otherPhone);
      const mine = payload({ id, base: 1, name: 'mano' });
      const c = await saved(a, mine);
      assert.equal(c.result, 'conflict');
      assert.equal(c.last_change_id, otherPhone.change_id);
      assert.notEqual(c.last_change_id, mine.change_id);
      assert.equal((await workoutRow(id)).name, 'kitas telefonas');
    });

    it('a base revision for a workout the server does not have is a conflict, not a new workout', async () => {
      const id = uuid();
      const r = await saved(a, payload({ id, base: 3 }));
      assert.equal(r.result, 'conflict');
      assert.deepEqual(await rows('train_workouts', { id }), []);
    });

    it('the same external key cannot make two workouts', async () => {
      const key = 'hevy:' + uuid();
      await saved(a, payload({ workout: { source: 'hevy', external_key: key } }));
      assert.ok((await save(a, payload({ workout: { source: 'hevy', external_key: key } }))).error);
      assert.equal((await rows('train_workouts', { external_key: key })).length, 1);
      // Another user may have the same key: it is theirs.
      assert.equal((await save(b, payload({ workout: { source: 'hevy', external_key: key } }))).error, null);
    });
  });

  describe('removing and bringing back', () => {
    it('a removed set or exercise stays as a marked row, comes back when sent again, and nothing can be deleted', async () => {
      const id = uuid();
      const [e1, e2, s1, s2, s3] = [uuid(), uuid(), uuid(), uuid(), uuid()];
      const full = (extra = {}) => [
        { id: e1, exercise_id: BENCH, sets: [{ id: s1, reps: 5 }, { id: s2, reps: 6 }] },
        { id: e2, exercise_id: SQUAT, sets: [{ id: s3, reps: 7 }] },
      ].filter((e) => !extra.without?.includes(e.id)).map((e) => ({ ...e, sets: e.sets.filter((s) => !extra.without?.includes(s.id)) }));
      await saved(a, payload({ id, exercises: full() }));
      assert.equal((await saved(a, payload({ id, base: 1, exercises: full({ without: [s2] }) }))).revision, 2);
      let set2 = (await rows('train_sets', { id: s2 }))[0];
      assert.ok(set2.deleted_at, 'the set is only marked');
      assert.equal(set2.reps, 6);
      assert.equal((await saved(a, payload({ id, base: 2, exercises: full({ without: [e2] }) }))).revision, 3);
      assert.ok((await rows('train_workout_exercises', { id: e2 }))[0].deleted_at);
      assert.ok((await rows('train_sets', { id: s3 }))[0].deleted_at, 'the sets of a removed exercise are marked too');
      assert.equal((await rows('train_sets', { id: s1 }))[0].deleted_at, null);
      for (const t of ['train_sets', 'train_workout_exercises', 'train_workouts', 'train_cardio']) {
        const del = await a.client.from(t).delete().neq('id', uuid()).select();
        assert.ok(del.error, `${t}: delete must be refused`);
      }
      assert.equal((await saved(a, payload({ id, base: 3, exercises: full() }))).revision, 4);
      set2 = (await rows('train_sets', { id: s2 }))[0];
      assert.equal(set2.deleted_at, null);
      assert.equal((await rows('train_workout_exercises', { id: e2 }))[0].deleted_at, null);
      assert.equal((await rows('train_sets', { id: s3 }))[0].deleted_at, null);
      assert.equal((await rows('train_sets', { workout_exercise_id: e1 })).length, 2, 'no duplicate rows');
    });

    it('a whole workout is deleted and restored with everything inside as it was; a stale revision is a conflict', async () => {
      const id = uuid();
      const p = payload({ id, cardio: [{ id: uuid(), exercise_id: RUNNING, started_at: '2026-12-14T07:20:00Z', duration_s: 600 }] });
      await saved(a, p);
      const snapshot = async () => JSON.stringify([
        await rows('train_workout_exercises', { workout_id: id }),
        await rows('train_sets', { workout_exercise_id: p.exercises[0].id }),
        (await rows('train_cardio', { workout_id: id })).map(({ updated_at, ...rest }) => rest),
      ].map((x) => (Array.isArray(x) ? x.map(({ updated_at, ...rest }) => rest) : x)));
      const before = await snapshot();
      const rpc = (base, deleted, change = uuid()) => a.client.rpc('train_set_workout_deleted', { p_id: id, p_base_revision: base, p_change_id: change, p_deleted: deleted });
      const stale = await rpc(5, true);
      assert.equal(stale.data.result, 'conflict');
      assert.equal((await workoutRow(id)).deleted_at, null);
      const change = uuid();
      assert.equal((await rpc(1, true, change)).data.result, 'saved');
      assert.equal((await rpc(1, true, change)).data.result, 'duplicate');
      let w = await workoutRow(id);
      assert.ok(w.deleted_at);
      assert.equal(w.deleted_by, 'owner');
      assert.equal(w.revision, 2);
      assert.equal((await saved(a, { ...p, change_id: uuid(), base_revision: 2 })).result, 'deleted');
      assert.equal((await rpc(1, false)).data.result, 'conflict', 'restoring needs the current revision');
      assert.equal((await rpc(2, false)).data.result, 'saved');
      w = await workoutRow(id);
      assert.equal(w.deleted_at, null);
      assert.equal(w.deleted_by, null);
      assert.equal(w.revision, 3);
      assert.equal(await snapshot(), before, 'everything inside is as it was');
      assert.equal((await b.client.rpc('train_set_workout_deleted', { p_id: id, p_base_revision: 3, p_change_id: uuid(), p_deleted: true })).data.result, 'not_found');
      assert.equal((await a.client.rpc('train_set_workout_deleted', { p_id: uuid(), p_base_revision: 1, p_change_id: uuid(), p_deleted: true })).data.result, 'not_found');
    });
  });

  describe('cardio', () => {
    it('is saved inside a workout and removed with it when the workout no longer has it', async () => {
      const id = uuid();
      const run = uuid();
      const p = payload({ id, cardio: [{ id: run, exercise_id: RUNNING, type: 'easy', started_at: '2026-12-14T07:20:00Z', duration_s: 1200, distance_m: 3500, avg_hr: null, rpe: '' }] });
      await saved(a, p);
      let c = (await rows('train_cardio', { id: run }))[0];
      assert.equal(c.workout_id, id);
      assert.equal(c.local_date, '2026-12-14');
      assert.equal(c.avg_hr, null);
      assert.equal(c.rpe, null);
      assert.equal(Number(c.distance_m), 3500);
      await saved(a, payload({ id, base: 1, exercises: p.exercises, cardio: [] }));
      c = (await rows('train_cardio', { id: run }))[0];
      assert.ok(c.deleted_at);
      assert.equal(c.deleted_by, 'owner');
      await saved(a, payload({ id, base: 2, exercises: p.exercises, cardio: p.cardio }));
      c = (await rows('train_cardio', { id: run }))[0];
      assert.equal(c.deleted_at, null);
      assert.equal(c.deleted_by, null);
    });

    it('is saved on its own with a revision, and a heart rate that does not fit is refused', async () => {
      const id = uuid();
      const body = (extra = {}) => ({ id, exercise_id: CYCLING, type: 'tempo', started_at: '2026-12-14T16:00:00Z', duration_s: 3000, distance_m: 20000, avg_hr: 140, max_hr: 170, ...extra });
      const send = (cardio, base = null, change = uuid()) => a.client.rpc('train_save_cardio', { p: { change_id: change, base_revision: base, cardio } });
      const first = await send(body());
      assert.equal(first.data.result, 'saved');
      assert.equal(first.data.revision, 1);
      assert.equal((await rows('train_cardio', { id }))[0].workout_id, null);
      const change = uuid();
      assert.equal((await send(body({ duration_s: 3100 }), 1, change)).data.revision, 2);
      assert.equal((await send(body({ duration_s: 3100 }), 1, change)).data.result, 'duplicate');
      const stale = await send(body({ duration_s: 1 }), 1);
      assert.equal(stale.data.result, 'conflict');
      assert.equal(stale.data.last_change_id, change);
      assert.equal((await rows('train_cardio', { id }))[0].duration_s, 3100);
      assert.ok((await send(body({ id: uuid(), avg_hr: 180, max_hr: 150 }))).error);
      assert.ok((await send(body({ id: uuid(), workout_id: uuid() }))).error, 'inside a workout means the workout save');
      assert.deepEqual((await b.client.from('train_cardio').select('id')).data, []);
      assert.equal((await b.client.rpc('train_set_cardio_deleted', { p_id: id, p_base_revision: 2, p_change_id: uuid(), p_deleted: true })).data.result, 'not_found');
      const del = await a.client.rpc('train_set_cardio_deleted', { p_id: id, p_base_revision: 2, p_change_id: uuid(), p_deleted: true });
      assert.equal(del.data.result, 'saved');
      assert.ok((await rows('train_cardio', { id }))[0].deleted_at);
      const back = await a.client.rpc('train_set_cardio_deleted', { p_id: id, p_base_revision: 3, p_change_id: uuid(), p_deleted: false });
      assert.equal(back.data.revision, 4);
      assert.equal((await rows('train_cardio', { id }))[0].deleted_at, null);
    });
  });

  describe('routines', () => {
    it('places may repeat, an exercise is taken out and brought back, all through train_save_routine', async () => {
      const routine = uuid();
      const ids = [uuid(), uuid(), uuid()];
      const list = (positions, which = [0, 1, 2]) => which.map((i) => ({ id: ids[i], exercise_id: [BENCH, SQUAT, sharedId('Dumbbell Row')][i], position: positions[i], sets: 3 }));
      const live = async () => (await a.client.from('train_routine_exercises').select('id, position, deleted_at').eq('routine_id', routine).is('deleted_at', null)).data;
      assert.equal((await routineSave(a, { id: routine, name: 'Stūmimas', exercises: list([0, 1, 2]) })).data.result, 'saved');
      assert.equal((await live()).length, 3);
      // two exercises on the same place, the third one taken out
      assert.equal((await routineSave(a, { id: routine, base: 1, exercises: list([1, 1], [0, 1]) })).data.revision, 2);
      assert.deepEqual((await live()).map((x) => x.position), [1, 1]);
      // all three on one place, the removed one is back
      assert.equal((await routineSave(a, { id: routine, base: 2, exercises: list([0, 0, 0]) })).data.revision, 3);
      assert.equal((await live()).length, 3);
      assert.deepEqual((await b.client.from('train_routine_exercises').select('id')).data, []);
      assert.ok((await a.client.from('train_routine_exercises').update({ routine_id: uuid() }).eq('id', ids[0])).error, 'a direct change is refused');
    });
  });

  describe('importing again', () => {
    const hevy = (key, id = uuid()) => payload({ id, workout: { source: 'hevy', external_key: key, import_id: undefined } });
    const withImport = (p, importId) => ({ ...p, workout: { ...p.workout, import_id: importId } });
    const undoImport = (importId) =>
      psql(`begin; select set_config('train.save','on',true); update public.train_workouts set deleted_at = now(), deleted_by = 'import' where import_id = '${importId}' and deleted_at is null; update public.train_imports set undone_at = now() where id = '${importId}'; commit;`);

    it('the same file again is refused while it stands, and allowed after the import is undone', async () => {
      const imp = uuid();
      assert.equal((await a.client.from('train_imports').insert({ id: imp, user_id: a.id, source: 'hevy', file_hash: 'abc123', counts: { workouts: 2 } })).error, null);
      assert.ok((await a.client.from('train_imports').insert({ user_id: a.id, source: 'hevy', file_hash: 'abc123' })).error);
      assert.equal((await b.client.from('train_imports').insert({ user_id: b.id, source: 'hevy', file_hash: 'abc123' })).error, null, 'another user may import the same file');
      undoImport(imp);
      assert.equal((await a.client.from('train_imports').insert({ user_id: a.id, source: 'hevy', file_hash: 'abc123' })).error, null);
    });

    it('after an undo the same workouts import again; one deleted by hand is not brought back', async () => {
      const imp = uuid();
      await a.client.from('train_imports').insert({ id: imp, user_id: a.id, source: 'hevy', file_hash: 'def456' });
      const keyA = 'hevy:' + uuid();
      const keyB = 'hevy:' + uuid();
      const first = uuid();
      const second = uuid();
      await saved(a, withImport(hevy(keyA, first), imp));
      await saved(a, withImport(hevy(keyB, second), imp));
      // The owner deletes the second one by hand; later the whole import is undone.
      const hand = await a.client.rpc('train_set_workout_deleted', { p_id: second, p_base_revision: 1, p_change_id: uuid(), p_deleted: true });
      assert.equal(hand.data.result, 'saved');
      undoImport(imp);
      assert.equal((await workoutRow(first)).deleted_by, 'import');
      assert.equal((await workoutRow(second)).deleted_by, 'owner', 'a deletion by hand stays a deletion by hand');

      // The same file again: the first workout can be imported again, the second keeps its key and is refused.
      const imp2 = uuid();
      assert.equal((await a.client.from('train_imports').insert({ id: imp2, user_id: a.id, source: 'hevy', file_hash: 'def456' })).error, null);
      const again = uuid();
      assert.equal((await saved(a, withImport(hevy(keyA, again), imp2))).result, 'saved');
      assert.ok((await save(a, withImport(hevy(keyB, uuid()), imp2))).error, 'the import must skip it');
      assert.equal((await rows('train_workouts', { external_key: keyB })).length, 1);
      assert.equal((await rows('train_workouts', { external_key: keyA, user_id: a.id })).length, 2, 'the undone row stays as history');
      // Telling the two apart: the import asks for rows with the key whose deleted_by is "owner".
      const kept = (await rows('train_workouts', { external_key: keyB, deleted_by: 'owner' }));
      assert.equal(kept.length, 1);

      const restoreUndone = await a.client.rpc('train_set_workout_deleted', { p_id: first, p_base_revision: (await workoutRow(first)).revision, p_change_id: uuid(), p_deleted: false });
      assert.equal(restoreUndone.data.result, 'not_restorable');
      const restoreHand = await a.client.rpc('train_set_workout_deleted', { p_id: second, p_base_revision: 2, p_change_id: uuid(), p_deleted: false });
      assert.equal(restoreHand.data.result, 'saved');
    });
  });

  describe('changing an exercise during a workout', () => {
    const liveSets = async (exerciseRecord) => (await rows('train_sets', { workout_exercise_id: exerciseRecord })).filter((x) => !x.deleted_at);

    it('sets that move to a later exercise and to an earlier one stay one row each and are not deleted', async () => {
      const id = uuid();
      const [ea, eb, x1, x2, y1] = [uuid(), uuid(), uuid(), uuid(), uuid()];
      const build = (aSets, bSets) => [{ id: ea, exercise_id: BENCH, sets: aSets }, { id: eb, exercise_id: SQUAT, sets: bSets }];
      const set = (sid, reps) => ({ id: sid, reps, completed_at: '2026-12-14T06:50:00Z' });
      await saved(a, payload({ id, exercises: build([set(x1, 5), set(x2, 6)], [set(y1, 7)]) }));
      // Later: x2 goes from the first exercise to the second.
      assert.equal((await saved(a, payload({ id, base: 1, exercises: build([set(x1, 5)], [set(y1, 7), set(x2, 6)]) }))).result, 'saved');
      let all = await rows('train_sets', {});
      const mine = all.filter((r) => [x1, x2, y1].includes(r.id));
      assert.equal(mine.length, 3, 'one row per set');
      assert.ok(mine.every((r) => r.deleted_at === null), 'none deleted');
      assert.equal(mine.find((r) => r.id === x2).workout_exercise_id, eb);
      assert.equal(Number(mine.find((r) => r.id === x2).reps), 6);
      // Earlier: y1 goes from the second exercise back to the first.
      assert.equal((await saved(a, payload({ id, base: 2, exercises: build([set(x1, 5), set(y1, 7)], [set(x2, 6)]) }))).result, 'saved');
      all = await rows('train_sets', {});
      const again = all.filter((r) => [x1, x2, y1].includes(r.id));
      assert.equal(again.length, 3);
      assert.ok(again.every((r) => r.deleted_at === null));
      assert.equal(again.find((r) => r.id === y1).workout_exercise_id, ea);
      assert.equal((await liveSets(ea)).length, 2);
      assert.equal((await liveSets(eb)).length, 1);
    });

    it('the whole exercise replaced after a marked set, as the screen does it', async () => {
      const id = uuid();
      const [e1, e2, done, rest1, rest2] = [uuid(), uuid(), uuid(), uuid(), uuid()];
      await saved(a, payload({ id, exercises: [{ id: e1, exercise_id: BENCH, sets: [
        { id: done, reps: 8, completed_at: '2026-12-14T06:50:00Z' }, { id: rest1, reps: null }, { id: rest2, reps: null }] }] }));
      // The marked set stays, the unmarked ones follow the new exercise right after it.
      const r = await saved(a, payload({ id, base: 1, exercises: [
        { id: e1, exercise_id: BENCH, sets: [{ id: done, reps: 8, completed_at: '2026-12-14T06:50:00Z' }] },
        { id: e2, exercise_id: SQUAT, sets: [{ id: rest1, reps: null }, { id: rest2, reps: null }] }] }));
      assert.equal(r.result, 'saved');
      const all = (await rows('train_sets', {})).filter((x) => [done, rest1, rest2].includes(x.id));
      assert.equal(all.length, 3);
      assert.ok(all.every((x) => x.deleted_at === null));
      assert.deepEqual(all.filter((x) => x.workout_exercise_id === e2).map((x) => x.id).sort(), [rest1, rest2].sort());
    });

    it('a set of another workout, even your own, or of another user, is still refused and stays where it is', async () => {
      const w1 = uuid();
      const w2 = uuid();
      const [e1, e2, s1] = [uuid(), uuid(), uuid()];
      await saved(a, payload({ id: w1, exercises: [{ id: e1, exercise_id: BENCH, sets: [{ id: s1, reps: 5 }] }] }));
      await saved(a, payload({ id: w2, exercises: [{ id: e2, exercise_id: SQUAT, sets: [] }] }));
      const own = await save(a, payload({ id: w2, base: 1, exercises: [{ id: e2, exercise_id: SQUAT, sets: [{ id: s1, reps: 5 }] }] }));
      assert.ok(own.error, 'a set of another workout');
      const foreign = await save(b, payload({ exercises: [{ id: uuid(), exercise_id: SQUAT, sets: [{ id: s1, reps: 5 }] }] }));
      assert.ok(foreign.error, 'a set of another user');
      const row = (await rows('train_sets', { id: s1 }))[0];
      assert.equal(row.workout_exercise_id, e1);
      assert.equal(row.deleted_at, null);
      assert.equal((await workoutRow(w2)).revision, 1);
    });

    it('the same set or exercise record twice in one send is refused', async () => {
      const s1 = uuid();
      const dupSet = await save(a, payload({ exercises: [{ id: uuid(), exercise_id: BENCH, sets: [{ id: s1 }] }, { id: uuid(), exercise_id: SQUAT, sets: [{ id: s1 }] }] }));
      assert.ok(dupSet.error);
      const e1 = uuid();
      const dupEx = await save(a, payload({ exercises: [{ id: e1, exercise_id: BENCH, sets: [] }, { id: e1, exercise_id: SQUAT, sets: [] }] }));
      assert.ok(dupEx.error);
    });
  });

  describe('a send must say what the workout holds', () => {
    const state = async (id) => JSON.stringify([await rows('train_workouts', { id }), await rows('train_workout_exercises', { workout_id: id }), await rows('train_cardio', { workout_id: id }),
      await rows('train_sets', {}).then((r) => r.filter((x) => x.user_id === a.id))]);

    it('without exercises, cardio or sets, or with something that is not a list, nothing is changed', async () => {
      const id = uuid();
      const ex = uuid();
      const run = uuid();
      const base = payload({ id, exercises: [{ id: ex, exercise_id: BENCH, sets: [{ id: uuid(), reps: 5 }] }], cardio: [{ id: run, exercise_id: RUNNING, started_at: '2026-12-14T07:20:00Z' }] });
      await saved(a, base);
      const before = await state(id);
      const bad = (mutate, label) => async () => {
        const p = payload({ id, base: 1, exercises: base.exercises, cardio: base.cardio });
        mutate(p);
        const r = await save(a, p);
        assert.ok(r.error, `${label} must be refused`);
        assert.equal(await state(id), before, `${label} must change nothing`);
      };
      await bad((p) => delete p.exercises, 'no exercises')();
      await bad((p) => (p.exercises = null), 'exercises null')();
      await bad((p) => (p.exercises = { a: 1 }), 'exercises an object')();
      await bad((p) => (p.exercises = 'x'), 'exercises a text')();
      await bad((p) => delete p.cardio, 'no cardio')();
      await bad((p) => (p.cardio = null), 'cardio null')();
      await bad((p) => (p.cardio = {}), 'cardio an object')();
      await bad((p) => delete p.exercises[0].sets, 'an exercise without sets')();
      await bad((p) => (p.exercises[0].sets = null), 'sets null')();
      await bad((p) => (p.exercises[0].sets = { id: 1 }), 'sets an object')();
      await bad((p) => (p.exercises[0] = 'x'), 'an exercise that is not an object')();
      assert.equal((await workoutRow(id)).revision, 1);
    });

    it('an empty list is allowed and means "none": the earlier rows are marked deleted', async () => {
      const id = uuid();
      const ex = uuid();
      const s = uuid();
      const run = uuid();
      await saved(a, payload({ id, exercises: [{ id: ex, exercise_id: BENCH, sets: [{ id: s, reps: 5 }] }], cardio: [{ id: run, exercise_id: RUNNING, started_at: '2026-12-14T07:20:00Z' }] }));
      assert.equal((await saved(a, payload({ id, base: 1, exercises: [{ id: ex, exercise_id: BENCH, sets: [] }], cardio: [] }))).result, 'saved');
      assert.ok((await rows('train_sets', { id: s }))[0].deleted_at);
      assert.ok((await rows('train_cardio', { id: run }))[0].deleted_at);
      assert.equal((await rows('train_workout_exercises', { id: ex }))[0].deleted_at, null);
      assert.equal((await saved(a, payload({ id, base: 2, exercises: [], cardio: [] }))).result, 'saved');
      assert.ok((await rows('train_workout_exercises', { id: ex }))[0].deleted_at);
    });
  });

  describe('what is inside a deleted workout is not shown', () => {
    it('the live views hide deleted rows and everything inside a deleted workout, and show it again after a restore', async () => {
      const id = uuid();
      const ex = uuid();
      const s = uuid();
      const run = uuid();
      const alone = uuid();
      await saved(a, payload({ id, exercises: [{ id: ex, exercise_id: BENCH, sets: [{ id: s, reps: 5 }] }], cardio: [{ id: run, exercise_id: RUNNING, started_at: '2026-12-14T07:20:00Z' }] }));
      await a.client.rpc('train_save_cardio', { p: { change_id: uuid(), cardio: { id: alone, exercise_id: CYCLING, started_at: '2026-12-14T16:00:00Z' } } });
      const has = async (view, key) => ((await a.client.from(view).select('id').eq('id', key)).data ?? []).length === 1;
      assert.ok(await has('train_workouts_live', id));
      assert.ok(await has('train_workout_exercises_live', ex));
      assert.ok(await has('train_sets_live', s));
      assert.ok(await has('train_cardio_live', run));
      const del = (base, deleted) => a.client.rpc('train_set_workout_deleted', { p_id: id, p_base_revision: base, p_change_id: uuid(), p_deleted: deleted });
      assert.equal((await del(1, true)).data.result, 'saved');
      assert.equal((await rows('train_cardio', { id: run }))[0].deleted_at, null, 'the row itself is not marked, so a restore brings it back');
      assert.ok(!(await has('train_workouts_live', id)));
      assert.ok(!(await has('train_workout_exercises_live', ex)));
      assert.ok(!(await has('train_sets_live', s)));
      assert.ok(!(await has('train_cardio_live', run)), 'cardio of a deleted workout is not shown');
      assert.ok(await has('train_cardio_live', alone), 'cardio on its own stays');
      assert.equal((await del(2, false)).data.result, 'saved');
      assert.ok(await has('train_sets_live', s));
      assert.ok(await has('train_cardio_live', run));
      // Rows removed from a live workout are hidden too.
      await saved(a, payload({ id, base: 3, exercises: [{ id: ex, exercise_id: BENCH, sets: [] }], cardio: [] }));
      assert.ok(!(await has('train_sets_live', s)));
      assert.ok(!(await has('train_cardio_live', run)));
    });

    it('the views follow row level security: nobody else and no visitor sees them', async () => {
      for (const v of ['train_workouts_live', 'train_workout_exercises_live', 'train_sets_live', 'train_cardio_live']) {
        assert.deepEqual((await b.client.from(v).select('user_id').neq('user_id', b.id)).data, [], v);
        const anon = await fresh().from(v).select('id');
        assert.ok(anon.error || anon.data.length === 0, v);
        assert.match(psql(`select reloptions::text from pg_class where relname = '${v}'`), /security_invoker=true/, v);
      }
    });
  });

  describe('rights and security', () => {
    const tables = [
      'train_exercises', 'train_exercise_muscles', 'train_exercise_aliases', 'train_exercise_settings', 'train_routines',
      'train_routine_exercises', 'train_imports', 'train_workouts', 'train_workout_exercises', 'train_sets', 'train_cardio',
    ];

    it('every table has row level security on, and the app cannot delete from any of them', async () => {
      const without = psql("select string_agg(tablename, ',') from pg_tables where schemaname = 'public' and tablename like 'train\\_%' and not rowsecurity");
      assert.equal(without, '', 'tables without RLS');
      for (const t of tables) {
        const del = await a.client.from(t).delete().neq('id', uuid()).select();
        assert.ok(del.error, `${t}: delete must be refused`);
        const anon = await fresh().from(t).select('id');
        assert.ok(anon.error || anon.data.length === 0, `${t}: a visitor reads nothing`);
      }
      assert.equal(psql("select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'train\\_%' and grantee in ('anon','authenticated') and privilege_type in ('DELETE','TRUNCATE')"), '0');
      assert.equal(psql("select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'train\\_%' and grantee = 'anon'"), '0');
    });

    it('another user sees nobody else’s rows in any table', async () => {
      for (const t of tables.filter((x) => !['train_exercises', 'train_exercise_muscles', 'train_exercise_aliases'].includes(x))) {
        const seen = (await b.client.from(t).select('user_id').neq('user_id', b.id)).data;
        assert.deepEqual(seen, [], t);
      }
      for (const t of ['train_exercises', 'train_exercise_muscles', 'train_exercise_aliases']) {
        const seen = (await b.client.from(t).select('user_id').not('user_id', 'is', null).neq('user_id', b.id)).data;
        assert.deepEqual(seen, [], t);
      }
    });

    it('the one-row check the owner runs after the migration says everything is fine', () => {
      const out = execFileSync('docker', ['exec', '-i', `supabase_db_${status.PROJECT_ID ?? 'train'}`, 'psql', '-U', 'postgres', '-x'], {
        encoding: 'utf8',
        input: readFileSync('supabase/manual/20261219100000_train_data_model.check.sql', 'utf8'),
      });
      assert.match(out, /viskas_gerai\s*\|\s*t/, out);
    });

    it('a visitor and a signed-out client cannot run the save functions', async () => {
      const anon = fresh();
      for (const [fn, args] of [
        ['train_save_workout', { p: payload() }],
        ['train_save_cardio', { p: { change_id: uuid(), cardio: {} } }],
        ['train_set_workout_deleted', { p_id: uuid(), p_base_revision: 1, p_change_id: uuid(), p_deleted: true }],
        ['train_set_cardio_deleted', { p_id: uuid(), p_base_revision: 1, p_change_id: uuid(), p_deleted: true }],
      ]) {
        assert.ok((await anon.rpc(fn, args)).error, fn);
      }
      assert.equal(psql("select count(*) from information_schema.routine_privileges where routine_schema = 'public' and routine_name like 'train\\_%' and grantee in ('anon','PUBLIC')"), '0');
    });
  });
});
