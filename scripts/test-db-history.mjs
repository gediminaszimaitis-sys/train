// TR-1.3 (part A) tests against LOCAL Supabase: the history list view, routines and exercise settings written only by
// functions, and the data copy with the new columns. Fictional users and data only.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { loadDomain } from './load-domain.mjs';
import { uuidV5 } from './make-exercise-seed.mjs';

const { BACKUP_TABLES, compareCounts } = await loadDomain('backup');

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const url = status.API_URL;
const admin = createClient(url, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const fresh = () => createClient(url, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const users = [];
const psql = (sql) => execFileSync('docker', ['exec', `supabase_db_${status.PROJECT_ID ?? 'train'}`, 'psql', '-U', 'postgres', '-tAc', sql], { encoding: 'utf8' }).trim();

async function makeUser(label) {
  const email = `${label}-${uuid().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(error, null);
  const client = fresh();
  assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
  const u = { id: data.user.id, client };
  users.push(u);
  return u;
}

const ex = (hevy) => uuidV5('exercise:' + hevy);
const BENCH = ex('Bench Press (Barbell)');
const SQUAT = ex('Squat (Barbell)');
const ROW = ex('Dumbbell Row');
const RUNNING = ex('Running');
const CYCLING = ex('Cycling');

/** Calls a function and returns what it answered; a refusal comes back as { error }. */
const call = async (u, fn, args) => {
  const { data, error } = await u.client.rpc(fn, args);
  return error ? { error } : data;
};
const ok = async (u, fn, args) => {
  const { data, error } = await u.client.rpc(fn, args);
  assert.equal(error, null, JSON.stringify(error));
  return data;
};
const rows = async (table, filter) => {
  let q = admin.from(table).select('*');
  for (const [k, v] of Object.entries(filter)) q = q.eq(k, v);
  const { data, error } = await q;
  assert.equal(error, null);
  return data;
};

// ---------------------------------------------------------------- routines

const routinePayload = ({ id = uuid(), change = uuid(), base = null, name = 'Stūmimas', position, exercises } = {}) => ({
  change_id: change,
  base_revision: base,
  routine: { id, name, ...(position === undefined ? {} : { position }) },
  exercises: exercises ?? [
    { id: uuid(), exercise_id: BENCH, sets: 3 },
    { id: uuid(), exercise_id: SQUAT, sets: 4, superset_group: 1, note: 'lėtai' },
  ],
});
const saveRoutine = (u, p) => call(u, 'train_save_routine', { p });
const liveExercises = async (rid) =>
  (await admin.from('train_routine_exercises').select('*').eq('routine_id', rid).is('deleted_at', null).order('position')).data;

describe('routines and settings are written only by functions', () => {
  let a;
  let b;
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  describe('direct writes are refused', () => {
    it('the owner cannot insert or update routines, routine exercises or settings through the tables', async () => {
      const rid = uuid();
      assert.equal((await saveRoutine(a, routinePayload({ id: rid }))).result, 'saved');
      const reid = (await liveExercises(rid))[0].id;
      await ok(a, 'train_save_exercise_settings', { p: { change_id: uuid(), base_revision: null, settings: { exercise_id: BENCH, rest_s: 120 } } });

      const tries = {
        'insert routine': a.client.from('train_routines').insert({ id: uuid(), user_id: a.id, name: 'Tiesiogiai' }),
        'update routine name': a.client.from('train_routines').update({ name: 'Pakeista' }).eq('id', rid).select(),
        'update routine revision': a.client.from('train_routines').update({ revision: 99 }).eq('id', rid).select(),
        'archive routine': a.client.from('train_routines').update({ archived_at: new Date().toISOString() }).eq('id', rid).select(),
        'insert routine exercise': a.client.from('train_routine_exercises').insert({ user_id: a.id, routine_id: rid, exercise_id: ROW }),
        'update routine exercise': a.client.from('train_routine_exercises').update({ sets: 9 }).eq('id', reid).select(),
        'remove routine exercise': a.client.from('train_routine_exercises').update({ deleted_at: new Date().toISOString() }).eq('id', reid).select(),
        'insert settings': a.client.from('train_exercise_settings').insert({ user_id: a.id, exercise_id: SQUAT }),
        'update settings': a.client.from('train_exercise_settings').update({ rest_s: 5 }).eq('exercise_id', BENCH).select(),
        'update settings revision': a.client.from('train_exercise_settings').update({ revision: 50 }).eq('exercise_id', BENCH).select(),
      };
      for (const [what, promise] of Object.entries(tries)) {
        const r = await promise;
        assert.ok(r.error, `${what} must be refused`);
        assert.equal(r.error.code, '42501', what);
      }
      // nothing changed
      const r = (await rows('train_routines', { id: rid }))[0];
      assert.deepEqual({ name: r.name, revision: r.revision, archived: r.archived_at }, { name: 'Stūmimas', revision: 1, archived: null });
      assert.equal((await liveExercises(rid)).length, 2);
      assert.equal((await rows('train_exercise_settings', { user_id: a.id, exercise_id: BENCH }))[0].rest_s, 120);
      assert.equal((await rows('train_exercise_settings', { user_id: a.id }))[0].revision, 1);
    });

    it('not even the admin key writes them straight (only the functions do)', async () => {
      const r = await admin.from('train_routines').insert({ id: uuid(), user_id: a.id, name: 'Admin' });
      assert.ok(r.error);
      assert.equal(r.error.code, '42501');
    });

    it('the guard is a trigger on all three tables, and the functions are not open to visitors', async () => {
      assert.equal(
        psql("select count(*) from pg_trigger where not tgisinternal and tgname in ('train_routines_only_by_function','train_routine_exercises_only_by_function','train_exercise_settings_only_by_function')"),
        '3',
      );
      const anon = fresh();
      for (const [fn, args] of [
        ['train_save_routine', { p: routinePayload() }],
        ['train_set_routine_archived', { p_id: uuid(), p_base_revision: 1, p_change_id: uuid(), p_archived: true }],
        ['train_save_exercise_settings', { p: { change_id: uuid(), settings: { exercise_id: BENCH } } }],
      ]) {
        assert.ok((await anon.rpc(fn, args)).error, fn);
      }
    });
  });

  describe('train_save_routine', () => {
    it('a routine may hold cardio (no set count): saved, read back, changed, and refused with a set count', async () => {
      const RUN = RUNNING;
      const rid = uuid();
      const cid = uuid();
      const r = await saveRoutine(a, routinePayload({ id: rid, exercises: [
        { id: uuid(), exercise_id: SQUAT, sets: 4 },
        { id: cid, exercise_id: RUN, sets: null },
      ] }));
      assert.equal(r.result, 'saved');
      const live = await liveExercises(rid);
      assert.deepEqual(live.map((e) => [e.exercise_id, e.sets]), [[SQUAT, 4], [RUN, null]]);
      // the same change again is a duplicate, not a second row
      const same = await saveRoutine(a, routinePayload({ id: rid, change: r.last_change_id, base: 1, exercises: [] }));
      assert.equal(same.result, 'duplicate');
      assert.equal((await liveExercises(rid)).length, 2);
      // a set count on cardio is refused, the routine stays as it was
      const bad = await call(a, 'train_save_routine', { p: routinePayload({ id: rid, base: 1, exercises: [{ id: cid, exercise_id: RUN, sets: 3 }] }) });
      assert.ok(bad.error, 'a cardio exercise with sets is refused');
      assert.deepEqual((await liveExercises(rid)).map((e) => [e.exercise_id, e.sets]), [[SQUAT, 4], [RUN, null]]);
      assert.equal((await rows('train_routines', { id: rid }))[0].revision, 1);
      // an empty-string set count is "unknown" too; removing the other exercise works
      const ok = await saveRoutine(a, routinePayload({ id: rid, base: 1, exercises: [{ id: cid, exercise_id: RUN, sets: '' }] }));
      assert.equal(ok.result, 'saved');
      assert.deepEqual((await liveExercises(rid)).map((e) => [e.exercise_id, e.sets]), [[RUN, null]]);
      // the other user sees none of it
      assert.deepEqual((await b.client.from('train_routine_exercises').select('id').eq('routine_id', rid)).data, []);
    });

    it('creates a routine with its exercises, in the order sent; unknown sets stay null', async () => {
      const rid = uuid();
      const r = await saveRoutine(a, routinePayload({ id: rid, position: 2, exercises: [
        { id: uuid(), exercise_id: SQUAT, sets: 4 },
        { id: uuid(), exercise_id: BENCH, sets: null, superset_group: 2 },
        { id: uuid(), exercise_id: ROW, sets: '' },
      ] }));
      assert.equal(r.result, 'saved');
      assert.equal(r.revision, 1);
      const routine = (await rows('train_routines', { id: rid }))[0];
      assert.equal(routine.position, 2);
      assert.equal(routine.user_id, a.id);
      const list = await liveExercises(rid);
      assert.deepEqual(list.map((x) => [x.exercise_id, x.position, x.sets, x.superset_group]), [
        [SQUAT, 0, 4, null], [BENCH, 1, null, 2], [ROW, 2, null, null],
      ]);
      assert.deepEqual((await b.client.from('train_routines').select('id')).data, [], 'another user sees nothing');
      assert.deepEqual((await b.client.from('train_routine_exercises').select('id')).data, []);
    });

    it('"exercises" must be a list: a missing, null, text or object value is an error and nothing is removed', async () => {
      const rid = uuid();
      await saveRoutine(a, routinePayload({ id: rid }));
      for (const bad of [undefined, null, 'x', {}, 5]) {
        const p = { ...routinePayload({ id: rid, base: 1 }) };
        if (bad === undefined) delete p.exercises;
        else p.exercises = bad;
        const r = await saveRoutine(a, p);
        assert.ok(r.error, `exercises = ${JSON.stringify(bad)} must be refused`);
        assert.equal(r.error.code, '22023');
      }
      assert.equal((await liveExercises(rid)).length, 2, 'no exercise was removed');
      assert.equal((await rows('train_routines', { id: rid }))[0].revision, 1);
      // an empty list is a real change: the routine has no exercises
      const empty = await saveRoutine(a, routinePayload({ id: rid, base: 1, exercises: [] }));
      assert.equal(empty.result, 'saved');
      assert.equal((await liveExercises(rid)).length, 0);
    });

    it('every exercise needs an id and an exercise_id, the routine a name; each is an error, not a guess', async () => {
      const nameless = await saveRoutine(a, routinePayload({ name: '   ' }));
      assert.equal(nameless.error?.code, '22023');
      const noId = await saveRoutine(a, routinePayload({ exercises: [{ exercise_id: BENCH }] }));
      assert.equal(noId.error?.code, '22023');
      const noEx = await saveRoutine(a, routinePayload({ exercises: [{ id: uuid() }] }));
      assert.equal(noEx.error?.code, '22023');
      const twice = uuid();
      const dup = await saveRoutine(a, routinePayload({ exercises: [{ id: twice, exercise_id: BENCH }, { id: twice, exercise_id: SQUAT }] }));
      assert.equal(dup.error?.code, '22023');
      assert.ok((await saveRoutine(a, { change_id: uuid(), exercises: [] })).error, 'no routine');
    });

    it('an exercise missing from the list is removed (deleted_at), and comes back when sent again', async () => {
      const rid = uuid();
      const e1 = uuid();
      const e2 = uuid();
      await saveRoutine(a, routinePayload({ id: rid, exercises: [{ id: e1, exercise_id: BENCH, sets: 3 }, { id: e2, exercise_id: SQUAT, sets: 3 }] }));
      const r2 = await saveRoutine(a, routinePayload({ id: rid, base: 1, exercises: [{ id: e1, exercise_id: BENCH, sets: 5 }] }));
      assert.deepEqual([r2.result, r2.revision], ['saved', 2]);
      assert.deepEqual((await liveExercises(rid)).map((x) => [x.id, x.sets]), [[e1, 5]]);
      const gone = (await rows('train_routine_exercises', { id: e2 }))[0];
      assert.ok(gone.deleted_at, 'marked, not deleted');
      const r3 = await saveRoutine(a, routinePayload({ id: rid, base: 2, exercises: [{ id: e2, exercise_id: SQUAT, sets: 3 }, { id: e1, exercise_id: BENCH, sets: 5 }] }));
      assert.equal(r3.revision, 3);
      assert.deepEqual((await liveExercises(rid)).map((x) => x.id), [e2, e1]);
      assert.equal((await rows('train_routine_exercises', { id: e2 }))[0].deleted_at, null);
    });

    it('a repeated change is a duplicate, also when the answer was lost and another change did not come between', async () => {
      const rid = uuid();
      const first = routinePayload({ id: rid });
      assert.equal((await saveRoutine(a, first)).result, 'saved');
      const again = await saveRoutine(a, first);
      assert.deepEqual([again.result, again.revision, again.last_change_id], ['duplicate', 1, first.change_id]);
      assert.equal((await saveRoutine(a, first)).result, 'duplicate', 'any number of times');
      // the phone sends change 2 from base 1; the answer is lost; it sends the same change again
      const second = routinePayload({ id: rid, base: 1, name: 'Naujas pavadinimas', exercises: first.exercises.slice(0, 1) });
      assert.equal((await saveRoutine(a, second)).result, 'saved');
      const lost = await saveRoutine(a, second);
      assert.deepEqual([lost.result, lost.revision, lost.last_change_id], ['duplicate', 2, second.change_id], 'not a conflict with itself');
      assert.equal((await rows('train_routines', { id: rid }))[0].revision, 2);
      // the first change is no longer the latest one: sending it now is a real conflict, not a duplicate
      assert.equal((await saveRoutine(a, first)).result, 'conflict');
    });

    it('a stale revision is a conflict that changes nothing and says what the server holds', async () => {
      const rid = uuid();
      await saveRoutine(a, routinePayload({ id: rid }));
      await saveRoutine(a, routinePayload({ id: rid, base: 1, name: 'Iš kito telefono' }));
      const mine = routinePayload({ id: rid, base: 1, name: 'Mano pakeitimas' });
      const r = await saveRoutine(a, mine);
      assert.equal(r.result, 'conflict');
      assert.equal(r.revision, 2);
      assert.ok(r.last_change_id && r.last_change_id !== mine.change_id, 'tells the change that is on the server');
      assert.equal((await rows('train_routines', { id: rid }))[0].name, 'Iš kito telefono');
      // the phone resends with the server revision after the owner decided
      assert.equal((await saveRoutine(a, { ...mine, change_id: uuid(), base_revision: 2 })).result, 'saved');
      // base given, routine unknown, and a first save over an existing routine without a base
      assert.equal((await saveRoutine(a, routinePayload({ base: 1 }))).result, 'conflict');
      assert.equal((await saveRoutine(a, routinePayload({ id: rid }))).result, 'conflict');
    });

    it('a cardio exercise WITH a set count, another user’s exercise and another user’s routine are refused, and the save is not half done', async () => {
      const own = uuid();
      assert.equal((await b.client.from('train_exercises').insert({ id: own, user_id: b.id, name_lt: 'B pratimas', kind: 'strength', load_kind: 'external' })).error, null);
      const rid = uuid();
      await saveRoutine(a, routinePayload({ id: rid }));
      const cardio = await saveRoutine(a, routinePayload({ id: rid, base: 1, name: 'Su kardio', exercises: [{ id: uuid(), exercise_id: RUNNING, sets: 3 }] }));
      assert.ok(cardio.error, 'a cardio exercise cannot have a set count in a routine');
      assert.equal(cardio.error.code, '23514');
      const theirs = await saveRoutine(a, routinePayload({ id: rid, base: 1, name: 'Svetimas', exercises: [{ id: uuid(), exercise_id: own }] }));
      assert.equal(theirs.error?.code, '42501');
      const r = (await rows('train_routines', { id: rid }))[0];
      assert.deepEqual([r.name, r.revision], ['Stūmimas', 1], 'the earlier state stayed');
      assert.equal((await liveExercises(rid)).length, 2);
      // b cannot use a's routine id, nor see it
      const steal = await saveRoutine(b, routinePayload({ id: rid, name: 'Užgrobta' }));
      assert.equal(steal.error?.code, '23505');
      assert.equal((await rows('train_routines', { id: rid }))[0].user_id, a.id);
      // an exercise record of a's routine cannot be taken into b's routine
      const aExercise = (await liveExercises(rid))[0].id;
      const brid = uuid();
      const take = await saveRoutine(b, routinePayload({ id: brid, exercises: [{ id: aExercise, exercise_id: BENCH }] }));
      assert.equal(take.error?.code, '42501');
      assert.equal((await rows('train_routines', { id: brid })).length, 0, 'b’s routine was not left half made');
    });

    it('an archived routine is not changed until it is restored', async () => {
      const rid = uuid();
      await saveRoutine(a, routinePayload({ id: rid }));
      const arch = await ok(a, 'train_set_routine_archived', { p_id: rid, p_base_revision: 1, p_change_id: uuid(), p_archived: true });
      assert.deepEqual([arch.result, arch.revision], ['saved', 2]);
      assert.ok((await rows('train_routines', { id: rid }))[0].archived_at);
      assert.equal((await saveRoutine(a, routinePayload({ id: rid, base: 2, name: 'Bandymas' }))).result, 'archived');
      assert.equal((await rows('train_routines', { id: rid }))[0].name, 'Stūmimas');
    });
  });

  describe('archiving and restoring check the revision too', () => {
    it('stale revision, duplicate, unknown routine, another user’s routine', async () => {
      const rid = uuid();
      await saveRoutine(a, routinePayload({ id: rid }));
      const stale = await ok(a, 'train_set_routine_archived', { p_id: rid, p_base_revision: 7, p_change_id: uuid(), p_archived: true });
      assert.equal(stale.result, 'conflict');
      assert.equal((await rows('train_routines', { id: rid }))[0].archived_at, null);
      const change = uuid();
      assert.equal((await ok(a, 'train_set_routine_archived', { p_id: rid, p_base_revision: 1, p_change_id: change, p_archived: true })).result, 'saved');
      const dup = await ok(a, 'train_set_routine_archived', { p_id: rid, p_base_revision: 1, p_change_id: change, p_archived: true });
      assert.deepEqual([dup.result, dup.revision], ['duplicate', 2], 'a lost answer is not a conflict with itself');
      const staleRestore = await ok(a, 'train_set_routine_archived', { p_id: rid, p_base_revision: 1, p_change_id: uuid(), p_archived: false });
      assert.equal(staleRestore.result, 'conflict');
      assert.ok((await rows('train_routines', { id: rid }))[0].archived_at, 'still archived');
      const back = await ok(a, 'train_set_routine_archived', { p_id: rid, p_base_revision: 2, p_change_id: uuid(), p_archived: false });
      assert.deepEqual([back.result, back.revision], ['saved', 3]);
      assert.equal((await rows('train_routines', { id: rid }))[0].archived_at, null);
      assert.equal((await ok(a, 'train_set_routine_archived', { p_id: uuid(), p_base_revision: 1, p_change_id: uuid(), p_archived: true })).result, 'not_found');
      assert.equal((await ok(b, 'train_set_routine_archived', { p_id: rid, p_base_revision: 3, p_change_id: uuid(), p_archived: true })).result, 'not_found');
      assert.equal((await rows('train_routines', { id: rid }))[0].archived_at, null, 'b changed nothing');
      assert.ok((await call(a, 'train_set_routine_archived', { p_id: rid, p_base_revision: 3, p_change_id: null, p_archived: true })).error, 'a change id is required');
    });
  });

  describe('train_save_exercise_settings', () => {
    const save = (u, settings, { base = null, change = uuid() } = {}) =>
      call(u, 'train_save_exercise_settings', { p: { change_id: change, base_revision: base, settings } });
    const mine = (ex_id, u = a) => rows('train_exercise_settings', { user_id: u.id, exercise_id: ex_id }).then((r) => r[0]);

    it('saves values; an empty or missing value is null (the default), never 0', async () => {
      const r = await save(a, { exercise_id: SQUAT, rest_s: 150, rep_min: '6', rep_max: 10, target_rpe: '8,5', step_kg: '2,5', button_step_kg: '' });
      assert.deepEqual([r.result, r.revision], ['saved', 1]);
      const row = await mine(SQUAT);
      assert.deepEqual([row.rest_s, row.rep_min, row.rep_max, Number(row.target_rpe), Number(row.step_kg), Number(row.button_step_kg)], [150, 6, 10, 8.5, 2.5, 1.25]);
      const empty = await save(a, { exercise_id: ROW, rest_s: '', rep_min: null, target_rpe: '  ' }, {});
      assert.equal(empty.result, 'saved');
      const e = await mine(ROW);
      assert.deepEqual([e.rest_s, e.rep_min, e.rep_max, e.target_rpe, e.step_kg], [null, null, null, null, null]);
      assert.deepEqual((await b.client.from('train_exercise_settings').select('id')).data, [], 'another user sees nothing');
    });

    it('a real 0 where 0 is not allowed is refused, not turned into "empty"', async () => {
      assert.ok((await save(a, { exercise_id: CYCLING, rep_min: 0 })).error, 'reps from 0');
      assert.ok((await save(a, { exercise_id: CYCLING, target_rpe: 0 })).error, 'rpe 0');
      assert.ok((await save(a, { exercise_id: CYCLING, button_step_kg: 0 })).error, 'step 0');
      assert.ok((await save(a, { exercise_id: CYCLING, rep_min: 12, rep_max: 8 })).error, 'max below min');
      assert.equal(await mine(CYCLING), undefined, 'nothing was stored');
      // rest of 0 s is a real choice (no rest), and stays 0
      assert.equal((await save(a, { exercise_id: CYCLING, rest_s: 0 })).result, 'saved');
      assert.equal((await mine(CYCLING)).rest_s, 0);
    });

    it('saving all-empty values goes back to the defaults; the next change needs the new revision', async () => {
      const first = await save(a, { exercise_id: BENCH, rest_s: 90, rep_min: 5, rep_max: 8, target_rpe: 8, step_kg: 2, button_step_kg: 2.5 });
      assert.equal(first.revision, 1);
      const reset = await save(a, { exercise_id: BENCH }, { base: 1 });
      assert.deepEqual([reset.result, reset.revision], ['saved', 2]);
      const row = await mine(BENCH);
      assert.deepEqual([row.rest_s, row.rep_min, row.rep_max, row.target_rpe, row.step_kg, Number(row.button_step_kg)], [null, null, null, null, null, 1.25]);
      assert.equal((await save(a, { exercise_id: BENCH, rest_s: 60 }, { base: 1 })).result, 'conflict');
      assert.equal((await mine(BENCH)).rest_s, null);
    });

    it('duplicate for a repeated change, conflict for a stale or unexpected revision', async () => {
      const change = uuid();
      assert.equal((await save(a, { exercise_id: ex('Lat Pulldown (Cable)'), rest_s: 100 }, { change })).result, 'saved');
      const dup = await save(a, { exercise_id: ex('Lat Pulldown (Cable)'), rest_s: 100 }, { change });
      assert.deepEqual([dup.result, dup.revision, dup.last_change_id], ['duplicate', 1, change]);
      const second = uuid();
      assert.equal((await save(a, { exercise_id: ex('Lat Pulldown (Cable)'), rest_s: 110 }, { base: 1, change: second })).result, 'saved');
      assert.equal((await save(a, { exercise_id: ex('Lat Pulldown (Cable)'), rest_s: 110 }, { base: 1, change: second })).result, 'duplicate', 'lost answer');
      // first save on the phone, but the server already has a row (made by another phone): conflict
      const other = await save(a, { exercise_id: ex('Lat Pulldown (Cable)'), rest_s: 5 }, {});
      assert.equal(other.result, 'conflict');
      assert.equal(other.revision, 2);
      // a base for a row that does not exist
      assert.equal((await save(a, { exercise_id: ex('Plank') , rest_s: 5 }, { base: 3 })).result, 'conflict');
    });

    it('another user’s exercise and a missing exercise are refused', async () => {
      const theirs = uuid();
      assert.equal((await b.client.from('train_exercises').insert({ id: theirs, user_id: b.id, name_lt: 'B pratimas', kind: 'strength', load_kind: 'external' })).error, null);
      assert.ok((await save(a, { exercise_id: theirs, rest_s: 60 })).error);
      assert.ok((await save(a, { exercise_id: uuid(), rest_s: 60 })).error);
      assert.ok((await save(a, { rest_s: 60 })).error, 'exercise_id required');
      assert.equal((await rows('train_exercise_settings', { exercise_id: theirs })).length, 0);
    });
  });
});

// ---------------------------------------------------------------- the history list

const workout = ({ id = uuid(), started = '2026-12-14T06:40:00Z', exercises, cardio = [], name = 'Stūmimas', note, rpe, status: st = 'done' } = {}) => ({
  change_id: uuid(),
  base_revision: null,
  workout: { id, name, status: st, started_at: started, ended_at: st === 'done' ? new Date(Date.parse(started) + 3600e3).toISOString() : null, session_rpe: rpe ?? null, note: note ?? null },
  exercises: exercises ?? [{ id: uuid(), exercise_id: BENCH, sets: [{ id: uuid(), weight_kg: 60, reps: 8 }] }],
  cardio,
});
const history = async (u, f = (q) => q) =>
  f(u.client.from('train_history_summary').select('*').order('local_date', { ascending: false }).order('started_at', { ascending: false }).order('id')).then((r) => {
    assert.equal(r.error, null, JSON.stringify(r.error));
    return r.data;
  });

describe('the history list (train_history_summary)', () => {
  let a;
  let b;
  before(async () => {
    b = await makeUser('b');
  });
  beforeEach(async () => {
    a = await makeUser('a'); // every test starts with an owner who has nothing
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  const sets = (...types) => types.map((t, i) => ({ id: uuid(), set_type: t, weight_kg: 20 + i, reps: 5 }));
  const del = (u, id, base, deleted = true) => ok(u, 'train_set_workout_deleted', { p_id: id, p_base_revision: base, p_change_id: uuid(), p_deleted: deleted });

  it('one row per workout with its counts; warm-up sets are not working sets; cardio inside counts once', async () => {
    const id = uuid();
    const p = workout({
      id, name: 'Kojų diena', note: 'gerai', rpe: 8,
      exercises: [
        { id: uuid(), exercise_id: SQUAT, sets: sets('warmup', 'normal', 'normal', 'failure') },
        { id: uuid(), exercise_id: BENCH, pain: true, sets: sets('normal', 'drop') },
        { id: uuid(), exercise_id: ROW, sets: [] },
      ],
      cardio: [{ id: uuid(), exercise_id: RUNNING, started_at: '2026-12-14T07:50:00Z', duration_s: 600, distance_m: 1500 }],
    });
    await ok(a, 'train_save_workout', { p });
    const list = await history(a);
    assert.equal(list.length, 1, 'cardio inside the workout is not listed a second time');
    const r = list[0];
    assert.deepEqual(
      [r.kind, r.id, r.local_date, r.name, r.note, r.status, r.duration_s, Number(r.rpe), r.exercise_count, r.set_count, r.working_sets, r.cardio_count, r.has_pain, r.source],
      ['workout', id, '2026-12-14', 'Kojų diena', 'gerai', 'done', 3600, 8, 3, 6, 5, 1, true, 'train'],
    );
    assert.deepEqual(r.exercise_ids, [SQUAT, BENCH, ROW, RUNNING], 'in order, the cardio exercise last: it is searchable through the workout');
    assert.equal(r.revision, 1);
  });

  it('cardio on its own is listed in its own row; its day, distance and duration are there', async () => {
    const id = uuid();
    await ok(a, 'train_save_cardio', { p: { change_id: uuid(), base_revision: null, cardio: { id, exercise_id: RUNNING, started_at: '2026-12-10T16:30:00Z', duration_s: 1800, distance_m: 5200, avg_hr: 150, type: 'easy' } } });
    await ok(a, 'train_save_workout', { p: workout({ started: '2026-12-10T05:00:00Z' }) });
    const list = await history(a);
    assert.deepEqual(list.map((x) => x.kind), ['cardio', 'workout'], 'same day: the later one first');
    const c = list[0];
    assert.deepEqual([c.id, c.local_date, c.duration_s, Number(c.distance_m), c.avg_hr, c.cardio_type, c.exercise_ids, c.name, c.exercise_count, c.working_sets], [id, '2026-12-10', 1800, 5200, 150, 'easy', [RUNNING], null, 0, 0]);
  });

  it('the local day is counted in Vilnius time, also for cardio on its own', async () => {
    await ok(a, 'train_save_cardio', { p: { change_id: uuid(), base_revision: null, cardio: { id: uuid(), exercise_id: RUNNING, started_at: '2026-12-10T22:30:00Z' } } });
    const [c] = await history(a);
    assert.equal(c.local_date, '2026-12-11');
    assert.equal(c.duration_s, null, 'unknown duration is null, not 0');
    assert.equal(c.ended_at, null);
  });

  it('deleted workouts, and everything inside them, are not listed; restoring brings them back', async () => {
    const w = workout({ cardio: [{ id: uuid(), exercise_id: RUNNING, started_at: '2026-12-14T07:50:00Z', duration_s: 60 }] });
    await ok(a, 'train_save_workout', { p: w });
    await ok(a, 'train_save_workout', { p: workout({ started: '2026-12-15T06:00:00Z' }) });
    assert.equal((await history(a)).length, 2);
    await del(a, w.workout.id, 1);
    const list = await history(a);
    assert.equal(list.length, 1);
    assert.notEqual(list[0].id, w.workout.id);
    assert.deepEqual(list[0].exercise_ids, [BENCH]);
    await del(a, w.workout.id, 2, false);
    assert.equal((await history(a)).length, 2);
  });

  it('an exercise or a set taken out of a workout, and cardio taken out, are not counted', async () => {
    const id = uuid();
    const keep = uuid();
    const p = workout({
      id,
      exercises: [
        { id: keep, exercise_id: SQUAT, sets: sets('normal', 'normal', 'warmup') },
        { id: uuid(), exercise_id: BENCH, sets: sets('normal') },
      ],
      cardio: [{ id: uuid(), exercise_id: RUNNING, started_at: '2026-12-14T07:50:00Z' }],
    });
    await ok(a, 'train_save_workout', { p });
    const edited = { ...p, change_id: uuid(), base_revision: 1, exercises: [{ id: keep, exercise_id: SQUAT, sets: [p.exercises[0].sets[0], p.exercises[0].sets[2]] }], cardio: [] };
    await ok(a, 'train_save_workout', { p: edited });
    const [r] = await history(a);
    assert.deepEqual([r.exercise_count, r.set_count, r.working_sets, r.cardio_count, r.exercise_ids, r.has_pain], [1, 2, 1, 0, [SQUAT], false]);
  });

  it('deleted cardio on its own is not listed, and an undone import leaves nothing', async () => {
    const id = uuid();
    await ok(a, 'train_save_cardio', { p: { change_id: uuid(), base_revision: null, cardio: { id, exercise_id: CYCLING, started_at: '2026-12-10T10:00:00Z' } } });
    assert.equal((await history(a)).length, 1);
    await ok(a, 'train_set_cardio_deleted', { p_id: id, p_base_revision: 1, p_change_id: uuid(), p_deleted: true });
    assert.equal((await history(a)).length, 0);

    const imp = uuid();
    assert.equal((await a.client.from('train_imports').insert({ id: imp, user_id: a.id, source: 'hevy', file_hash: uuid() })).error, null);
    const hw = workout({ started: '2026-11-01T06:00:00Z' });
    hw.workout.import_id = imp;
    hw.workout.source = 'hevy';
    hw.workout.external_key = 'k1';
    await ok(a, 'train_save_workout', { p: hw });
    const hc = { change_id: uuid(), base_revision: null, cardio: { id: uuid(), exercise_id: RUNNING, started_at: '2026-11-02T06:00:00Z', source: 'hevy', external_key: 'c1', import_id: imp } };
    await ok(a, 'train_save_cardio', { p: hc });
    const listed = await history(a);
    assert.deepEqual(listed.map((x) => [x.kind, x.source]), [['cardio', 'hevy'], ['workout', 'hevy']]);
    await ok(a, 'train_undo_import', { p_import_id: imp });
    assert.equal((await history(a)).length, 0, 'the undone import is gone from the list');
  });

  it('another user sees nothing, a visitor sees nothing, and the view follows row level security', async () => {
    await ok(a, 'train_save_workout', { p: workout() });
    await ok(a, 'train_save_cardio', { p: { change_id: uuid(), base_revision: null, cardio: { id: uuid(), exercise_id: RUNNING, started_at: '2026-12-10T10:00:00Z' } } });
    assert.equal((await history(a)).length, 2);
    assert.deepEqual(await history(b), []);
    const anon = await fresh().from('train_history_summary').select('id');
    assert.ok(anon.error || anon.data.length === 0);
    assert.match(psql("select reloptions::text from pg_class where relname = 'train_history_summary'"), /security_invoker=true/);
    assert.equal(psql("select count(*) from information_schema.role_table_grants where table_name = 'train_history_summary' and grantee in ('anon', 'PUBLIC')"), '0');
  });

  it('the order is date, start time, id, so pages of any size neither skip nor repeat a row (also with equal start times)', async () => {
    // 25 workouts: 5 days x 5, where every day has two workouts that start at the very same moment
    const made = [];
    for (let d = 0; d < 5; d++) {
      for (let k = 0; k < 5; k++) {
        const started = `2026-12-0${d + 1}T0${Math.min(k, 3) + 5}:00:00Z`; // k = 3 and 4 share the start time
        const p = workout({ started, name: `D${d}K${k}` });
        await ok(a, 'train_save_workout', { p });
        made.push(p.workout.id);
      }
    }
    const whole = await history(a);
    assert.equal(whole.length, 25);
    for (const size of [4, 7, 10]) {
      const paged = [];
      for (let from = 0; ; from += size) {
        const page = await history(a, (q) => q.range(from, from + size - 1));
        paged.push(...page);
        if (page.length < size) break;
      }
      assert.deepEqual(paged.map((x) => x.id), whole.map((x) => x.id), `pages of ${size}`);
    }
    assert.equal(new Set(whole.map((x) => x.id)).size, 25);
    assert.equal(whole[0].local_date, '2026-12-05');
    assert.equal(whole[24].local_date, '2026-12-01');
  });

  it('the day index the view relies on exists (no second one was made)', () => {
    assert.equal(psql("select count(*) from pg_indexes where schemaname = 'public' and indexname in ('train_workouts_day', 'train_cardio_day')"), '2');
    assert.equal(psql("select count(*) from pg_indexes where schemaname = 'public' and tablename in ('train_workouts', 'train_cardio') and indexdef like '%(user_id, local_date)%'"), '2');
  });
});

// ---------------------------------------------------------------- the data copy

describe('the data copy with the new columns', () => {
  let a;
  before(async () => {
    a = await makeUser('copy');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('every table is read in pages and matches the server counts; routines and settings carry revision and last_change_id', async () => {
    // routines: 3, one archived; settings: 2; a workout with a deleted one
    const r1 = uuid();
    await ok(a, 'train_save_routine', { p: routinePayload({ id: r1 }) });
    await ok(a, 'train_save_routine', { p: routinePayload({ base: null, exercises: [] }) });
    const r3 = uuid();
    await ok(a, 'train_save_routine', { p: routinePayload({ id: r3 }) });
    await ok(a, 'train_set_routine_archived', { p_id: r3, p_base_revision: 1, p_change_id: uuid(), p_archived: true });
    await ok(a, 'train_save_exercise_settings', { p: { change_id: uuid(), settings: { exercise_id: BENCH, rest_s: 90 } } });
    await ok(a, 'train_save_exercise_settings', { p: { change_id: uuid(), settings: { exercise_id: SQUAT } } });
    await ok(a, 'train_save_workout', { p: workout() });
    const gone = workout({ started: '2026-12-01T06:00:00Z' });
    await ok(a, 'train_save_workout', { p: gone });
    await ok(a, 'train_set_workout_deleted', { p_id: gone.workout.id, p_base_revision: 1, p_change_id: uuid(), p_deleted: true });

    const tables = {};
    for (const t of BACKUP_TABLES) {
      tables[t] = [];
      for (let from = 0; ; from += 2) {
        // small pages here on purpose; the phone uses 1000 (the same code path is covered by the 1100-set import test)
        const { data, error } = await a.client.from(t).select('*').eq('user_id', a.id).order('id').range(from, from + 1);
        assert.equal(error, null, t);
        tables[t].push(...data);
        if (data.length < 2) break;
      }
    }
    const counts = await ok(a, 'train_data_counts', {});
    const cmp = compareCounts(tables, counts);
    assert.ok(cmp.ok, JSON.stringify(cmp.lines.filter((l) => !l.ok)));
    assert.equal(tables.train_routines.length, 3);
    assert.equal(tables.train_exercise_settings.length, 2);
    for (const row of [...tables.train_routines, ...tables.train_exercise_settings]) {
      assert.ok(Number.isInteger(row.revision) && row.revision >= 1, 'revision is in the copy');
      assert.ok('last_change_id' in row);
    }
    assert.equal(tables.train_routines.find((x) => x.id === r3).archived_at !== null, true);
    assert.equal(tables.train_workouts.filter((x) => x.deleted_at).length, 1);
    assert.equal(counts.tables.train_workouts.deleted, 1);
    assert.equal(counts.tables.train_routines.total, 3);
  });

  it('train_schema_version shows the newest migration', async () => {
    const newest = readdirSync('supabase/migrations').filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort().at(-1).slice(0, 14);
    assert.ok(newest >= '20261219300000');
    assert.equal(await ok(a, 'train_schema_version', {}), newest);
    assert.equal((await ok(a, 'train_data_counts', {})).schema_version, newest);
  });

  it('the one-row check the owner runs after this migration says everything is fine', () => {
    const out = execFileSync('docker', ['exec', '-i', `supabase_db_${status.PROJECT_ID ?? 'train'}`, 'psql', '-U', 'postgres', '-x'], {
      encoding: 'utf8',
      input: readFileSync('supabase/manual/20261219300000_train_history_and_routines.check.sql', 'utf8'),
    });
    assert.match(out, /viskas_gerai\s*\|\s*t/, out);
  });
});
