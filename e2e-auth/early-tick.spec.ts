import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR, expectNotice } from '../e2e/helpers';

// TR-1.5 PR 1: nothing may depend on how fast a set is ticked. The server reads (previous numbers, exercise settings) are
// HELD by the test until it lets them go, so the tap is always earlier than the data. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const ROUTINE = 'Stūmimo diena';
let BENCH_NAME = '';
const users: { id: string; email: string; owner: SupabaseClient }[] = [];
type U = (typeof users)[number];

const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const setRow = (c: Locator, badge: string) => c.getByRole('group', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const tickBox = (row: Locator, badge: string) => row.getByRole('checkbox', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const timer = (page: Page) => page.getByRole('timer').first();

async function makeUser(): Promise<U> {
  const email = `early-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const u = { id: data.user!.id, email, owner };
  users.push(u);
  return u;
}
test.beforeAll(async () => {
  BENCH_NAME = (await admin.from('train_exercises').select('name_lt').eq('id', BENCH).single()).data!.name_lt;
});
test.afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

async function seedRoutine(u: U) {
  const { data, error } = await u.owner.rpc('train_save_routine', {
    p: {
      change_id: randomUUID(), base_revision: null,
      routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, position: 0, sets: 2, superset_group: null, note: null }],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}
async function seedLast(u: U) {
  const { error } = await u.owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Praėjusi', status: 'done', started_at: '2026-04-01T14:00:00Z', ended_at: '2026-04-01T15:00:00Z', session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, pain: false, sets: [{ id: randomUUID(), set_type: 'normal', weight_kg: 60, reps: 8, rpe: 8, completed_at: '2026-04-01T14:10:00Z' }] }],
      cardio: [],
    },
  });
  expect(error).toBeNull();
}
async function restSetting(u: U, restS: number) {
  const { data, error } = await u.owner.rpc('train_save_exercise_settings', { p: { change_id: randomUUID(), base_revision: null, settings: { exercise_id: BENCH, rep_min: null, rep_max: null, target_rpe: null, rest_s: restS, button_step_kg: 1.25, step_kg: null } } });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}

/** Holds every request matching `re` until `release()` is called. */
async function hold(context: BrowserContext, re: RegExp): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await context.route(re, async (route) => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  return release;
}

async function openWorkout(context: BrowserContext, u: U): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true }).click();
  await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 15_000 });
  return page;
}

test('settings not read yet when the set is ticked: the rest starts at the default and then becomes the owner\'s time', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  await restSetting(u, 60);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const release = await hold(context, /\/train_exercise_settings/);
  try {
    const page = await openWorkout(context, u);
    const row = setRow(card(page, BENCH_NAME), '1');
    await tickBox(row, '1').click();
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true'); // the tick never waits for the settings
    await expect(timer(page)).toContainText(/1:[23]\d/); // provisional: the default 1:30
    release();
    await expect(timer(page)).toContainText(/(0:[45]\d|1:00)/, { timeout: 10_000 }); // the owner's 60 s, counted from the tap
    await expect(timer(page)).not.toContainText(/1:[1-3]\d/);
    await assertFits(page, 48);
  } finally {
    release();
    await context.close();
  }
});

test('previous numbers not read yet: the tick waits for them, says so by the set, and then is made with them', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const release = await hold(context, /\/rpc\/train_last_sets/);
  try {
    const page = await openWorkout(context, u);
    const row = setRow(card(page, BENCH_NAME), '1');
    await tickBox(row, '1').click();
    await expect(row.getByText(lt.live.waitingLast)).toBeVisible(); // by the set itself, not silent
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'false');
    await assertFits(page, 48);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.5-laukia-skaiciu.png`, fullPage: true });
    release();
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true', { timeout: 10_000 });
    await expect(row.getByText(lt.live.waitingLast)).toHaveCount(0);
    await expect(row.getByLabel(lt.workout.repsLabel, { exact: true })).toHaveValue('8');
  } finally {
    release();
    await context.close();
  }
});

test('a second touch while waiting cancels the tick', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const release = await hold(context, /\/rpc\/train_last_sets/);
  try {
    const page = await openWorkout(context, u);
    const row = setRow(card(page, BENCH_NAME), '1');
    await tickBox(row, '1').click();
    await expect(row.getByText(lt.live.waitingLast)).toBeVisible();
    await tickBox(row, '1').click();
    await expect(row.getByText(lt.live.waitingLast)).toHaveCount(0);
    release();
    await page.waitForTimeout(1500);
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'false');
  } finally {
    release();
    await context.close();
  }
});

