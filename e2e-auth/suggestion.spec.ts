import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, expectNotice } from '../e2e/helpers';

// TR-2.2 PR 3: the weight suggestion on the workout screen, in the built app, against LOCAL Supabase. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const ROUTINE = 'Siūlymo diena';
let BENCH_NAME = '';
const users: { id: string; email: string }[] = [];

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const setRow = (c: Locator, badge: string) => c.getByRole('group', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const tickBox = (row: Locator, badge: string) => row.getByRole('checkbox', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const suggestionBox = (page: Page) => page.getByRole('group', { name: `${lt.suggest.title}: ${BENCH_NAME}`, exact: true });
const days = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

test.beforeAll(async () => {
  BENCH_NAME = (await admin.from('train_exercises').select('name_lt').eq('id', BENCH).single()).data!.name_lt;
});
test.afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

/** A signed-in fictional owner with a routine (bench, 3 sets) and ONE finished bench workout 3 days ago: 3 sets of 60 kg x 12, RPE 8.5 / 9 / 9. */
async function makeUser(opts: { pain?: boolean } = {}) {
  const email = `siulymas-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const u = { id: data.user!.id, email };
  users.push(u);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const routine = await owner.rpc('train_save_routine', {
    p: { change_id: randomUUID(), base_revision: null, routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, position: 0, sets: 3, superset_group: null, note: null }] },
  });
  expect(routine.data.result).toBe('saved');
  const at = days(3);
  const done = new Date(Date.parse(at) + 3_600_000).toISOString();
  const w = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Praėjusi', status: 'done', started_at: at, ended_at: done, session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{
        id: randomUUID(), exercise_id: BENCH, pain: opts.pain === true, position: 0,
        sets: [8.5, 9, 9].map((rpe) => ({ id: randomUUID(), set_type: 'normal', weight_kg: 60, reps: 12, rpe, completed_at: at })),
      }],
      cardio: [],
    },
  });
  expect(w.data.result).toBe('saved');
  return u;
}

async function signIn(page: Page, u: { email: string }) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible({ timeout: 15_000 });
}
async function startWorkout(page: Page) {
  await btn(page, lt.live.startRoutineLabel(ROUTINE)).click();
  await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 10_000 });
}
const rows = async (id: string) => (await admin.from('train_suggestions').select('*').eq('user_id', id)).data ?? [];
const field = (row: Locator, label: string) => row.getByLabel(label, { exact: true });

test('accept: the planned numbers are filled in, nothing is ticked, and the decision reaches the server once; it does not come back', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    await startWorkout(page);
    const box = suggestionBox(page);
    await expect(box).toBeVisible({ timeout: 20_000 });
    await expect(box.getByText(`${lt.suggest.title}: 62,5 kg × 10/10/10`)).toBeVisible();
    await expect(box.getByText(/Visos serijos su 60 kg pasiekė 12 pakartojimų/)).toBeVisible();
    await expect(box.getByText(/taisyklė dp-1/)).toBeVisible();
    await assertFits(page, 48);
    for (const label of [lt.suggestBar.acceptLabel(BENCH_NAME), lt.suggestBar.editLabel(BENCH_NAME), lt.suggestBar.rejectLabel(BENCH_NAME)]) {
      const b = await btn(page, label).boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(48);
    }
    await btn(page, lt.suggestBar.acceptLabel(BENCH_NAME)).click();
    await expect(page.getByText(lt.suggestBar.doneAccepted(3))).toBeVisible();
    await expect(box).toHaveCount(0);
    for (const n of ['1', '2', '3']) {
      const row = setRow(card(page, BENCH_NAME), n);
      await expect(field(row, lt.workout.weightLabel)).toHaveValue('62,5');
      await expect(field(row, lt.workout.repsLabel)).toHaveValue('10');
      await expect(tickBox(row, n)).toHaveAttribute('aria-checked', 'false'); // accepting never ticks
    }
    // the decision: written on the phone, then sent (the suggestion first, then the decision on it), once
    await expect.poll(async () => (await rows(u.id))[0]?.status, { timeout: 40_000 }).toBe('accepted');
    const [r] = await rows(u.id);
    expect(await rows(u.id)).toHaveLength(1);
    expect(r).toMatchObject({ exercise_id: BENCH, rule_version: 'dp-1', rule_code: 'step_up', revision: 2, advise_specialist: false });
    expect(Number(r.suggested_weight_kg)).toBe(62.5);
    expect(Number(r.final_weight_kg)).toBe(62.5);
    expect(r.final_reps).toEqual([10, 10, 10]);
    expect(r.suggested_reps).toEqual([10, 10, 10]);
    // opened again: decided, so it is not asked again
    await page.goto('/train');
    await btn(page, lt.live.resume).click();
    await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(3000);
    await expect(suggestionBox(page)).toHaveCount(0);
    expect(await rows(u.id)).toHaveLength(1);
  } finally {
    await context.close();
  }
});

test('reject: the sets are left as they were, and the server remembers it', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    await startWorkout(page);
    await expect(suggestionBox(page)).toBeVisible({ timeout: 20_000 });
    const before = await field(setRow(card(page, BENCH_NAME), '1'), lt.workout.weightLabel).inputValue();
    await btn(page, lt.suggestBar.rejectLabel(BENCH_NAME)).click();
    await expect(page.getByText(lt.suggestBar.doneRejected)).toBeVisible();
    await expect(field(setRow(card(page, BENCH_NAME), '1'), lt.workout.weightLabel)).toHaveValue(before);
    await expect.poll(async () => (await rows(u.id))[0]?.status, { timeout: 40_000 }).toBe('rejected');
    const [r] = await rows(u.id);
    expect(r.final_weight_kg).toBeNull();
    expect(r.final_reps).toBeNull();
  } finally {
    await context.close();
  }
});

test('change: the owner\'s own numbers (with a comma) are filled in and recorded as edited', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    await startWorkout(page);
    await expect(suggestionBox(page)).toBeVisible({ timeout: 20_000 });
    await btn(page, lt.suggestBar.editLabel(BENCH_NAME)).click();
    await page.getByLabel(`${lt.suggestBar.weightLabel}: ${BENCH_NAME}`, { exact: true }).fill('65,5');
    await page.getByLabel(`${lt.suggestBar.repsLabel(3)}: ${BENCH_NAME}`, { exact: true }).fill('8');
    await assertFits(page, 48);
    await btn(page, lt.suggestBar.editSave).click();
    await expect(page.getByText(lt.suggestBar.doneEdited(3))).toBeVisible();
    await expect(field(setRow(card(page, BENCH_NAME), '1'), lt.workout.weightLabel)).toHaveValue('65,5');
    await expect(field(setRow(card(page, BENCH_NAME), '3'), lt.workout.repsLabel)).toHaveValue('8');
    await expect(tickBox(setRow(card(page, BENCH_NAME), '3'), '3')).toHaveAttribute('aria-checked', 'false');
    await expect.poll(async () => (await rows(u.id))[0]?.status, { timeout: 40_000 }).toBe('edited');
    const [r] = await rows(u.id);
    expect(Number(r.final_weight_kg)).toBe(65.5);
    expect(r.final_reps).toEqual([10, 10, 8]);
    expect(Number(r.suggested_weight_kg)).toBe(62.5); // what was suggested stays as it was
  } finally {
    await context.close();
  }
});

test('pain: "the weight is not raised" and advice to see a specialist; the numbers are last time\'s', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser({ pain: true });
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    await startWorkout(page);
    const box = suggestionBox(page);
    await expect(box).toBeVisible({ timeout: 20_000 });
    await expectNotice(box.getByText(lt.suggestBar.painNoRaise, { exact: true }), 'error', tokens.light);
    await expect(box.getByText(/kreipkitės į specialistą/)).toBeVisible();
    await expect(box.getByText(`${lt.suggest.title}: 60 kg × 12/12/12`)).toBeVisible();
    await assertFits(page, 48);
    await btn(page, lt.suggestBar.acceptLabel(BENCH_NAME)).click();
    await expect.poll(async () => (await rows(u.id))[0]?.status, { timeout: 40_000 }).toBe('accepted');
    const [r] = await rows(u.id);
    expect(r).toMatchObject({ rule_code: 'pain', advise_specialist: true });
    expect(Number(r.suggested_weight_kg)).toBe(60);
  } finally {
    await context.close();
  }
});

test('the suggestion arrives late (slow server): no set row moves under the finger, and nothing is ticked by it', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    await page.route('**/rest/v1/train_workout_exercises_live*', async (route) => {
      await new Promise((r) => setTimeout(r, 3500));
      await route.continue();
    });
    await startWorkout(page);
    const ys = async () => Promise.all(['1', '2', '3'].map(async (n) => (await tickBox(setRow(card(page, BENCH_NAME), n), n).boundingBox())!.y));
    await expect(page.getByText(lt.suggestBar.loading)).toBeVisible({ timeout: 10_000 });
    const before = await ys();
    await expect(suggestionBox(page)).toBeVisible({ timeout: 20_000 });
    expect(await ys()).toEqual(before);
    await page.unroute('**/rest/v1/train_workout_exercises_live*');
  } finally {
    await context.close();
  }
});

async function reopen(context: BrowserContext, old: Page): Promise<Page> {
  await old.close();
  const page = await context.newPage();
  await page.goto('/train');
  return page;
}

test('airplane mode: the suggestion is there without a connection, the decision waits on the phone and reaches the server once after landing', async ({ browser }) => {
  test.setTimeout(150_000);
  const u = await makeUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const first = await context.newPage();
  try {
    await signIn(first, u);
    await startWorkout(first);
    await expect(suggestionBox(first)).toBeVisible({ timeout: 20_000 });
    await first.waitForTimeout(1500); // the phone has kept its copy of the history
    await first.evaluate(() => navigator.serviceWorker.ready);
    await first.goto('/train');
    await expect.poll(() => first.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await btn(first, lt.live.resume).click();
    await expect(suggestionBox(first)).toBeVisible({ timeout: 20_000 });

    await context.setOffline(true);
    let page = await reopen(context, first); // opened again with no network at all
    await btn(page, lt.live.resume).click();
    const box = suggestionBox(page);
    await expect(box).toBeVisible({ timeout: 15_000 });
    await expect(box.getByText(/Pagal telefone išsaugotą istoriją/)).toBeVisible();
    await expect(box.getByText(`${lt.suggest.title}: 62,5 kg × 10/10/10`)).toBeVisible();
    await btn(page, lt.suggestBar.acceptLabel(BENCH_NAME)).click();
    await expect(page.getByText(lt.suggestBar.doneAccepted(3))).toBeVisible();
    await expect(page.getByText(lt.suggestBar.queueWaiting)).toBeVisible();
    await expect(field(setRow(card(page, BENCH_NAME), '2'), lt.workout.weightLabel)).toHaveValue('62,5');
    expect(await rows(u.id)).toHaveLength(0);

    // closed and opened again in the air: the decision is still waiting, and the suggestion does not come back
    page = await reopen(context, page);
    await btn(page, lt.live.resume).click();
    await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(lt.suggestBar.queueWaiting)).toBeVisible();
    await expect(suggestionBox(page)).toHaveCount(0);
    await page.waitForTimeout(17_000);
    expect(await rows(u.id)).toHaveLength(0);

    await context.setOffline(false);
    await expect.poll(async () => (await rows(u.id))[0]?.status, { timeout: 40_000 }).toBe('accepted');
    await expect(page.getByText(lt.suggestBar.queueWaiting)).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(16_000); // another round of the sender: still exactly one
    expect(await rows(u.id)).toHaveLength(1);
    expect((await rows(u.id))[0].revision).toBe(2);
  } finally {
    await context.close();
  }
});
