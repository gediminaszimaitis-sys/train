import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';

// TR-1.7 measurement (not a test of behaviour): does a list of about 900 exercises slow down the home screen, the workout screen
// and the exercise picker? Runs only with TRAIN_MEASURE=1 (`npm run measure:catalogue`), against the local database that has
// both catalogue migrations. "62" runs hide the catalogue exercises from the answers of the server, so both lists are compared
// in the same build, the same browser and the same phone-like CPU slowdown. Fictional user only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const RUNS = 5;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

test.skip(!process.env.TRAIN_MEASURE, 'measurement only: set TRAIN_MEASURE=1');

type Run = { signIn: number; workoutScreen: number; pickerOpen: number; typeMedian: number; typeWorst: number; buttons: number; nodes: number };
async function measure(page: Page, sliceTo62: boolean, cpu: number, ours: Set<string>, email: string): Promise<Run> {
  const cdp = await page.context().newCDPSession(page);
  if (sliceTo62) {
    await page.route('**/rest/v1/train_exercises*', async (route) => {
      const res = await route.fetch();
      const rows = (await res.json()) as { id: string }[];
      await route.fulfill({ response: res, json: rows.filter((r) => ours.has(r.id)) });
    });
    await page.route('**/rest/v1/train_exercise_aliases*', async (route) => {
      const res = await route.fetch();
      const rows = (await res.json()) as { exercise_id: string }[];
      await route.fulfill({ response: res, json: rows.filter((r) => ours.has(r.exercise_id)) });
    });
  }
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const t0 = Date.now();
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true }).first()).toBeVisible({ timeout: 60_000 });
  const signIn = Date.now() - t0;

  const t1 = Date.now();
  await page.getByRole('button', { name: lt.live.startEmpty, exact: true }).first().click();
  await expect(page).toHaveURL(/\/train\/treniruote$/);
  await expect(page.getByRole('button', { name: lt.live.addExercise, exact: true })).toBeVisible({ timeout: 60_000 });
  const workoutScreen = Date.now() - t1;

  const t2 = Date.now();
  await page.getByRole('button', { name: lt.live.addExercise, exact: true }).click();
  const search = page.getByLabel(lt.workout.pickerSearch, { exact: true });
  await expect(search).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: lt.workout.pickerBack, exact: true })).toBeVisible();
  await page.waitForFunction(() => document.querySelectorAll('[role=button]').length > 20, null, { timeout: 60_000 });
  const pickerOpen = Date.now() - t2;
  await page.waitForTimeout(500);

  // typing one letter: input event until the list is painted (two frames)
  const typed = await page.evaluate(async () => {
    const input = document.querySelector('input[aria-label="Ieškoti pratimo"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const times: number[] = [];
    for (const text of ['h', 'ha', 'han', 'hant', 'hante', 'han', 'ha', 'h', '']) {
      const t = performance.now();
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      times.push(performance.now() - t);
    }
    return times;
  });
  const items = await page.evaluate(() => document.querySelectorAll('[role=button]').length);
  const nodes = await page.evaluate(() => document.querySelectorAll('*').length);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  return { signIn, workoutScreen, pickerOpen, typeMedian: Math.round(median(typed)), typeWorst: Math.round(Math.max(...typed)), buttons: items, nodes };
}

test('measure: 62 exercises against all of the catalogue, on a phone-like slow CPU', async ({ browser }) => {
  test.setTimeout(900_000);
  const email = `matavimas-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  try {
    const ours = new Set(((await admin.from('train_exercises').select('id').eq('name_review', 'reviewed').is('user_id', null)).data ?? []).map((r) => r.id));
    const all = (await admin.from('train_exercises').select('id', { count: 'exact', head: true }).is('user_id', null)).count;
    console.log(JSON.stringify({ shared: all, owners: ours.size }));

    // size and read time of the copy the phone keeps (names + other names), the way loadExerciseNames reads it
    const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
    const readNames = async () => {
      const t = Date.now();
      const ex = (await owner.from('train_exercises').select('id,name_lt,kind,load_kind,step_kg').order('id').range(0, 999)).data!;
      const ex2 = ex.length === 1000 ? (await owner.from('train_exercises').select('id,name_lt,kind,load_kind,step_kg').order('id').range(1000, 1999)).data! : [];
      const al = (await owner.from('train_exercise_aliases').select('exercise_id,external_name').is('deleted_at', null).order('id').range(0, 999)).data!;
      const rows = [...ex, ...ex2];
      return { ms: Date.now() - t, exercises: rows.length, aliases: al.length, bytes: JSON.stringify({ rows, al }).length };
    };
    await readNames();
    console.log('names read', JSON.stringify(await readNames()));

    for (const cpu of [1, 4]) {
      for (const sliced of [true, false]) {
        const runs: Run[] = [];
        for (let i = 0; i < RUNS; i++) {
          const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
          const page = await context.newPage();
          runs.push(await measure(page, sliced, cpu, ours, email));
          await context.close();
        }
        const pick = (k: keyof Run) => median(runs.map((r) => r[k]));
        console.log(`RESULT cpu x${cpu} ${sliced ? '62 exercises ' : 'all exercises'} ` + JSON.stringify({
          signInMs: pick('signIn'), workoutScreenMs: pick('workoutScreen'), pickerOpenMs: pick('pickerOpen'),
          typeMedianMs: pick('typeMedian'), typeWorstMs: pick('typeWorst'), buttons: runs[0].buttons, domNodes: runs[0].nodes,
        }));
      }
    }
  } finally {
    await admin.auth.admin.deleteUser(data.user!.id);
  }
});
