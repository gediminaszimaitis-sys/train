import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { expectNotice } from '../e2e/helpers';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-1.6 PR 2: delete and restore, also without a connection. LOCAL Supabase, fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
const users: string[] = [];
test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

type Seeded = { email: string; userId: string; owner: SupabaseClient; oldId: string; newId: string };

async function save(owner: SupabaseClient, id: string, name: string, started: string, weight: number) {
  const r = await owner.rpc('train_save_workout', { p: {
    change_id: randomUUID(), base_revision: null,
    workout: { id, name, status: 'done', started_at: started, ended_at: new Date(Date.parse(started) + 3600e3).toISOString() },
    exercises: [{ id: randomUUID(), exercise_id: BENCH, position: 0, sets: [{ id: randomUUID(), position: 0, set_type: 'normal', weight_kg: weight, reps: 8, completed_at: started }] }],
    cardio: [],
  } });
  expect(r.data.result).toBe('saved');
}
async function seed(): Promise<Seeded> {
  const email = `trynimas-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const oldId = randomUUID();
  const newId = randomUUID();
  await save(owner, oldId, 'Sena diena', '2026-03-01T08:00:00Z', 50);
  await save(owner, newId, 'Nauja diena', '2026-03-10T08:00:00Z', 70);
  return { email, userId: data.user!.id, owner, oldId, newId };
}

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
async function signIn(page: Page, email: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('tab', { name: lt.tabs.today })).toBeVisible({ timeout: 15_000 });
}
const openRow = async (page: Page, title: string, fromPhone = false) => {
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  if (!fromPhone) await expect(page.getByText(lt.hist.fresh(''), { exact: false })).toBeVisible({ timeout: 20_000 });
  await btn(page, '2026').click();
  await btn(page, /^kovas/).click();
  await btn(page, new RegExp(`^${lt.history.open}: .*${title}$`)).click();
};
const deletedAt = async (id: string) => (await admin.from('train_workouts').select('deleted_at,deleted_by,revision').eq('id', id).single()).data!;
const lastWeights = async (s: Seeded) => ((await s.owner.rpc('train_last_sets', { p_exercise_ids: [BENCH] })).data ?? []).map((r: { weight_kg: number }) => Number(r.weight_kg));

test('delete asks first, then the workout leaves the history; it is in "Ištrintos" and can be restored', async ({ page }) => {
  const s = await seed();
  await signIn(page, s.email);
  await openRow(page, 'Nauja diena');
  await btn(page, lt.del.delete).click();
  await expectNotice(page.getByText(lt.del.confirmTitle), 'unclear');
  expect((await deletedAt(s.newId)).deleted_at).toBeNull(); // asking is not doing
  await btn(page, lt.del.confirmNo).click();
  await btn(page, lt.del.delete).click();
  await btn(page, lt.del.confirmYes).click();
  await expect.poll(async () => (await deletedAt(s.newId)).deleted_at, { timeout: 20_000 }).not.toBeNull();
  expect((await deletedAt(s.newId)).deleted_by).toBe('owner');
  expect(await lastWeights(s)).toEqual([50]); // the older workout is "last time" again
  await expect(page.getByText('Nauja diena')).toHaveCount(0);
  await btn(page, lt.del.open).click();
  await expect(page.getByText('Nauja diena').first()).toBeVisible({ timeout: 15_000 });
  await btn(page, `${lt.del.restore}: Nauja diena`).click();
  await expect.poll(async () => (await deletedAt(s.newId)).deleted_at, { timeout: 20_000 }).toBeNull();
  expect(await lastWeights(s)).toEqual([70]);
});

test('no connection: delete and restore are written on the phone at once and reach the server later, once', async ({ browser }) => {
  const s = await seed();
  // Offline, the "Ištrintos" screen is a separate piece of the app that is not loaded yet: it comes from the service worker's copy (as on a real
  // phone). So the service worker is allowed here and has settled before the connection is cut (the cut is `setOffline`, which it cannot get past).
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'allow' });
  const page = await context.newPage();
  await signIn(page, s.email);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await openRow(page, 'Nauja diena');
  await expect(btn(page, lt.del.delete)).toBeVisible();
  await context.setOffline(true);
  await btn(page, lt.del.delete).click();
  await btn(page, lt.del.confirmYes).click();
  await expect(page.getByText('Nauja diena')).toHaveCount(0); // gone from the history at once
  expect((await deletedAt(s.newId)).deleted_at).toBeNull(); // the server does not know yet
  await btn(page, lt.del.open).click();
  await expect(page.getByText(lt.del.deleteWaits)).toBeVisible();
  await context.setOffline(false);
  await expect.poll(async () => (await deletedAt(s.newId)).deleted_at, { timeout: 30_000 }).not.toBeNull();
  expect((await deletedAt(s.newId)).revision).toBe(2);
  // restore without a connection
  await expect(btn(page, `${lt.del.restore}: Nauja diena`)).toBeVisible({ timeout: 20_000 });
  await context.setOffline(true);
  await btn(page, `${lt.del.restore}: Nauja diena`).click();
  await expect(page.getByText(lt.del.restoreWaits)).toBeVisible();
  expect((await deletedAt(s.newId)).deleted_at).not.toBeNull();
  await context.setOffline(false);
  await expect.poll(async () => (await deletedAt(s.newId)).deleted_at, { timeout: 30_000 }).toBeNull();
  expect((await deletedAt(s.newId)).revision).toBe(3);
  await context.close();
});

test('another device changed the workout meanwhile: the delete is a conflict the owner decides, not applied silently', async ({ page }) => {
  const s = await seed();
  await signIn(page, s.email);
  await openRow(page, 'Nauja diena');
  // the other device renames it (revision 2) while this phone still knows revision 1
  const r = await s.owner.rpc('train_save_workout', { p: {
    change_id: randomUUID(), base_revision: 1,
    workout: { id: s.newId, name: 'Kito pavadinimas', status: 'done', started_at: '2026-03-10T08:00:00Z', ended_at: '2026-03-10T09:00:00Z' },
    exercises: [], cardio: [],
  } });
  expect(r.data.result).toBe('saved');
  await btn(page, lt.del.delete).click();
  await btn(page, lt.del.confirmYes).click();
  await btn(page, lt.del.open).click();
  await expectNotice(page.getByText(lt.del.conflictTitle), 'unclear', undefined, 20_000);
  expect((await deletedAt(s.newId)).deleted_at).toBeNull();
  await btn(page, lt.del.keepTheirs).click();
  await expect(page.getByText(lt.del.conflictTitle)).toHaveCount(0);
  expect((await deletedAt(s.newId)).deleted_at).toBeNull();
});

test('edit sent, then deleted at once from an OLD history copy: no conflict with itself', async ({ page }) => {
  const s = await seed();
  await signIn(page, s.email);
  await openRow(page, 'Nauja diena'); // the copy of the workout on the phone: revision 1
  await expect(btn(page, lt.del.delete)).toBeVisible();
  await page.waitForTimeout(1000); // the copy is written after the screen shows
  await page.goto(`/train/taisyti?id=${s.newId}`);
  await expect(page.getByRole('textbox', { name: lt.edit.nameLabel, exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel(lt.workout.weightLabel, { exact: true }).first().fill('72,5');
  await btn(page, lt.edit.save).click();
  await expect(page.getByText(lt.edit.savedTitle).first()).toBeVisible();
  await expect.poll(async () => (await deletedAt(s.newId)).revision, { timeout: 20_000 }).toBe(2);
  // the server cannot be read for the list or the detail: the phone's copy (revision 1) is what the screen has
  let cut = 0;
  await page.route(/\/rest\/v1\/train_(workouts_live|history_summary)/, (route) => { cut++; return route.abort('connectionreset'); });
  await page.reload();
  await openRow(page, 'Nauja diena', true);
  expect(cut).toBeGreaterThan(0); // proof that the server really was cut off: the screen is the phone's copy
  await btn(page, lt.del.delete).click();
  await btn(page, lt.del.confirmYes).click();
  await expect.poll(async () => (await deletedAt(s.newId)).deleted_at, { timeout: 20_000 }).not.toBeNull();
  expect((await deletedAt(s.newId)).revision).toBe(3);
  await btn(page, lt.del.open).click();
  await expect(page.getByText(lt.del.conflictTitle)).toHaveCount(0);
});
