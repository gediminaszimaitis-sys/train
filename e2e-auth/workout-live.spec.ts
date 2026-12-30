import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR, expectNotice } from '../e2e/helpers';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-1.4 PR 4: the real workout screen, in the built app, against LOCAL Supabase. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const PLANK = uuidV5('exercise:Plank', SEED);
const ROUTINE = 'Stūmimo diena';
let BENCH_NAME = '';
let PLANK_NAME = '';
const users: { id: string; email: string; owner: SupabaseClient }[] = [];

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-1.4-treniruote-${name}-${scheme}.png`, fullPage: true });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const setRow = (c: Locator, badge: string) => c.getByRole('group', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const tickBox = (row: Locator, badge: string) => row.getByRole('checkbox', { name: `${lt.workout.setLabel} ${badge}`, exact: true });

/** A number field: the first touch selects it (− / + open), the second one opens the keyboard on the real input. */
async function typeNumber(row: Locator, label: string, value: string, selectLabel = `${label}: ${lt.workout.selectField}`) {
  await row.getByRole('button', { name: selectLabel, exact: true }).click();
  await row.getByLabel(label, { exact: true }).fill(value);
}

async function makeUser(): Promise<(typeof users)[number]> {
  const email = `treniruote-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const u = { id: data.user!.id, email, owner };
  users.push(u);
  return u;
}

test.beforeAll(async () => {
  const names = await admin.from('train_exercises').select('id,name_lt').in('id', [BENCH, PLANK]);
  BENCH_NAME = names.data!.find((x) => x.id === BENCH)!.name_lt;
  PLANK_NAME = names.data!.find((x) => x.id === PLANK)!.name_lt;
});
test.afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

async function seedRoutine(u: (typeof users)[number]) {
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

/** A finished workout from "last time" (2026-04-01): bench 60 × 8 (RPE 8) and 65 × 6 (RPE 9). */
async function seedLast(u: (typeof users)[number]) {
  const { data, error } = await u.owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Praėjusi', status: 'done', started_at: '2026-04-01T14:00:00Z', ended_at: '2026-04-01T15:00:00Z', session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{
        id: randomUUID(), exercise_id: BENCH, pain: false,
        sets: [
          { id: randomUUID(), set_type: 'normal', weight_kg: 60, reps: 8, rpe: 8, completed_at: '2026-04-01T14:10:00Z' },
          { id: randomUUID(), set_type: 'normal', weight_kg: 65, reps: 6, rpe: 9, completed_at: '2026-04-01T14:20:00Z' },
        ],
      }],
      cardio: [],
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
const startRoutine = async (page: Page) => {
  await btn(page, lt.live.startRoutineLabel(ROUTINE)).click();
  await expect(page).toHaveURL(/\/train\/treniruote$/);
  await expect(card(page, BENCH_NAME)).toBeVisible();
};
const serverWorkouts = async (u: (typeof users)[number]) => ((await admin.from('train_workouts').select('id,name,status,source,started_at,ended_at,session_rpe,note').eq('user_id', u.id).eq('source', 'train').neq('name', 'Praėjusi')).data ?? []);

