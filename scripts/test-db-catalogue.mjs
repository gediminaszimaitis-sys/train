// TR-1.7 exercise catalogue tests against LOCAL Supabase (`npx supabase start` first). Fictional users and data only.
// What must hold: the owner's 62 keep their ids and names, every catalogue entry belongs to one exercise at most, the Hevy
// names still point to the same ids, the app cannot write shared exercises, and the muscle rules are kept.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { parseCatalogue, uuidV5 } from './make-exercise-seed.mjs';
import { loadData, build } from './make-catalogue-sql.mjs';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const url = status.API_URL;
const publishable = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const admin = createClient(url, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const fresh = () => createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const users = [];

const psql = (sql) => execFileSync('docker', ['exec', `supabase_db_${status.PROJECT_ID ?? 'train'}`, 'psql', '-U', 'postgres', '-tAc', sql], { encoding: 'utf8' }).trim();
const rowsOf = (sql) => psql(`select coalesce(json_agg(t), '[]') from (${sql}) t`).replace(/^$/, '[]');
const query = (sql) => JSON.parse(rowsOf(sql));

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

const data = loadData();
const built = build(data);
const ours = parseCatalogue(readFileSync('data/train/pratimai.csv', 'utf8'));
const idOf = (hevy) => uuidV5('exercise:' + hevy);

describe('TRAIN exercise catalogue (local)', () => {
  let a;
  before(async () => {
    a = await makeUser('katalogas');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('the owner’s 62 keep their ids and Lithuanian names, and every one has an English name (its Hevy name)', () => {
    const rows = query(`select id, name_lt, name_en, name_review, kind, load_kind from train_exercises where user_id is null and id in (${ours.map((r) => `'${idOf(r.hevy)}'`).join(',')})`);
    assert.equal(rows.length, 62);
    for (const r of ours) {
      const row = rows.find((x) => x.id === idOf(r.hevy));
      assert.equal(row.name_lt, r.nameLt, r.hevy);
      assert.equal(row.name_en, r.hevy);
      assert.equal(row.name_review, 'reviewed');
      assert.equal(row.kind, r.kind);
      assert.equal(row.load_kind, r.loadKind);
    }
  });

  it('every Hevy name still points to the same exercise as before (the catalogue never moves one)', () => {
    const rows = query(`select external_name, exercise_id from train_exercise_aliases where source = 'hevy' and user_id is null and deleted_at is null`);
    assert.equal(rows.length, 62);
    for (const r of ours) assert.equal(rows.find((x) => x.external_name === r.hevy)?.exercise_id, idOf(r.hevy), r.hevy);
  });

  it('the catalogue holds the whole source, and each catalogue entry belongs to one exercise', () => {
    const ids = query(`select source_id from train_exercises where source = 'free-exercise-db'`).map((x) => x.source_id);
    assert.equal(ids.length, 897);
    assert.equal(new Set(ids).size, 897);
    assert.deepEqual([...ids].sort(), data.source.map((e) => e.id).sort());
    // the "same" rows are exactly the ones in the mapping file
    for (const r of ours) {
      const m = data.mapping[r.hevy];
      const row = query(`select source_id from train_exercises where id = '${idOf(r.hevy)}'`)[0];
      assert.equal(row.source_id, m.mode === 'same' ? m.source_id : null, r.hevy);
    }
    assert.throws(
      () => psql(`insert into train_exercises (name_lt, name_en, kind, load_kind, source, source_id) values ('Kopija', 'Copy', 'strength', 'external', 'free-exercise-db', 'Plank')`),
      /train_exercises_one_source|duplicate key/,
    );
  });

  it('exercises that only borrow a description point at the exercise that has it, never at themselves', () => {
    const rows = query(`select e.id, e.name_en, e.info_from, t.source_id from train_exercises e join train_exercises t on t.id = e.info_from where e.info_from is not null`);
    assert.equal(rows.length, 11);
    for (const r of rows) {
      assert.notEqual(r.id, r.info_from);
      const hevy = ours.find((o) => idOf(o.hevy) === r.id).hevy;
      assert.equal(data.mapping[hevy].mode, 'info_from', hevy);
      assert.equal(r.source_id, data.mapping[hevy].source_id, hevy);
    }
    assert.throws(() => psql(`update train_exercises set info_from = id where id = '${idOf('Plank')}'`), /train_exercises_info_from_other/);
  });

  it('no catalogue name is a Hevy name of another exercise, and no two exercises share an English or Lithuanian name', () => {
    assert.equal(
      query(`select a.external_name from train_exercise_aliases a join train_exercise_aliases h on lower(h.external_name) = lower(a.external_name) and h.source = 'hevy' and h.exercise_id <> a.exercise_id where a.source = 'catalogue'`).length,
      0,
    );
    assert.equal(query(`select a.external_name from train_exercise_aliases a join train_exercises e on e.user_id is null and (lower(e.name_en) = lower(a.external_name) or lower(e.name_lt) = lower(a.external_name)) and e.id <> a.exercise_id where a.source = 'catalogue'`).length, 0);
    assert.equal(query(`select lower(name_en) from train_exercises where user_id is null group by 1 having count(*) > 1`).length, 0);
    assert.equal(query(`select lower(name_lt) from train_exercises where user_id is null group by 1 having count(*) > 1`).length, 0);
    assert.throws(() => psql(`insert into train_exercises (name_lt, name_en, kind, load_kind) values ('Kitas', 'plank', 'strength', 'external')`), /duplicate key/);
  });

  it('every imported exercise is marked machine made; the 62 are reviewed; the counts equal what the generator expects', () => {
    assert.equal(query(`select id from train_exercises where name_review = 'machine'`).length, built.newRows.length);
    assert.equal(query(`select id from train_exercises where user_id is null and name_review = 'reviewed'`).length, 62);
    assert.equal(query(`select id from train_exercises where user_id is null`).length, 62 + built.newRows.length);
  });

  it('muscles: one main muscle per exercise, none for cardio, the new muscles exist, guessed deltoid splits are marked', () => {
    assert.equal(query(`select exercise_id from train_exercise_muscles where share = 1 and deleted_at is null group by 1 having count(*) > 1`).length, 0);
    assert.equal(
      query(`select e.id from train_exercises e where e.user_id is null and e.kind <> 'cardio' and not exists (select 1 from train_exercise_muscles m where m.exercise_id = e.id and m.share = 1 and m.deleted_at is null)`).length,
      0,
    );
    assert.equal(query(`select e.id from train_exercises e join train_exercise_muscles m on m.exercise_id = e.id where e.kind = 'cardio'`).length, 0);
    for (const m of ['adductors', 'abductors', 'neck']) assert.ok(query(`select id from train_exercise_muscles where muscle = '${m}'`).length > 0, m);
    assert.equal(query(`select id from train_exercise_muscles where needs_review and muscle not in ('front_delt', 'side_delt', 'rear_delt')`).length, 0);
    assert.equal(query(`select id from train_exercise_muscles where muscle in ('front_delt', 'side_delt', 'rear_delt') and not needs_review and exercise_id in (select id from train_exercises where name_review = 'machine')`).length, 0);
    assert.throws(() => psql(`insert into train_exercise_muscles (exercise_id, muscle, share) values ('${idOf('Plank')}', 'tail', 0.5)`), /train_exercise_muscles_muscle_check/);
  });

  it('rules of the data: cardio has no load, no exercise has the load kind "assisted" unless the owner’s own, bodyweight exercises have no step', () => {
    assert.equal(query(`select id from train_exercises where (kind = 'cardio') <> (load_kind = 'none')`).length, 0);
    assert.equal(query(`select id from train_exercises where name_review = 'machine' and load_kind = 'assisted'`).length, 0);
    assert.equal(query(`select id from train_exercises where name_review = 'machine' and load_kind in ('bodyweight', 'none') and step_kg is not null`).length, 0);
    assert.equal(query(`select id from train_exercises where name_review = 'machine' and (category is null or movement is null or equipment is null)`).length, 0);
  });

  it('a signed-in user reads all shared exercises but cannot write them; own exercises cannot claim a catalogue entry', async () => {
    const all = await a.client.from('train_exercises').select('id', { count: 'exact', head: true }).is('user_id', null);
    assert.equal(all.count, 62 + built.newRows.length);

    const plank = idOf('Plank');
    const upd = await a.client.from('train_exercises').update({ name_lt: 'Pakeista' }).eq('id', plank).select();
    assert.equal(upd.data?.length ?? 0, 0);
    assert.equal(query(`select name_lt from train_exercises where id = '${plank}'`)[0].name_lt, 'Lenta');

    const ins = await a.client.from('train_exercises').insert({ user_id: null, name_lt: 'Svetimas', name_en: 'Alien', kind: 'strength', load_kind: 'external' });
    assert.ok(ins.error, 'a user cannot add a shared exercise');
    const alias = await a.client.from('train_exercise_aliases').insert({ user_id: null, source: 'catalogue', external_name: 'Plank test', exercise_id: plank });
    assert.ok(alias.error, 'a user cannot add a shared catalogue name');
    const del = await a.client.from('train_exercises').delete().eq('id', plank).select();
    assert.equal(del.data?.length ?? 0, 0);

    const claim = await a.client.from('train_exercises').insert({ user_id: a.id, name_lt: 'Mano lenta', kind: 'time', load_kind: 'bodyweight', source: 'free-exercise-db', source_id: 'Something' });
    assert.ok(claim.error, 'a user’s own exercise cannot be linked to the catalogue');

    const own = await a.client.from('train_exercises').insert({ user_id: a.id, name_lt: 'Mano pratimas', kind: 'strength', load_kind: 'external' }).select().single();
    assert.equal(own.error, null, JSON.stringify(own.error));
    assert.equal(own.data.source, 'own');
    assert.equal(own.data.name_review, 'reviewed');
  });
});