test('no previous numbers at all (and none typed): the owner is told at the set, the reps bar opens, and a tick then works', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u); // no earlier workout
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const release = await hold(context, /\/rpc\/train_last_sets/);
  try {
    const page = await openWorkout(context, u);
    const row = setRow(card(page, BENCH_NAME), '1');
    await tickBox(row, '1').click();
    await expect(row.getByText(lt.live.waitingLast)).toBeVisible();
    release(); // the answer: there is nothing from last time
    await expectNotice(row.getByText(lt.workout.needReps), 'error', tokens.light, 10_000); // inside this set's group
    await expect(row.getByText(lt.live.waitingLast)).toHaveCount(0);
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'false');
    const plus = row.getByRole('button', { name: lt.workout.repsPlus, exact: true });
    await expect(plus).toBeVisible(); // the reps bar is open, so the next step is one touch
    await assertFits(page, 48);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.5-reikia-kartojimu.png`, fullPage: true });
    await plus.click();
    await tickBox(row, '1').click();
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true');
    await expect(row.getByText(lt.workout.needReps)).toHaveCount(0);
  } finally {
    release();
    await context.close();
  }
});

test('reps typed while the previous numbers are still coming: the waiting tick is made at once', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const release = await hold(context, /\/rpc\/train_last_sets/);
  try {
    const page = await openWorkout(context, u);
    const row = setRow(card(page, BENCH_NAME), '1');
    await tickBox(row, '1').click();
    await expect(row.getByText(lt.live.waitingLast)).toBeVisible();
    await row.getByRole('button', { name: `${lt.workout.repsLabel}: ${lt.workout.selectField}`, exact: true }).click();
    await row.getByLabel(lt.workout.repsLabel, { exact: true }).fill('10');
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true', { timeout: 10_000 });
  } finally {
    release();
    await context.close();
  }
});

test('nothing under the finger moves while the names, the previous numbers and the settings arrive', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const release = await hold(context, /\/rpc\/train_last_sets|\/train_exercise_settings/);
  try {
    const page = await openWorkout(context, u);
    const c = card(page, BENCH_NAME);
    const ys = async () => {
      const out: number[] = [];
      for (const b of ['1', '2']) out.push((await tickBox(setRow(c, b), b).boundingBox())!.y);
      out.push((await page.getByRole('button', { name: lt.live.finish, exact: true }).boundingBox())!.y);
      return out;
    };
    // the suggestion bar is made from what the phone already holds (nothing here is held back for it); it appears a moment after the rows
    // and pushes only what is below them, so it is let settle first: this test is about what arrives from the held requests
    await expect(page.getByRole('group', { name: /^Siūlymas/ })).toBeVisible({ timeout: 10_000 });
    const before = await ys();
    release();
    await expect(c.getByText('Bench Press (Barbell)')).toBeVisible({ timeout: 10_000 }); // the second name line is there
    await expect(c.getByText(lt.live.lastTimeSet('60 kg × 8 · RPE 8')).first()).toBeVisible(); // so did the previous numbers
    const after = await ys();
    // a tick row may not move; the rows below can only move by the one line a real previous set adds, which is reserved
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).toBe(before[2]);
  } finally {
    release();
    await context.close();
  }
});

test('a rest time changed without a connection is the one the workout uses at once, and stays right when the connection returns', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  await restSetting(u, 60); // the server has 60 s
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  try {
    const page = await context.newPage();
    await page.goto('/train');
    await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
    await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
    await expect(page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true })).toBeVisible({ timeout: 15_000 });
    // the lists are read once while there is a connection (the phone's copy)
    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await page.getByRole('button', { name: lt.exset.open, exact: true }).click();
    const search = page.getByRole('textbox', { name: lt.exset.search, exact: true });
    await expect(search).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);

    await context.setOffline(true);
    await search.fill('stangos spaudimas gulint');
    await page.getByRole('button', { name: BENCH_NAME, exact: true }).click();
    await page.getByRole('textbox', { name: lt.exset.restLabel, exact: true }).fill('120');
    await page.getByRole('button', { name: lt.exset.save, exact: true }).click();
    await expect(page.getByText(lt.queue.savedOnPhone)).toBeVisible();
    await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();

    await page.getByRole('tab', { name: lt.tabs.today }).click();
    await page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true }).click();
    await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 15_000 });
    const row = setRow(card(page, BENCH_NAME), '1');
    await tickBox(row, '1').click();
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true');
    await expect(timer(page)).toContainText(/(1:5\d|2:00)/); // the 120 s that is still only on the phone, not the server's 60 or the default 90
    await expect(timer(page)).not.toContainText(/(1:[0-4]\d|0:\d\d)/);

    // the connection returns: the change is sent and the timer is still the owner's 2:00 (not corrected back to 60 s)
    await context.setOffline(false);
    await expect.poll(async () => (await admin.from('train_exercise_settings').select('rest_s').eq('user_id', u.id).eq('exercise_id', BENCH).single()).data?.rest_s, { timeout: 25_000 }).toBe(120);
    await expect(timer(page)).toContainText(/(1:[3-5]\d|2:00)/);
    await expect(timer(page)).not.toContainText(/(0:\d\d)/);
  } finally {
    await context.close();
  }
});
