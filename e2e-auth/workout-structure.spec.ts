import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR, expectNotice } from '../e2e/helpers';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-1.4 PR 6: exercise change, order, supersets, own exercises and sets like last time. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const PLANK = uuidV5('exercise:Plank', SEED);
const SQUAT = uuidV5('exercise:Squat (Barbell)', SEED);
const DEAD = uuidV5('exercise:Overhead Press (Barbell)', SEED);
const ROUTINE = 'Stūmimo diena';
let BENCH_NAME = '';
let PLANK_NAME = '';
let SQUAT_NAME = '';
let DEAD_NAME = '';
const users: { id: string; email: string; owner: SupabaseClient }[] = [];
type U = (typeof users)[number];

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const setRow = (c: Locator, badge: string) => c.getByRole('group', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const tickBox = (row: Locator, badge: string) => row.getByRole('checkbox', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const timer = (page: Page) => page.getByRole('timer').first();
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-1.4-struktura-${name}-${scheme}.png`, fullPage: true });


async function makeUser(): Promise<U> {
  const email = `struktura-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const u = { id: data.user!.id, email, owner };
  users.push(u);
  return u;
}
test.beforeAll(async () => {
  const rows = (await admin.from('train_exercises').select('id,name_lt').in('id', [BENCH, PLANK, SQUAT, DEAD])).data!;
  BENCH_NAME = rows.find((x) => x.id === BENCH)!.name_lt;
  PLANK_NAME = rows.find((x) => x.id === PLANK)!.name_lt;
  SQUAT_NAME = rows.find((x) => x.id === SQUAT)!.name_lt;
  DEAD_NAME = rows.find((x) => x.id === DEAD)!.name_lt;
});
test.afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

async function seedRoutine(u: U) {
  const { data, error } = await u.owner.rpc('train_save_routine', {
    p: {
      change_id: randomUUID(), base_revision: null,
      routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [
        { id: randomUUID(), exercise_id: BENCH, position: 0, sets: 3, superset_group: null, note: null },
        { id: randomUUID(), exercise_id: PLANK, position: 1, sets: 1, superset_group: null, note: null },
      ],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}
/** Last time: bench 60 × 8 ×2, squat 100 × 5 ×4, plank 45 s. */
async function seedLast(u: U) {
  const mk = (exId: string, sets: { w: number | null; r: number | null; d: number | null }[]) => ({
    id: randomUUID(), exercise_id: exId, pain: false,
    sets: sets.map((s, i) => ({ id: randomUUID(), set_type: 'normal', weight_kg: s.w, reps: s.r, duration_s: s.d, rpe: null, completed_at: `2026-04-01T14:${10 + i}:00Z` })),
  });
  const { data, error } = await u.owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Praėjusi', status: 'done', started_at: '2026-04-01T14:00:00Z', ended_at: '2026-04-01T15:00:00Z', session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [
        mk(BENCH, [{ w: 60, r: 8, d: null }, { w: 60, r: 8, d: null }]),
        mk(SQUAT, [{ w: 100, r: 5, d: null }, { w: 100, r: 5, d: null }, { w: 100, r: 5, d: null }, { w: 100, r: 5, d: null }]),
        mk(PLANK, [{ w: null, r: null, d: 45 }]),
      ],
      cardio: [],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}
/**
 * Closes the window of a test. Done in the order that leaves nothing pending: the routes that hold or abort requests are
 * removed, the connection is back, and only then is the window closed (closing used to hang, after the test itself had passed,
 * until the 3-minute limit, when a route and "offline" were still in place).
 */
async function closeContext(context: BrowserContext) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.setOffline(false).catch(() => undefined);
  await context.close();
}

/** Taps "send now" only if it is on the screen; if the app already sent (or is sending) the workout there is nothing to tap, and the test checks the server instead. */
async function sendIfStillWaiting(page: Page) {
  const send = btn(page, lt.work.sendNow);
  if (await send.isVisible()) await send.click({ timeout: 2000 }).catch(() => undefined);
}

async function open(browser: Browser, u: U, scheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
  const page = await context.newPage();
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startEmpty)).toBeVisible({ timeout: 15_000 });
  return { context, page };
}
async function startRoutine(page: Page) {
  await btn(page, lt.live.startRoutineLabel(ROUTINE)).click();
  await expect(page).toHaveURL(/\/train\/treniruote$/);
  await expect(card(page, BENCH_NAME)).toBeVisible();
}
const tick = async (page: Page, name: string, badge: string) => {
  const row = setRow(card(page, name), badge);
  await tickBox(row, badge).click();
  await expect(tickBox(row, badge)).toHaveAttribute('aria-checked', 'true');
};
/** A number field: the first touch selects it (− / + open), the second one opens the keyboard on the real input. */
async function typeNumber(row: Locator, label: string, value: string, selectLabel = `${label}: ${lt.workout.selectField}`) {
  await row.getByRole('button', { name: selectLabel, exact: true }).click();
  await row.getByLabel(label, { exact: true }).fill(value);
}
const menu = (page: Page, name: string) => btn(page, `${lt.live.exerciseMenu}: ${name}`).click();
const cardNames = async (page: Page) => (await page.getByRole('group').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))).filter((n) => n !== '');
const order = async (page: Page, wanted: string[]) => {
  const all = await cardNames(page);
  return wanted.map((n) => all.indexOf(n));
};
const serverWorkouts = async (u: U) => ((await admin.from('train_workouts').select('id,name').eq('user_id', u.id).eq('source', 'train')).data ?? []).filter((w) => w.name !== 'Praėjusi'); // an empty name is NULL
const pickFromList = async (page: Page, name: string) => {
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(name); // the whole name: the list is the catalogue's, drawn a page at a time
  await expect(btn(page, name)).toBeVisible({ timeout: 15_000 });
  await btn(page, name).click();
};

