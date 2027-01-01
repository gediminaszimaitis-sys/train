import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, expectNotice } from '../e2e/helpers';

// TR-2.2 PR 4: the stall warning (S2), in the built app, against LOCAL Supabase. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const ROUTINE = 'Sustojimo diena';
let BENCH_NAME = '';
const users: { id: string; email: string }[] = [];

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const notice = (page: Page) => page.getByRole('alert', { name: lt.stall.region(BENCH_NAME) });
const days = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

test.beforeAll(async () => {
  BENCH_NAME = (await admin.from('train_exercises').select('name_lt').eq('id', BENCH).single()).data!.name_lt;
});
test.afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

/** A fictional owner with a routine (bench) and four finished bench workouts, a week apart, the last one 7 days ago. One rep per set: the e1RM is the weight. */
async function makeUser(weights: number[], opts: { painAt?: number } = {}) {
  const email = `sustojimas-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const u = { id: data.user!.id, email };
  users.push(u);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const routine = await owner.rpc('train_save_routine', {
    p: { change_id: randomUUID(), base_revision: null, routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, position: 0, sets: 1, superset_group: null, note: null }] },
  });
  expect(routine.data.result).toBe('saved');
  for (let i = 0; i < weights.length; i++) {
    const at = days((weights.length - i) * 7);
    const w = await owner.rpc('train_save_workout', {
      p: {
        change_id: randomUUID(), base_revision: null,
        workout: { id: randomUUID(), name: 'Praėjusi', status: 'done', started_at: at, ended_at: new Date(Date.parse(at) + 3_600_000).toISOString(), session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
        exercises: [{ id: randomUUID(), exercise_id: BENCH, pain: opts.painAt === i, position: 0, sets: [{ id: randomUUID(), set_type: 'normal', weight_kg: weights[i], reps: 1, rpe: null, completed_at: at }] }],
        cardio: [],
      },
    });
    expect(w.data.result).toBe('saved');
  }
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


const openProgress = (page: Page) => page.getByRole('tab', { name: lt.tabs.progress }).click();
const openBench = (page: Page) => page.getByRole('button', { name: lt.progress.openLabel(BENCH_NAME), exact: true }).click();

for (const scheme of ['light', 'dark'] as const) {
  test(`stall: shown on the workout screen with the numbers and no cause; "Supratau" hides it, also after reopening (${scheme})`, async ({ browser }) => {
    test.setTimeout(90_000);
    const u = await makeUser([80, 78, 79.5, 80]);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    try {
      await signIn(page, u);
      await startWorkout(page);
      const box = notice(page);
      await expect(box).toBeVisible({ timeout: 20_000 });
      await expectNotice(box.getByText(lt.stall.title(3)), 'unclear', tokens[scheme]);
      await expect(box.getByText(/Geriausias jų e1RM 80 kg neviršijo ankstesnės treniruotės/)).toBeVisible();
      await expect(box.getByText(lt.stall.hint)).toBeVisible();
      await expect(box.getByText(/Taisyklė st-1/)).toBeVisible();
      await assertFits(page, 48);
      await btn(page, lt.stall.dismissLabel(BENCH_NAME)).click();
      await expect(box).toHaveCount(0);
      await page.goto('/train');
      await btn(page, lt.live.resume).click();
      await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(3000);
      await expect(notice(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
}

test('stall: the Progress screen marks the exercise in the list and shows the notice on its card; "Supratau" hides both', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser([80, 78, 79.5, 80]);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    await openProgress(page);
    await expectNotice(page.getByText(lt.stall.rowMark), 'unclear', undefined, 20_000);
    await assertFits(page, 44);
    await openBench(page);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(notice(page)).toBeVisible({ timeout: 20_000 }); // on the card's Apžvalga
    await assertFits(page, 44);
    await btn(page, lt.stall.dismissLabel(BENCH_NAME)).click();
    await expect(notice(page)).toHaveCount(0);
    await btn(page, lt.card.close).click();
    await expect(page.getByText(lt.stall.rowMark)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('no warning for steady progress (126 → 129 → 135 → 143), for pain, or for three workouts only', async ({ browser }) => {
  test.setTimeout(150_000);
  for (const [weights, painAt] of [[[126, 129, 135, 143], undefined], [[80, 78, 79.5, 80], 1], [[80, 78, 79.5], undefined]] as const) {
    const u = await makeUser([...weights], { painAt });
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    try {
      await signIn(page, u);
      await startWorkout(page);
      await expect(page.getByText(lt.suggestBar.loading)).toHaveCount(0, { timeout: 20_000 });
      await page.waitForTimeout(2500);
      await expect(notice(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  }
});

test('airplane mode: the warning is there from the phone\'s copy without a connection', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser([80, 78, 79.5, 80]);
  const context: BrowserContext = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const first = await context.newPage();
  try {
    await signIn(first, u);
    await openProgress(first);
    await expectNotice(first.getByText(lt.stall.rowMark), 'unclear', undefined, 20_000);
    await first.waitForTimeout(1500); // the phone keeps its copy
    await first.evaluate(() => navigator.serviceWorker.ready);
    await first.goto('/train');
    await expect.poll(() => first.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await first.close();
    const page = await context.newPage();
    await page.goto('/train');
    await openProgress(page);
    await expectNotice(page.getByText(lt.stall.rowMark), 'unclear', undefined, 15_000);
    await openBench(page);
    await expect(notice(page)).toBeVisible();
  } finally {
    await context.close();
  }
});
