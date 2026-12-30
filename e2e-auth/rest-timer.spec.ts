import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR, expectNotice } from '../e2e/helpers';
import { diag, trackLoads, type Loads } from './diag';

// TR-1.4 PR 5: rest timer, sound and screen wake lock on the real workout screen. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const PLANK = uuidV5('exercise:Plank', SEED);
const ROUTINE = 'Stūmimo diena';
let BENCH_NAME = '';
const users: { id: string; email: string; owner: SupabaseClient }[] = [];
type U = (typeof users)[number];

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const setRow = (c: Locator, badge: string) => c.getByRole('group', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const tickBox = (row: Locator, badge: string) => row.getByRole('checkbox', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const timer = (page: Page) => page.getByRole('timer').first();
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-1.4-laikmatis-${name}-${scheme}.png`, fullPage: true });

/** Counts the beeps (oscillators) and wake-lock requests/releases; `breakSound` / `breakLock` make the phone refuse. */
const STUBS = `
  window.__beeps = 0; window.__locks = 0; window.__released = 0;
  const Ctx = function () {
    if (window.__breakSound) throw new Error('no audio');
    this.currentTime = 0; this.destination = {};
    this.resume = () => Promise.resolve();
    this.createGain = () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x) => x });
    this.createOscillator = () => { window.__beeps++; return { frequency: {}, connect: (x) => x, start() {}, stop() {} }; };
  };
  window.AudioContext = Ctx; window.webkitAudioContext = Ctx;
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
    request: () => {
      if (window.__breakLock) return Promise.reject(new Error('refused'));
      window.__locks++;
      return Promise.resolve({ released: false, release() { window.__released++; return Promise.resolve(); }, addEventListener() {}, removeEventListener() {} });
    },
  } });