test('changing an exercise: ticked sets stay with the old one, the rest moves to the new one with its last-time numbers', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await tick(page, BENCH_NAME, '1');
    await menu(page, BENCH_NAME);
    await btn(page, lt.live.changeExercise).click();
    await expect(page.getByText(lt.live.changeHint)).toBeVisible();
    await pickFromList(page, SQUAT_NAME);
    const bench = card(page, BENCH_NAME);
    const squat = card(page, SQUAT_NAME);
    await expect(squat).toBeVisible();
    // bench keeps its ticked set only; squat has the two that were not ticked, with last time's grey numbers
    await expect(bench.getByRole('group', { name: new RegExp(`^${lt.workout.setLabel} `) })).toHaveCount(1);
    await expect(tickBox(setRow(bench, '1'), '1')).toHaveAttribute('aria-checked', 'true');
    await expect(squat.getByRole('group', { name: new RegExp(`^${lt.workout.setLabel} `) })).toHaveCount(2);
    await expect(squat.getByText(lt.live.lastTimeSet('100 kg × 5')).first()).toBeVisible({ timeout: 15_000 });
    await expect(setRow(squat, '1').getByLabel(lt.workout.weightLabel, { exact: true })).toHaveValue('');
    await assertFits(page, 48);
    await shot(page, 'pakeista', 'light');
    await tick(page, SQUAT_NAME, '1');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 15_000 }).toBe(1);
    const [w] = await serverWorkouts(u);
    const exs = (await admin.from('train_workout_exercises').select('id,exercise_id,position').eq('workout_id', w.id).order('position')).data!;
    expect(exs.map((x) => x.exercise_id)).toEqual([BENCH, SQUAT]);
    const sets = (await admin.from('train_sets').select('workout_exercise_id,weight_kg,reps').in('workout_exercise_id', exs.map((x) => x.id)).is('deleted_at', null)).data!;
    expect(sets.filter((s) => s.workout_exercise_id === exs[0].id)).toHaveLength(1);
    expect(sets.filter((s) => s.workout_exercise_id === exs[1].id)).toHaveLength(1);
  } finally {
    await closeContext(context);
  }
});

