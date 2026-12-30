import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR, expectNotice } from '../e2e/helpers';

// TR-1.9 PR 2: cardio next to the sets in the workout in progress. Built app, LOCAL Supabase, fictional data only.
// The "no connection" here is `page.route(...abort)`, which a service worker would bypass (see workout-live.spec.ts): none is allowed.
test.use({ serviceWorkers: 'block' });

const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const RUN = uuidV5('exercise:Running', SEED);
const ROUTINE = 'Jėga ir bėgimas';
let BENCH_NAME = '';
let RUN_NAME = '';
const users: { id: string; email: string; owner: SupabaseClient }[] = [];

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const field = (page: Page, label: string) => page.getByRole('textbox', { name: label, exact: true });
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-1.9-kardio-treniruote-${name}-${scheme}.png`, fullPage: true });

async function makeUser() {
  const email = `kardio-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const u = { id: data.user!.id, email, owner };
  users.push(u);
  return u;
}

test.beforeAll(async () => {
  const names = await admin.from('train_exercises').select('id,name_lt').in('id', [BENCH, RUN]);
  BENCH_NAME = names.data!.find((x) => x.id === BENCH)!.name_lt;
  RUN_NAME = names.data!.find((x) => x.id === RUN)!.name_lt;
});
test.afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

async function seedRoutine(u: (typeof users)[number]) {
  const { data, error } = await u.owner.rpc('train_save_routine', {
    p: {
      change_id: randomUUID(), base_revision: null, routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [
        { id: randomUUID(), exercise_id: BENCH, position: 0, sets: 1, superset_group: null, note: null },
        { id: randomUUID(), exercise_id: RUN, position: 1, sets: null, superset_group: null, note: null },
      ],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}

async function signIn(page: Page, u: (typeof users)[number]) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startEmpty).or(btn(page, lt.live.resume))).toBeVisible({ timeout: 15_000 });
}
const open = async (browser: import('@playwright/test').Browser, u: (typeof users)[number], scheme: 'light' | 'dark' = 'light') => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme, serviceWorkers: 'block' });
  const page = await context.newPage();
  await signIn(page, u);
  return { context, page };
};
const startRoutine = async (page: Page) => {
  await btn(page, lt.live.startRoutineLabel(ROUTINE)).click();
  await expect(page).toHaveURL(/\/train\/treniruote$/);
  await expect(card(page, BENCH_NAME)).toBeVisible();
};
const tickBench = async (page: Page) => {
  const row = card(page, BENCH_NAME).getByRole('group', { name: `${lt.workout.setLabel} 1`, exact: true });
  await row.getByRole('button', { name: `${lt.workout.repsLabel}: ${lt.workout.selectField}`, exact: true }).click();
  await row.getByLabel(lt.workout.repsLabel, { exact: true }).fill('5');
  const box = row.getByRole('checkbox', { name: `${lt.workout.setLabel} 1`, exact: true });
  await box.click();
  await expect(box).toHaveAttribute('aria-checked', 'true');
};
const fillRun = async (page: Page, v: { duration?: string; distance?: string; avg?: string; max?: string; rpe?: string }) => {
  if (v.duration !== undefined) await field(page, lt.cardio.duration).fill(v.duration);
  if (v.distance !== undefined) await field(page, lt.cardio.distance).fill(v.distance);
  if (v.avg !== undefined) await field(page, lt.cardio.avgHr).fill(v.avg);
  if (v.max !== undefined) await field(page, lt.cardio.maxHr).fill(v.max);
  if (v.rpe !== undefined) await field(page, lt.cardio.rpe).fill(v.rpe);
};
const tickRun = (page: Page) => btn(page, lt.live.cardioTickLabel(RUN_NAME)).click();
const serverWorkouts = async (u: (typeof users)[number]) => (await admin.from('train_workouts').select('id,name,status').eq('user_id', u.id).is('deleted_at', null)).data ?? [];
const serverCardio = async (u: (typeof users)[number]) =>
  (await admin.from('train_cardio').select('id,workout_id,exercise_id,type,started_at,duration_s,distance_m,avg_hr,max_hr,rpe,source,deleted_at').eq('user_id', u.id)).data ?? [];

