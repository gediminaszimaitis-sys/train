import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';

// TR-1.6 PR 1 (L9): changing a finished workout, in a real browser against LOCAL Supabase, fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const RUN = uuidV5('exercise:Running', '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
const BENCH = uuidV5('exercise:Bench Press (Barbell)', '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
const users: string[] = [];

test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

type Seeded = { email: string; userId: string; owner: SupabaseClient; workoutId: string; setIds: string[]; exId: string; cardioId: string | null };

/** A user with one finished workout (two sets) on the server: Hevy-imported by default; `cardio`: with one cardio record inside it. */
async function seed(opts: { cardio?: boolean; source?: 'hevy' | 'train' } = {}): Promise<Seeded> {
  const source = opts.source ?? 'hevy';
  const cardioId = opts.cardio ? randomUUID() : null;
  const email = `taisymas-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const workoutId = randomUUID();
  const exId = randomUUID();
  const setIds = [randomUUID(), randomUUID()];
  const saved = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: workoutId, name: 'Fiktyvi taisoma', status: 'done', started_at: '2026-03-10T08:00:00Z', ended_at: '2026-03-10T09:00:00Z', session_rpe: null, note: null, source, external_key: source === 'hevy' ? `hevy:${workoutId}` : null, import_id: null },
      exercises: [{ id: exId, exercise_id: BENCH, position: 0, pain: false, sets: setIds.map((id, i) => ({ id, position: i, set_type: 'normal', weight_kg: 60 + i * 5, reps: 8, rpe: null, completed_at: '2026-03-10T08:10:00Z' })) }],
      cardio: cardioId ? [{ id: cardioId, exercise_id: RUN, type: 'easy', started_at: '2026-03-10T08:30:00Z', duration_s: 1560, distance_m: 4200.5, avg_hr: 148, max_hr: 171, rpe: 6.5, source, external_key: source === 'hevy' ? `hevy:${workoutId}#c0` : null, import_id: null }] : [],
    },
  });
  expect(saved.error).toBeNull();
  expect(saved.data.result).toBe('saved');
  return { email, userId: data.user!.id, owner, workoutId, setIds, exId, cardioId };
}

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
async function signIn(page: Page, email: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('tab', { name: lt.tabs.today })).toBeVisible({ timeout: 15_000 });
}
const openEditor = async (page: Page, s: Seeded) => {
  await page.goto(`/train/taisyti?id=${s.workoutId}`);
  await expect(page.getByRole('textbox', { name: lt.edit.nameLabel, exact: true })).toBeVisible({ timeout: 20_000 });
};
const firstWeight = (page: Page) => page.getByLabel(lt.workout.weightLabel, { exact: true }).first();
const serverRow = async (s: Seeded) => (await admin.from('train_workouts').select('revision,source,external_key,import_id,name').eq('id', s.workoutId).single()).data!;
const liveSets = async (s: Seeded) => {
  const ex = (await admin.from('train_workout_exercises').select('id').eq('workout_id', s.workoutId).is('deleted_at', null)).data ?? [];
  return (await admin.from('train_sets').select('id,weight_kg,position').in('workout_exercise_id', ex.map((e) => e.id)).is('deleted_at', null).order('position')).data ?? [];
};
const serverWeights = async (s: Seeded) => (await liveSets(s)).map((r) => Number(r.weight_kg));

test('a server workout: change a weight with a comma, save, it reaches the server once; Hevy ids stay', async ({ browser }) => {
  const s = await seed();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signIn(page, s.email);
  await openEditor(page, s);
  await expect(firstWeight(page)).toHaveValue('60');
  await firstWeight(page).fill('62,5');
  await btn(page, lt.edit.save).click();
  await expect(page.getByText(lt.edit.savedTitle).first()).toBeVisible();
  await expect.poll(() => serverWeights(s), { timeout: 20_000 }).toEqual([62.5, 65]);
  const row = await serverRow(s);
  expect(row).toMatchObject({ revision: 2, source: 'hevy', external_key: `hevy:${s.workoutId}`, import_id: null });
  const sets = (await liveSets(s)).map((r) => r.id).sort();
  expect(sets).toEqual([...s.setIds].sort()); // the same sets, not new ones
  expect((await admin.from('train_workouts').select('id').eq('user_id', s.userId)).data).toHaveLength(1);
  await context.close();
});

test('no connection: the edit waits on the phone, a second edit replaces it (one record), and one send follows', async ({ browser }) => {
  const s = await seed();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signIn(page, s.email);
  await openEditor(page, s); // the workout is read from the server while there is a connection
  await context.setOffline(true);
  await firstWeight(page).fill('70');
  await btn(page, lt.edit.save).click();
  await expect(page.getByText(lt.edit.savedTitle).first()).toBeVisible();
  expect(await serverWeights(s)).toEqual([60, 65]);

  await openEditor(page, s); // offline: it is on the phone now, no reading from the server
  await expect(firstWeight(page)).toHaveValue('70');
  await firstWeight(page).fill('72,5');
  await btn(page, lt.edit.save).click();
  await expect(page.getByText(lt.edit.savedTitle).first()).toBeVisible();

  await page.goto('about:blank').catch(() => undefined);
  await context.setOffline(false);
  await page.goto('/train');
  await expect.poll(() => serverWeights(s), { timeout: 30_000 }).toEqual([72.5, 65]);
  expect((await serverRow(s)).revision).toBe(2); // only one version was ever sent
  expect((await admin.from('train_workouts').select('id').eq('user_id', s.userId)).data).toHaveLength(1);
  await context.close();
});