for (const scheme of ['light', 'dark'] as const) {
  test(`a whole workout from a routine to the record in History (${scheme})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const u = await makeUser();
    await seedRoutine(u);
    await seedLast(u);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    try {
      await signIn(page, u);
      // the trial workout is not shown when signed in
      await expect(page.getByText(lt.trial.cardTitle, { exact: true })).toHaveCount(0);
      await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible();
      await assertFits(page, 44);
      await shot(page, 'siandien', scheme);

      await startRoutine(page);
      const bench = card(page, BENCH_NAME);
      // last time: the previous workout's numbers beside the sets (RPE shown for information, never copied)
      await expect(bench.getByText(lt.live.lastTimeSet('60 kg × 8 · RPE 8'))).toBeVisible({ timeout: 15_000 });
      await expect(setRow(bench, '2').getByText(lt.live.lastTimeSet('65 kg × 6 · RPE 9'))).toBeVisible();
      await expect(page.getByText(lt.live.statusSaved)).toBeVisible();
      await assertFits(page, 48);
      await shot(page, 'pradzia', scheme);

      // set 1: tick with the grey numbers; the tick is drawn only after the phone has it
      const s1 = setRow(bench, '1');
      await tickBox(s1, '1').click();
      await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
      await expect(s1.getByLabel(lt.workout.weightLabel, { exact: true })).toHaveValue('60');
      await expect(s1.getByLabel(lt.workout.repsLabel, { exact: true })).toHaveValue('8');
      // set 2: type a weight with a comma, and the reps
      const s2 = setRow(bench, '2');
      await typeNumber(s2, lt.workout.weightLabel, '67,5');
      await typeNumber(s2, lt.workout.repsLabel, '5');
      await tickBox(s2, '2').click();
      await expect(tickBox(s2, '2')).toHaveAttribute('aria-checked', 'true');
      await shot(page, 'serijos', scheme);
      // the plank is in seconds
      const plank = card(page, PLANK_NAME);
      const p1 = setRow(plank, '1');
      await typeNumber(p1, lt.live.durationLabel, '45', lt.live.durationSelect);
      await tickBox(p1, '1').click();
      await expect(tickBox(p1, '1')).toHaveAttribute('aria-checked', 'true');

      // finish: set 3 is not ticked
      await btn(page, lt.live.finish).click();
      await expectNotice(page.getByText(lt.live.finishUndone(1)), 'unclear', tokens[scheme]);
      await page.getByRole('button', { name: `${lt.live.rpeValue} 8`, exact: true }).click();
      await page.getByLabel(lt.live.note, { exact: true }).fill('Gerai sekėsi');
      await assertFits(page, 44);
      await shot(page, 'pabaiga', scheme);
      await btn(page, lt.live.finishConfirm).click();
      await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
      await shot(page, 'baigta', scheme);

      // the server has it once, with only the ticked sets and no RPE that was never entered
      await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 15_000 }).toBe(1);
      const [w] = await serverWorkouts(u);
      expect(w).toMatchObject({ name: ROUTINE, status: 'done', session_rpe: 8, note: 'Gerai sekėsi' });
      const sets = (await admin.from('train_sets').select('weight_kg,reps,duration_s,rpe,set_type,workout_exercise_id').eq('user_id', u.id).is('deleted_at', null)).data ?? [];
      const mine = sets.filter((s) => !(Number(s.weight_kg) === 60 && s.reps === 8 && Number(s.rpe) === 8) && !(Number(s.weight_kg) === 65 && s.reps === 6));
      expect(mine).toHaveLength(3);
      const rows = mine.map((s) => ({ weight: s.weight_kg === null ? null : Number(s.weight_kg), reps: s.reps, seconds: s.duration_s, rpe: s.rpe }));
      expect(rows).toEqual(expect.arrayContaining([
        { weight: 60, reps: 8, seconds: null, rpe: null }, // ticked with the grey numbers; the previous RPE was not copied
        { weight: 67.5, reps: 5, seconds: null, rpe: null },
        { weight: null, reps: null, seconds: 45, rpe: null }, // the plank: seconds, no weight, no reps
      ]));

      // History shows it
      await btn(page, lt.live.doneHistory).click();
      await expect(page.getByText(ROUTINE).first()).toBeVisible({ timeout: 15_000 });
      await shot(page, 'istorija', scheme);
    } finally {
      await context.close();
    }
  });
}

async function openSignedIn(browser: Browser, u: (typeof users)[number], options: { serviceWorkers?: 'block' | 'allow' } = {}) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, ...options });
  const page = await context.newPage();
  await signIn(page, u);
  return { context, page };
}

test('closed and opened again mid-workout: the numbers and ticks are still there and the workout can be carried on', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await openSignedIn(browser, u);
  try {
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.weightLabel, '82,5');
    await typeNumber(s1, lt.workout.repsLabel, '4');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await page.reload(); // the app opens on the workout screen again, with the workout in it
    await expect(tickBox(setRow(card(page, BENCH_NAME), '1'), '1')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
    await tab(page, lt.tabs.today);
    await expect(btn(page, lt.live.resume)).toBeVisible();
    await expect(btn(page, lt.live.startEmpty)).toHaveCount(0); // a second workout cannot be started
    await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toHaveCount(0);
    await expect(page.getByText(lt.trial.cardBody)).toHaveCount(0);
    await btn(page, lt.live.resume).click();
    const again = setRow(card(page, BENCH_NAME), '1');
    await expect(tickBox(again, '1')).toHaveAttribute('aria-checked', 'true');
    await expect(again.getByLabel(lt.workout.weightLabel, { exact: true })).toHaveValue('82,5');
    await expect(again.getByLabel(lt.workout.repsLabel, { exact: true })).toHaveValue('4');
    // and it still works: another set can be ticked
    const s2 = setRow(card(page, BENCH_NAME), '2');
    await typeNumber(s2, lt.workout.repsLabel, '3');
    await tickBox(s2, '2').click();
    await expect(tickBox(s2, '2')).toHaveAttribute('aria-checked', 'true');
  } finally {
    await context.close();
  }
});

test('fast weight entry and an immediate tick: the typed number is in the record', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await openSignedIn(browser, u);
  try {
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '6');
    await typeNumber(s1, lt.workout.weightLabel, '101,25');
    await tickBox(s1, '1').click(); // straight after typing, no wait
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click(); // and "finish" right after the tick
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    // the same screen offers the text of the workout (L10); where the clipboard does not work it is shown on screen
    await btn(page, lt.workoutText.copy).click();
    await expect(page.getByText(/101,25 × 6/).or(page.getByText('✓ ' + lt.workoutText.copied))).toBeVisible();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 15_000 }).toBe(1);
    const sets = (await admin.from('train_sets').select('weight_kg,reps').eq('user_id', u.id).is('deleted_at', null)).data ?? [];
    expect(sets.map((s) => [Number(s.weight_kg), s.reps])).toEqual([[101.25, 6]]);
  } finally {
    await context.close();
  }
});

test('finished with no connection: it waits on the phone and is sent exactly once when the connection returns', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  // The "no connection" here is `page.route(...abort)`. Playwright's routes do not see requests of a page that the service worker has just
  // taken over (it does so about a second after the first load, and later on a slow machine): the save then went through to the server,
  // the phone's copy was removed as it should be, and the test waited for an unsent list that rightly never came (about 1 run in 10-20).
  // This test is about the phone's copy, not about offline start, so no service worker is allowed here.
  const { context, page } = await openSignedIn(browser, u, { serviceWorkers: 'block' });
  try {
    await startRoutine(page);
    await page.route('**/rest/v1/rpc/train_save_workout', (route) => route.abort('connectionreset'));
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '5');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await btn(page, lt.live.doneToday).click();
    await expect(page).toHaveURL(/\/train$/); // the tab has really changed before the reload (otherwise the reload lands on the workout tab)
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
    expect(await serverWorkouts(u)).toHaveLength(0);
    // reload: still on the phone
    await page.reload();
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/rest/v1/rpc/train_save_workout');
    // the app may send by itself the moment the route is gone: then there is no button, and the result is the same
    await btn(page, lt.work.sendNow).click({ timeout: 3000 }).catch(() => undefined);
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 20_000 }).toBe(1);
    await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0, { timeout: 20_000 });
    await page.waitForTimeout(3000);
    expect(await serverWorkouts(u)).toHaveLength(1);
  } finally {
    await context.close();
  }
});

test('a workout still on the phone is "last time" for the next one, even offline, before the server has it', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  // This test needs the service worker (the app is opened offline from it), so it must have settled BEFORE the abort route is set:
  // a route set while the service worker is still taking over the page can let the request through.
  const { context, page } = await openSignedIn(browser, u, { serviceWorkers: 'allow' });
  try {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);
    await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible({ timeout: 15_000 });
    await page.route('**/rest/v1/rpc/train_save_workout', (route) => route.abort('connectionreset'));
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.weightLabel, '70');
    await typeNumber(s1, lt.workout.repsLabel, '7');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await btn(page, lt.live.doneToday).click();
    expect(await serverWorkouts(u)).toHaveLength(0); // proof that the save really was cut off: the server does not have it
    // no connection at all from now on: the numbers come from the phone (the app is already kept for offline use)
    await page.waitForTimeout(1500); // the copies of the routine list and the last numbers are written just after they are shown
    await context.setOffline(true);
    await page.reload();
    await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible({ timeout: 20_000 });
    await startRoutine(page);
    await expect(setRow(card(page, BENCH_NAME), '1').getByText(lt.live.lastTimeSet('70 kg × 7'))).toBeVisible({ timeout: 15_000 });
    await expect(card(page, BENCH_NAME).getByText(lt.live.lastTimeSet('65 kg × 6 · RPE 9'))).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('add and remove an exercise and a set, set type, note and pain; removing an exercise with ticked sets asks first', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const { context, page } = await openSignedIn(browser, u);
  try {
    await btn(page, lt.live.startEmpty).click();
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    await btn(page, lt.live.addExercise).click();
    await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill('plank');
    await expect(btn(page, PLANK_NAME)).toBeVisible({ timeout: 15_000 });
    await btn(page, PLANK_NAME).click();
    const plank = card(page, PLANK_NAME);
    await expect(plank).toBeVisible();
    await btn(page, lt.live.addSetLabel(PLANK_NAME)).click();
    await expect(setRow(plank, '2')).toBeVisible();
    // set 2: change the type to warm-up, then remove it
    await setRow(plank, '2').getByRole('button', { name: new RegExp(`^${lt.workout.setLabel} 2, .*${lt.workout.typeChange}$`) }).click();
    await page.getByRole('button', { name: lt.setTypes.warmup, exact: true }).click();
    await expect(setRow(plank, 'A')).toBeVisible();
    await setRow(plank, 'A').getByRole('button', { name: new RegExp(`${lt.workout.typeChange}$`) }).click();
    await btn(page, lt.live.removeSet).click();
    await expect(setRow(plank, 'A')).toHaveCount(0);
    // note and pain
    await btn(page, `${lt.live.exerciseMenu}: ${PLANK_NAME}`).click();
    await btn(page, lt.live.painToggle).click();
    await expect(page.getByText(lt.live.painOn)).toBeVisible();
    await btn(page, `${lt.live.exerciseMenu}: ${PLANK_NAME}`).click();
    await btn(page, lt.workout.menuNote).click();
    await page.getByLabel(`${lt.live.exerciseNoteLabel}: ${PLANK_NAME}`, { exact: true }).fill('Be skausmo');
    // tick the one set, then removing the exercise asks first
    const p1 = setRow(plank, '1');
    await typeNumber(p1, lt.live.durationLabel, '30', lt.live.durationSelect);
    await tickBox(p1, '1').click();
    await expect(tickBox(p1, '1')).toHaveAttribute('aria-checked', 'true');
    await btn(page, `${lt.live.exerciseMenu}: ${PLANK_NAME}`).click();
    await btn(page, lt.live.removeExercise).click();
    await expect(page.getByText(lt.live.removeExerciseBody(1))).toBeVisible();
    await btn(page, lt.live.removeExerciseNo).click();
    await expect(plank).toBeVisible();
    await btn(page, `${lt.live.exerciseMenu}: ${PLANK_NAME}`).click();
    await btn(page, lt.live.removeExercise).click();
    await btn(page, lt.live.removeExerciseYes).click();
    await expect(plank).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('cancelling: a workout with ticked sets can be restored; one without is simply gone', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await openSignedIn(browser, u);
  try {
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '9');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await btn(page, lt.live.cancel).click();
    await expect(page.getByText(lt.live.cancelBody(1))).toBeVisible();
    await btn(page, lt.live.cancelYes).click();
    await tab(page, lt.tabs.today);
    await expect(page.getByRole('heading', { name: lt.live.cancelledTitle }).first()).toBeVisible(); // the workout screen (kept open behind) lists it too
    await page.getByRole('button', { name: /^Atkurti treniruotę/ }).first().click();
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    await expect(tickBox(setRow(card(page, BENCH_NAME), '1'), '1')).toHaveAttribute('aria-checked', 'true');
    expect(await serverWorkouts(u)).toHaveLength(0);
  } finally {
    await context.close();
  }
});

test('the server refuses the session in the middle of a workout: recording goes on, and signing in sends it', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await openSignedIn(browser, u);
  try {
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '8');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('train.auth.session')!);
      localStorage.setItem('train.auth.session', JSON.stringify({ ...s, access_token: 'x', refresh_token: 'not-a-token', expires_at: 1 }));
    });
    await page.reload();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('train.auth.session')), { timeout: 20_000 }).toBeNull();
    // the workout is still there, on the workout screen the reload opened
    // the set is still ticked and another can be recorded
    await expect(tickBox(setRow(card(page, BENCH_NAME), '1'), '1')).toHaveAttribute('aria-checked', 'true');
    const s2 = setRow(card(page, BENCH_NAME), '2');
    await typeNumber(s2, lt.workout.repsLabel, '7');
    await tickBox(s2, '2').click();
    await expect(tickBox(s2, '2')).toHaveAttribute('aria-checked', 'true');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    expect(await serverWorkouts(u)).toHaveLength(0);
    // sign in again: it is sent
    await btn(page, lt.auth.reloginButton).first().click();
    await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
    await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 20_000 }).toBe(1);
  } finally {
    await context.close();
  }
});

test('phone storage that does not work: starting is refused and says why; nothing is started', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    // the workout database stops answering (opening it fails)
    await page.evaluate(() => {
      const real = indexedDB.open.bind(indexedDB);
      indexedDB.open = ((name: string, version?: number) => {
        if (name === 'train-workouts') throw new Error('storage failed');
        return real(name, version);
      }) as typeof indexedDB.open;
    });
    await btn(page, lt.live.startEmpty).click();
    await expectNotice(page.getByText(lt.live.startBlockedTitle), 'error', tokens.light, 15_000);
    await expect(page.getByText(lt.live.startFailed)).toBeVisible();
    await expect(page).not.toHaveURL(/treniruote$/);
    await shot(page, 'saugykla-neveikia', 'light');
  } finally {
    await context.close();
  }
});

test('forgot to finish: after a 30 minute gap, finishing offers the last ticked set\'s time as the end', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await page.clock.install({ time: new Date() });
    await signIn(page, u);
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '5');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await page.clock.fastForward('45:00'); // 45 minutes later the owner remembers to finish
    await btn(page, lt.live.finish).click();
    await expect(page.getByText(lt.live.endGap(30))).toBeVisible();
    await shot(page, 'pabaigos-laikas', 'light');
    await btn(page, lt.live.finishConfirm).click(); // the suggested end (the last set) is chosen by default
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 15_000 }).toBe(1);
    const [w] = await serverWorkouts(u);
    const minutes = (Date.parse(w.ended_at as string) - Date.parse(w.started_at as string)) / 60_000;
    expect(minutes).toBeLessThan(10); // not 45+: the end is the time of the last ticked set
  } finally {
    await context.close();
  }
});

test('the first workout asks the browser to keep the data, and says so when it refuses', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await page.addInitScript(() => {
      (window as unknown as { persistCalls: number }).persistCalls = 0;
      Object.defineProperty(navigator, 'storage', {
        value: { persist: async () => { (window as unknown as { persistCalls: number }).persistCalls++; return false; }, persisted: async () => false, estimate: async () => ({}) },
        configurable: true,
      });
    });
    await signIn(page, u);
    await btn(page, lt.live.startEmpty).click();
    await expect(btn(page, lt.live.finish)).toBeVisible();
    await expectNotice(page.getByText(lt.live.persistDenied), 'unclear', tokens.light);
    expect(await page.evaluate(() => (window as unknown as { persistCalls: number }).persistCalls)).toBe(1);
  } finally {
    await context.close();
  }
});

test('the previous numbers cannot be fetched: it says so and recording still works', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  await seedLast(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await page.route('**/rest/v1/rpc/train_last_sets', (route) => route.abort('connectionreset'));
    await signIn(page, u);
    await startRoutine(page);
    await expect(card(page, BENCH_NAME).getByText(lt.live.lastMissing)).toBeVisible({ timeout: 20_000 });
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.weightLabel, '50');
    await typeNumber(s1, lt.workout.repsLabel, '10');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 15_000 }).toBe(1);
  } finally {
    await context.close();
  }
});

test('a ticked set whose reps field is emptied with Backspace and left gets the number back that it had before editing (also seconds)', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await openSignedIn(browser, u);
  try {
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '12');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    const reps = s1.getByLabel(lt.workout.repsLabel, { exact: true });
    await reps.click(); // the second touch: the keyboard
    await page.waitForTimeout(300); // the browser selects the whole number on focus
    await reps.press('ArrowRight'); // put the caret after the 2, deselecting
    await reps.press('Backspace');
    await expect(reps).toHaveValue('1');
    await reps.press('Backspace');
    await expect(reps).toHaveValue('');
    await reps.press('Tab'); // leave the field empty
    await expect(reps).toHaveValue('12');
    // the same with seconds
    const p1 = setRow(card(page, PLANK_NAME), '1');
    await typeNumber(p1, lt.live.durationLabel, '45', lt.live.durationSelect);
    await tickBox(p1, '1').click();
    await expect(tickBox(p1, '1')).toHaveAttribute('aria-checked', 'true');
    const sec = p1.getByLabel(lt.live.durationLabel, { exact: true });
    await sec.click();
    await page.waitForTimeout(300);
    await sec.press('ArrowRight');
    await sec.press('Backspace');
    await sec.press('Backspace');
    await expect(sec).toHaveValue('');
    await sec.press('Tab');
    await expect(sec).toHaveValue('45');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 15_000 }).toBe(1);
    const sets = (await admin.from('train_sets').select('reps,duration_s').eq('user_id', u.id).is('deleted_at', null)).data ?? [];
    expect(sets.map((s) => [s.reps, s.duration_s]).sort()).toEqual([[12, null], [null, 45]].sort());
  } finally {
    await context.close();
  }
});

test('the note and the overall RPE written on the finish screen stay when going back and after a reload', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await openSignedIn(browser, u);
  try {
    await startRoutine(page);
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '5');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    await btn(page, lt.live.finish).click();
    await page.getByRole('button', { name: `${lt.live.rpeValue} 7`, exact: true }).click();
    await page.getByLabel(lt.live.note, { exact: true }).fill('Sunkus rytas');
    await btn(page, lt.live.finishBack).click();
    await btn(page, lt.live.finish).click();
    await expect(page.getByRole('button', { name: `${lt.live.rpeValue} 7`, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel(lt.live.note, { exact: true })).toHaveValue('Sunkus rytas');
    // closing the app on the finish screen
    await page.waitForTimeout(500);
    await page.reload();
    await expect(tickBox(setRow(card(page, BENCH_NAME), '1'), '1')).toBeVisible({ timeout: 15_000 });
    await btn(page, lt.live.finish).click();
    await expect(page.getByRole('button', { name: `${lt.live.rpeValue} 7`, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel(lt.live.note, { exact: true })).toHaveValue('Sunkus rytas');
    await btn(page, lt.live.finishConfirm).click();
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 15_000 }).toBe(1);
    expect((await serverWorkouts(u))[0]).toMatchObject({ session_rpe: 7, note: 'Sunkus rytas' });
  } finally {
    await context.close();
  }
});

test('body-weight exercises say "Papildomas svoris, kg"', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const { context, page } = await openSignedIn(browser, u);
  try {
    await btn(page, lt.live.startEmpty).first().click();
    await btn(page, lt.live.addExercise).click();
    await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill('Hanging Leg');
    await btn(page, 'Kojų kėlimas kabant').click();
    const c = card(page, 'Kojų kėlimas kabant');
    await expect(c.getByText(lt.live.weightExtra, { exact: true })).toBeVisible();
    await expect(setRow(c, '1').getByLabel(lt.live.weightExtra, { exact: true })).toBeVisible();
    await expect(c.getByText(lt.workout.weightKg, { exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