`;
const stat = (page: Page, k: '__beeps' | '__locks' | '__released') => page.evaluate((key) => (window as unknown as Record<string, number>)[key] ?? 0, k);

async function makeUser(): Promise<U> {
  const email = `laikmatis-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const u = { id: data.user!.id, email, owner };
  users.push(u);
  return u;
}
test.beforeAll(async () => {
  const names = await admin.from('train_exercises').select('id,name_lt').eq('id', BENCH);
  BENCH_NAME = names.data![0].name_lt;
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
  await seedLast(u);
}
/** A finished workout from "last time": its numbers are the grey ones a tick copies. */
async function seedLast(u: U) {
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
async function restSetting(u: U, seconds: number) {
  const { data, error } = await u.owner.rpc('train_save_exercise_settings', {
    p: { change_id: randomUUID(), base_revision: null, settings: { exercise_id: BENCH, rep_min: null, rep_max: null, target_rpe: null, rest_s: seconds, button_step_kg: 1.25, step_kg: null } },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}

const loadsOf = new WeakMap<Page, Loads>();

async function open(browser: Browser, u: U, scheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
  await context.addInitScript(STUBS);
  const page = await context.newPage();
  loadsOf.set(page, trackLoads(page));
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible({ timeout: 15_000 });
  return { context, page };
}
async function startRoutine(page: Page) {
  await btn(page, lt.live.startRoutineLabel(ROUTINE)).click();
  await expect(page).toHaveURL(/\/train\/treniruote$/);
  await expect(card(page, BENCH_NAME)).toBeVisible();
}
const tick = async (page: Page, badge: string) => {
  const row = setRow(card(page, BENCH_NAME), badge);
  const tappedAt = Date.now();
  await tickBox(row, badge).click();
  try {
    await expect(tickBox(row, badge)).toHaveAttribute('aria-checked', 'true');
  } catch (e) {
    await diag(page, loadsOf.get(page) ?? { lastSetsAt: null, settingsAt: null, historyAt: null }, tappedAt, `tick ${badge} did not show as saved`);
    throw e;
  }
};

test('ticking a set starts 1:30 by itself; −15 s, +15 s and skip work; editing a ticked set does not restart; removing the tick stops it', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await expect(timer(page)).toHaveCount(0);
    await tick(page, '1');
    await expect(timer(page)).toBeVisible();
    await expect(timer(page)).toContainText(/1:(29|30)/);
    await btn(page, lt.workout.restAdjustDown).click();
    await expect(timer(page)).toContainText(/1:(14|15)/);
    await btn(page, lt.workout.restAdjustUp).click();
    await btn(page, lt.workout.restAdjustUp).click();
    await expect(timer(page)).toContainText(/1:(44|45)/);

    // editing the ticked set leaves the time alone
    const row = setRow(card(page, BENCH_NAME), '1');
    await row.getByRole('button', { name: `${lt.workout.repsLabel}: ${lt.workout.selectField}`, exact: true }).click();
    await row.getByLabel(lt.workout.repsLabel, { exact: true }).fill('9');
    await expect(timer(page)).toContainText(/1:(4[0-5]|3[89])/);
    await expect(timer(page)).not.toContainText('1:30');

    // removing the tick stops it
    await tickBox(row, '1').click();
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'false');
    await expect(timer(page)).toHaveCount(0);

    // skip
    await tick(page, '2');
    await expect(timer(page)).toBeVisible();
    await btn(page, lt.workout.restSkipLabel).click();
    await expect(timer(page)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the time comes from the exercise settings, and the bar stays in view and off the sets (light and dark)', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const scheme of ['light', 'dark'] as const) {
    const u = await makeUser();
    await seedRoutine(u);
    await restSetting(u, 60);
    const { context, page } = await open(browser, u, scheme);
    try {
      await startRoutine(page);
      await tick(page, '1');
      await expect(timer(page)).toContainText(/(0:5\d|1:00)/);
      await assertFits(page, 48);
      await shot(page, 'eina', scheme);
      // scroll the sets: the bar stays at the top of the window
      await page.mouse.move(180, 400);
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(300);
      const bar = await timer(page).boundingBox();
      expect(bar!.y).toBeLessThan(5);
      expect(bar!.height).toBeLessThan(90);
      // and it takes its own room: the first card starts below it
      await page.mouse.wheel(0, -2000);
      await page.waitForTimeout(300);
      const first = await card(page, BENCH_NAME).boundingBox();
      expect(first!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
    } finally {
      await context.close();
    }
  }
});

test('after a reload the remainder is still correct; closed past the end: done state and NO late sound', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await tick(page, '1');
    await page.waitForTimeout(3000);
    await page.reload();
    await expect(timer(page)).toBeVisible({ timeout: 15_000 });
    await expect(timer(page)).toContainText(/1:(2[0-6])/); // ~90 − 3 − load time: not restarted to 1:30
    // the phone was locked longer than the rest: move the end into the past
    await page.evaluate((id) => {
      const k = `train.rest.v1.${id}`;
      const r = JSON.parse(localStorage.getItem(k)!);
      r.endsAt = Date.now() - 60_000;
      r.startedAt = r.endsAt - r.totalS * 1000;
      localStorage.setItem(k, JSON.stringify(r));
    }, u.id);
    await page.reload();
    await expectNotice(page.getByText(lt.workout.restDone), 'ok', tokens.light, 15_000);
    await page.waitForTimeout(1500);
    expect(await stat(page, '__beeps')).toBe(0);
    await btn(page, lt.workout.rpeClose).click();
    await expect(timer(page)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the sound plays once when the rest ends on time, not when it is turned off in Settings', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  await restSetting(u, 15);
  const { context, page } = await open(browser, u);
  try {
    await startRoutine(page);
    await tick(page, '1');
    await expectNotice(page.getByText(lt.workout.restDone), 'ok', tokens.light, 25_000);
    await expect.poll(() => stat(page, '__beeps')).toBe(2); // one double beep
    await page.waitForTimeout(1500);
    expect(await stat(page, '__beeps')).toBe(2);

    // sound off in Settings
    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await page.getByRole('button', { name: new RegExp(`^${lt.settings.soundLabel}`) }).click();
    await page.getByRole('tab', { name: lt.tabs.workout }).click();
    await tick(page, '2');
    await expectNotice(page.getByText(lt.workout.restDone), 'ok', tokens.light, 25_000);
    await page.waitForTimeout(1500);
    expect(await stat(page, '__beeps')).toBe(2);
  } finally {
    await context.close();
  }
});

test('the screen is kept on only during a workout and not when turned off; a refusing phone never blocks a set', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  await seedRoutine(u);
  const { context, page } = await open(browser, u);
  try {
    expect(await stat(page, '__locks')).toBe(0);
    await startRoutine(page);
    await expect.poll(() => stat(page, '__locks')).toBeGreaterThan(0);
    await tick(page, '1');
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    await expect.poll(async () => (await stat(page, '__released')) >= (await stat(page, '__locks'))).toBe(true);

    // turned off: no new request
    const before = await stat(page, '__locks');
    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await page.getByRole('button', { name: new RegExp(`^${lt.settings.awakeLabel}`) }).click();
    await page.getByRole('tab', { name: lt.tabs.today }).click();
    await startRoutine(page);
    await page.waitForTimeout(1000);
    expect(await stat(page, '__locks')).toBe(before);
  } finally {
    await context.close();
  }

  // broken wake lock and broken sound: the set is still recorded
  const u2 = await makeUser();
  await seedRoutine(u2);
  const second = await open(browser, u2);
  try {
    await second.page.evaluate(() => {
      (window as unknown as Record<string, boolean>).__breakLock = true;
      (window as unknown as Record<string, boolean>).__breakSound = true;
    });
    await startRoutine(second.page);
    await tick(second.page, '1');
    await expect(timer(second.page)).toBeVisible();
    await expect(setRow(card(second.page, BENCH_NAME), '1').getByLabel(lt.workout.repsLabel, { exact: true })).toHaveValue(/\d+/);
    await expect(second.page.getByText(lt.live.statusSaved)).toBeVisible();
  } finally {
    await second.context.close();
  }
});