test('another device changed the workout meanwhile: the conflict screen asks, nothing is overwritten silently', async ({ browser }) => {
  const s = await seed();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signIn(page, s.email);
  await openEditor(page, s);
  // the other device saves its own change (revision 2)
  const other = await s.owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: 1,
      workout: { id: s.workoutId, name: 'Kito įrenginio pavadinimas', status: 'done', started_at: '2026-03-10T08:00:00Z', ended_at: '2026-03-10T09:00:00Z', session_rpe: null, note: null, source: 'hevy', external_key: `hevy:${s.workoutId}`, import_id: null },
      exercises: [{ id: s.exId, exercise_id: BENCH, position: 0, pain: false, sets: s.setIds.map((id, i) => ({ id, position: i, set_type: 'normal', weight_kg: 60 + i * 5, reps: 8, rpe: null, completed_at: '2026-03-10T08:10:00Z' })) }],
      cardio: [],
    },
  });
  expect(other.data.result).toBe('saved');
  await firstWeight(page).fill('80');
  await btn(page, lt.edit.save).click();
  await expect(page.getByText(lt.edit.savedTitle).first()).toBeVisible();
  await page.goto('/train');
  await expect(page.getByText(lt.conflict.title).first()).toBeVisible({ timeout: 20_000 });
  expect(await serverWeights(s)).toEqual([60, 65]);
  expect((await serverRow(s)).name).toBe('Kito įrenginio pavadinimas');
  await context.close();
});

test('an edit that was begun and not saved is kept and can be dropped; the finished workout is untouched', async ({ browser }) => {
  const s = await seed();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signIn(page, s.email);
  await openEditor(page, s);
  await firstWeight(page).fill('90');
  await page.waitForTimeout(500);
  await page.goto('/train');
  await expect(page.getByText(lt.edit.draftTitle)).toBeVisible({ timeout: 15_000 });
  expect(await serverWeights(s)).toEqual([60, 65]);
  await btn(page, lt.edit.draftDiscard).click();
  await expect(page.getByText(lt.edit.draftTitle)).toHaveCount(0);
  await context.close();
});

const cardioRows = async (s: Seeded) => (await admin.from('train_cardio').select('id,workout_id,exercise_id,duration_s,distance_m,avg_hr,max_hr,rpe,source,external_key,revision,deleted_at').eq('user_id', s.userId)).data ?? [];

for (const source of ['hevy', 'train'] as const) {
  test(`editing a ${source} workout that has cardio: the cardio is kept (same record, same values), never lost and never doubled, also after a second edit`, async ({ browser }) => {
    const s = await seed({ cardio: true, source });
    const before = await cardioRows(s);
    expect(before).toHaveLength(1);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    await signIn(page, s.email);
    for (const [round, weight] of [[1, '62,5'], [2, '64.5']] as const) {
      await openEditor(page, s);
      await firstWeight(page).fill(weight);
      await btn(page, lt.edit.save).click();
      await expect(page.getByText(lt.edit.savedTitle).first()).toBeVisible();
      await expect.poll(async () => (await serverRow(s)).revision, { timeout: 20_000 }).toBe(round + 1);
      const rows = await cardioRows(s);
      expect(rows, `round ${round}: exactly one cardio row, not doubled`).toHaveLength(1);
      expect(rows[0].deleted_at, `round ${round}: not removed`).toBeNull();
      expect(rows[0]).toMatchObject({
        id: s.cardioId, workout_id: s.workoutId, exercise_id: RUN, duration_s: 1560, avg_hr: 148, max_hr: 171, source,
        external_key: source === 'hevy' ? `hevy:${s.workoutId}#c0` : null,
      });
      expect(Number(rows[0].distance_m)).toBe(4200.5);
      expect(Number(rows[0].rpe)).toBe(6.5);
    }
    await context.close();
  });
}

test('editing a workout that has cardio while there is no connection: it waits on the phone with the cardio, then goes once; the cardio is kept', async ({ browser }) => {
  const s = await seed({ cardio: true });
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  await signIn(page, s.email);
  await openEditor(page, s);
  await expect(firstWeight(page)).toHaveValue('60');
  await context.setOffline(true);
  await firstWeight(page).fill('61');
  await btn(page, lt.edit.save).click();
  await expect(page.getByText(lt.edit.savedTitle).first()).toBeVisible();
  expect((await serverRow(s)).revision, 'the server has not seen it yet').toBe(1);
  expect(await cardioRows(s)).toHaveLength(1);
  await context.setOffline(false);
  await expect.poll(async () => (await serverRow(s)).revision, { timeout: 30_000 }).toBe(2);
  const rows = await cardioRows(s);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: s.cardioId, deleted_at: null, duration_s: 1560 });
  await context.close();
});