for (const scheme of ['light', 'dark'] as const) {
  test(`a routine with cardio: the card is there, numbers typed with commas, ticked, finished; the server has the workout with its cardio once (${scheme})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const u = await makeUser();
    await seedRoutine(u);
    const { context, page } = await open(browser, u, scheme);
    try {
      await startRoutine(page);
      // the cardio of the routine is a card with the "Kardio" tag, next to the sets
      await expect(card(page, RUN_NAME)).toBeVisible();
      await expect(card(page, RUN_NAME).getByText(lt.live.cardioTag, { exact: true })).toBeVisible();
      await shot(page, 'kortele', scheme);
      await tickBench(page);
      await fillRun(page, { duration: '26:30', distance: '4,2', avg: '148', max: '171', rpe: '7,5' });
      await assertFits(page, 44);
      await shot(page, 'ivesta', scheme);
      await tickRun(page);
      await expect(page.getByText(lt.live.cardioDone)).toBeVisible();
      // reload: what is on the phone is still there (the card is ticked, its numbers are as typed)
      await page.reload();
      await expect(page.getByText(lt.live.cardioDone)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText('26:30 · 4,2 km')).toBeVisible();
      await btn(page, lt.live.finish).click();
      await shot(page, 'pabaiga', scheme);
      await btn(page, lt.live.finishConfirm).click();
      await expect(page.getByText(lt.live.doneTitle)).toBeVisible();

      await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 20_000 }).toBe(1);
      const [w] = await serverWorkouts(u);
      const cardio = await serverCardio(u);
      expect(cardio).toHaveLength(1);
      expect(cardio[0]).toMatchObject({ workout_id: w.id, exercise_id: RUN, duration_s: 1590, avg_hr: 148, max_hr: 171, source: 'train', deleted_at: null, type: null });
      expect(Number(cardio[0].distance_m)).toBe(4200);
      expect(Number(cardio[0].rpe)).toBe(7.5);
      expect((await admin.from('train_sets').select('id').eq('user_id', u.id).is('deleted_at', null)).data).toHaveLength(1);
      await page.waitForTimeout(2500);
      expect(await serverCardio(u)).toHaveLength(1);
    } finally {
      await context.close();
    }
  });
}

test('only a heart rate typed: the other numbers stay unknown (null, never 0)', async ({ browser }) => {
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await tickBench(page);
    await fillRun(page, { avg: '140' });
    await tickRun(page);
    await expect(page.getByText(lt.live.cardioDone)).toBeVisible();
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect.poll(async () => (await serverCardio(u)).length, { timeout: 20_000 }).toBe(1);
    expect((await serverCardio(u))[0]).toMatchObject({ duration_s: null, distance_m: null, avg_hr: 140, max_hr: null, rpe: null });
  } finally {
    await context.close();
  }
});

test('a card without numbers cannot be ticked (it says why); at finish it is named, never lost silently', async ({ browser }) => {
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await tickBench(page);
    await tickRun(page);
    await expectNotice(page.getByText(lt.live.cardioNeedsNumber), 'error', tokens.light);
    await expect(page.getByText(lt.live.cardioDone)).toHaveCount(0);
    // a wrong number is told in the cardio form's words
    await fillRun(page, { duration: '12:75' });
    await expectNotice(page.getByText(lt.cardio.errDuration), 'error', tokens.light);
    await fillRun(page, { duration: '', avg: '150', max: '140' });
    await expectNotice(page.getByText(lt.cardio.errMaxBelowAvg), 'error', tokens.light);
    // finish: the empty card is named
    await fillRun(page, { avg: '', max: '' });
    await btn(page, lt.live.finish).click();
    await expectNotice(page.getByText(lt.live.finishCardioEmpty(RUN_NAME)), 'text', tokens.light);
    await btn(page, lt.live.finishBack).click();
    // numbers typed but the card not ticked: a warning, and finishing still works (without it)
    await fillRun(page, { duration: '30' });
    await btn(page, lt.live.finish).click();
    await expect(page.getByText(lt.live.finishCardioTyped(RUN_NAME))).toBeVisible();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 20_000 }).toBe(1);
    expect(await serverCardio(u)).toHaveLength(0);
  } finally {
    await context.close();
  }
});

test('cardio added to an empty workout through the "Kardio" filter; cardio alone is enough to finish', async ({ browser }) => {
  const u = await makeUser();
  const { context, page } = await open(browser, u);
  try {
    await btn(page, lt.live.startEmpty).click();
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    await btn(page, lt.live.finish).click();
    await expect(btn(page, lt.live.finishConfirm)).toBeDisabled(); // nothing recorded yet
    await btn(page, lt.live.finishBack).click();
    await btn(page, lt.live.addExercise).click();
    await field(page, lt.workout.pickerSearch).fill('begimas');
    await btn(page, lt.rout.cardioFilter).click();
    await btn(page, RUN_NAME).first().click();
    await expect(card(page, RUN_NAME)).toBeVisible();
    await fillRun(page, { duration: '40', distance: '6.5' }); // a dot works too
    await tickRun(page);
    await expect(page.getByText('40:00 · 6,5 km')).toBeVisible();
    // ticked: locked until "Keisti"
    await expect(field(page, lt.cardio.duration)).toHaveCount(0);
    await btn(page, lt.live.cardioEditLabel(RUN_NAME)).click();
    await expect(field(page, lt.cardio.duration)).toHaveValue('40');
    await tickRun(page);
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect.poll(async () => (await serverCardio(u)).length, { timeout: 20_000 }).toBe(1);
    const c = (await serverCardio(u))[0];
    expect(c).toMatchObject({ duration_s: 2400, workout_id: (await serverWorkouts(u))[0].id });
    expect(Number(c.distance_m)).toBe(6500);
  } finally {
    await context.close();
  }
});

test('finished with no connection: the cardio waits on the phone with the workout and goes once, no duplicate', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await page.route('**/rest/v1/rpc/train_save_workout', (route) => route.abort('connectionreset'));
    await tickBench(page);
    await fillRun(page, { duration: '20:00', distance: '3' });
    await tickRun(page);
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await btn(page, lt.live.doneToday).click();
    await expect(page).toHaveURL(/\/train$/);
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
    expect(await serverWorkouts(u)).toHaveLength(0);
    expect(await serverCardio(u)).toHaveLength(0); // the server has seen nothing
    await page.reload();
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/rest/v1/rpc/train_save_workout');
    await btn(page, lt.work.sendNow).click({ timeout: 3000 }).catch(() => undefined);
    await expect.poll(async () => (await serverCardio(u)).length, { timeout: 20_000 }).toBe(1);
    await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0, { timeout: 20_000 });
    await page.waitForTimeout(3000);
    expect(await serverCardio(u)).toHaveLength(1);
    expect(await serverWorkouts(u)).toHaveLength(1);
  } finally {
    await context.close();
  }
});

test('the answer to the send is lost: the same workout is sent again with the same ids, and the server ends with one cardio record', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    let calls = 0;
    await page.route('**/rest/v1/rpc/train_save_workout', async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fetch(); // written...
        await route.abort('connectionreset'); // ...and the answer is lost
      } else await route.continue();
    });
    await tickBench(page);
    await fillRun(page, { duration: '15:00' });
    await tickRun(page);
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await expect.poll(async () => (await serverCardio(u)).length, { timeout: 20_000 }).toBe(1); // written, the answer was lost
    await btn(page, lt.live.doneToday).click();
    await expect(page).toHaveURL(/\/train$/);
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible(); // the phone still holds it: the answer never came
    await btn(page, lt.work.sendNow).click({ timeout: 5000 }).catch(() => undefined);
    await expect.poll(() => calls, { timeout: 40_000 }).toBeGreaterThanOrEqual(2); // it was sent again, same ids
    await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0, { timeout: 20_000 });
    await page.waitForTimeout(2000);
    expect(await serverCardio(u)).toHaveLength(1);
    expect(await serverWorkouts(u)).toHaveLength(1);
  } finally {
    await context.close();
  }
});