test('order with up / down buttons; the ends are disabled; the order is what is sent', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await expect(btn(page, lt.live.moveUpLabel(BENCH_NAME))).toBeDisabled();
    await expect(btn(page, lt.live.moveDownLabel(PLANK_NAME))).toBeDisabled();
    await btn(page, lt.live.moveDownLabel(BENCH_NAME)).click();
    await expect.poll(async () => (await order(page, [PLANK_NAME, BENCH_NAME])).join()).toMatch(/^\d+,\d+$/);
    const [p, b] = await order(page, [PLANK_NAME, BENCH_NAME]);
    expect(p).toBeLessThan(b);
    await expect(btn(page, lt.live.moveUpLabel(PLANK_NAME))).toBeDisabled();
    await page.reload();
    await expect(card(page, PLANK_NAME)).toBeVisible({ timeout: 15_000 });
    const [p2, b2] = await order(page, [PLANK_NAME, BENCH_NAME]);
    expect(p2).toBeLessThan(b2); // kept on the phone
    await btn(page, lt.live.moveUpLabel(BENCH_NAME)).click();
    const [p3, b3] = await order(page, [PLANK_NAME, BENCH_NAME]);
    expect(b3).toBeLessThan(p3);
  } finally {
    await closeContext(context);
  }
});

test('superset: join and split; the rest starts only after the last exercise of the round', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await menu(page, BENCH_NAME);
    await btn(page, lt.live.supersetJoin).click();
    await expect(page.getByText(lt.live.supersetBadge(1))).toHaveCount(2);
    await shot(page, 'superserija', 'light');
    // a set of the first exercise: no rest yet; the last exercise's set starts it
    await tick(page, BENCH_NAME, '1');
    await page.waitForTimeout(500);
    await expect(timer(page)).toHaveCount(0);
    await tick(page, PLANK_NAME, '1');
    await expect(timer(page)).toBeVisible();
    await btn(page, lt.workout.restSkipLabel).click();
    // split: both are ordinary exercises again and the first one starts a rest at once
    await menu(page, PLANK_NAME);
    await btn(page, lt.live.supersetSplit).click();
    await expect(page.getByText(lt.live.supersetBadge(1))).toHaveCount(0);
    await tick(page, BENCH_NAME, '2');
    await expect(timer(page)).toBeVisible();
  } finally {
    await closeContext(context);
  }
});

test('adding an exercise gives as many sets as last time (and three with no history)', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedLast(u);
  const { context, page } = await open(browser, u);
  try {
    await btn(page, lt.live.startEmpty).click();
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    await btn(page, lt.live.addExercise).click();
    await pickFromList(page, SQUAT_NAME);
    await expect(card(page, SQUAT_NAME).getByRole('group', { name: new RegExp(`^${lt.workout.setLabel} `) })).toHaveCount(4, { timeout: 15_000 });
    await btn(page, lt.live.addExercise).click();
    await pickFromList(page, DEAD_NAME);
    await expect(page.getByRole('group', { name: new RegExp(`^${lt.workout.setLabel} `) })).toHaveCount(7);
  } finally {
    await closeContext(context);
  }
});

test('an own exercise made with no connection: kept on the phone, sent once before the workout, no duplicates after a repeat', async ({ browser }) => {
  test.setTimeout(180_000);
  const u = await makeUser();
  const NAME = `Mano ratukai ${randomUUID().slice(0, 5)}`;
  const { context, page } = await open(browser, u);
  try {
    await btn(page, lt.live.startEmpty).click();
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    // open the list once with a connection so the phone has its copy, then go offline
    await btn(page, lt.live.addExercise).click();
    await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(BENCH_NAME);
    await expect(btn(page, BENCH_NAME)).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1000);
    await context.setOffline(true);
    await btn(page, lt.live.customOpen).click();
    // an existing name is refused, an empty one too
    await page.getByLabel(lt.live.customName, { exact: true }).fill(BENCH_NAME);
    await btn(page, lt.live.customAdd).click();
    await expectNotice(page.getByText(lt.live.customProblem.exists), 'error', tokens.light);
    await page.getByLabel(lt.live.customName, { exact: true }).fill('   ');
    await btn(page, lt.live.customAdd).click();
    await expectNotice(page.getByText(lt.live.customProblem.empty), 'error', tokens.light);
    await page.getByLabel(lt.live.customName, { exact: true }).fill(NAME);
    await shot(page, 'savas', 'light');
    await btn(page, lt.live.customTypes.per_hand).click();
    await btn(page, lt.live.customAdd).click();
    const mine = card(page, NAME);
    await expect(mine).toBeVisible();
    await expect(mine.getByText(lt.workout.weightPerHand)).toBeVisible();
    const row = setRow(mine, '1');
    await typeNumber(row, lt.workout.repsLabel, '10');
    await typeNumber(row, lt.workout.weightLabel, '12,5');
    await tickBox(row, '1').click();
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true');
    // it is also in the list for the next exercise, while still unsent
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    expect(await serverWorkouts(u)).toHaveLength(0);
    expect((await admin.from('train_exercises').select('id').eq('user_id', u.id)).data).toHaveLength(0);

    // connection back, but the answer to the workout is lost once: the exercise is not made twice, nor the workout
    let aborted = 0;
    await page.route('**/rest/v1/rpc/train_save_workout', (route) => {
      if (aborted++ === 0) return route.abort('connectionreset');
      return route.continue();
    });
    await context.setOffline(false);
    await btn(page, lt.live.doneToday).click();
    // The app also sends by itself (retries after 0.3 s, 1 s, ...): the "send now" button and the whole unsent list can be gone
    // before a tap. So the test never waits for a button that may disappear; it taps only if the button is there.
    await sendIfStillWaiting(page);
    await expect.poll(async () => (await admin.from('train_exercises').select('id').eq('user_id', u.id).eq('name_lt', NAME)).data!.length, { timeout: 20_000 }).toBe(1);
    await page.waitForTimeout(1500);
    if ((await serverWorkouts(u)).length === 0) await sendIfStillWaiting(page);
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 20_000 }).toBe(1);
    await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0, { timeout: 20_000 });
    await page.waitForTimeout(2500);
    expect(await serverWorkouts(u)).toHaveLength(1);
    const own = (await admin.from('train_exercises').select('id,kind,load_kind,user_id').eq('user_id', u.id).eq('name_lt', NAME)).data!;
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ kind: 'strength', load_kind: 'per_hand' });
    const [w] = await serverWorkouts(u);
    const ex = (await admin.from('train_workout_exercises').select('exercise_id').eq('workout_id', w.id)).data!;
    expect(ex).toEqual([{ exercise_id: own[0].id }]);
  } finally {
    await closeContext(context);
  }
});

test('if the own exercise cannot be sent, the workout stays on the phone and goes later', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const NAME = `Mano lenta ${randomUUID().slice(0, 5)}`;
  const { context, page } = await open(browser, u);
  try {
    await page.route('**/rest/v1/train_exercises*', (route) => (route.request().method() === 'POST' ? route.abort('connectionreset') : route.continue()));
    await btn(page, lt.live.startEmpty).click();
    await btn(page, lt.live.addExercise).click();
    await btn(page, lt.live.customOpen).click();
    await page.getByLabel(lt.live.customName, { exact: true }).fill(NAME);
    await btn(page, lt.live.customTypes.time).click();
    await btn(page, lt.live.customAdd).click();
    const mine = card(page, NAME);
    await expect(mine).toBeVisible();
    const row = setRow(mine, '1');
    await typeNumber(row, lt.live.durationLabel, '40', lt.live.durationSelect);
    await tickBox(row, '1').click();
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await btn(page, lt.live.doneToday).click();
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(2000);
    expect(await serverWorkouts(u)).toHaveLength(0);
    await page.reload();
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/rest/v1/train_exercises*');
    await btn(page, lt.work.sendNow).click();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 20_000 }).toBe(1);
    expect((await admin.from('train_exercises').select('id').eq('user_id', u.id).eq('name_lt', NAME)).data).toHaveLength(1);
  } finally {
    await closeContext(context);
  }
});
