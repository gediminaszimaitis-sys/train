import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

// TR-1.4 PR 7: what the removed sketch tests (e2e/screens, e2e/workout) checked, now on the real screens: every screen at 360 px
// in both themes, the bottom navigation, one set on one row, the − / + bar. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const ROUTINE = 'Stūmimo diena';
let BENCH_NAME = '';
const users: { id: string; email: string; owner: SupabaseClient }[] = [];

const screens = [
  { path: '/train', tab: lt.tabs.today, title: lt.screens.today.title, file: 'siandien' },
  { path: '/train/treniruote', tab: lt.tabs.workout, title: lt.screens.workout.title, file: 'treniruote' },
  { path: '/train/istorija', tab: lt.tabs.history, title: lt.screens.history.title, file: 'istorija' },
  { path: '/train/pazanga', tab: lt.tabs.progress, title: lt.screens.progress.title, file: 'pazanga' },
  { path: '/train/nustatymai', tab: lt.tabs.settings, title: lt.screens.settings.title, file: 'nustatymai' },
] as const;

async function makeUser() {
  const email = `maketas-${randomUUID().slice(0, 8)}@example.test`;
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

async function seedRoutine(u: (typeof users)[number]) {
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

async function signIn(page: Page, u: (typeof users)[number]) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true })).toBeVisible({ timeout: 15_000 });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`every screen at 360 px, signed in, no sideways scroll, all tabs reachable (${scheme})`, async ({ browser }) => {
    test.setTimeout(90_000);
    const u = await makeUser();
    await seedRoutine(u);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    try {
      await signIn(page, u);
      for (const s of screens) {
        await page.getByRole('tab', { name: s.tab }).click();
        await expect(page.getByRole('heading', { name: s.title, exact: true })).toBeVisible();
        const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        expect(widths.client).toBe(360);
        expect(widths.scroll).toBeLessThanOrEqual(360);
        for (const t of screens) {
          const tab = page.getByRole('tab', { name: t.tab });
          await expect(tab).toBeVisible();
          const box = await tab.boundingBox();
          expect(box!.height).toBeGreaterThanOrEqual(44);
          expect(box!.width).toBeGreaterThanOrEqual(44);
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(360);
          const truncated = await tab.getByText(t.tab, { exact: true }).evaluate((el) => el.scrollWidth > el.clientWidth);
          expect(truncated, `tab label "${t.tab}" is truncated`).toBe(false);
        }
        await page.waitForTimeout(400); // let lists and cached copies settle before measuring
        await assertFits(page, 44);
        await page.screenshot({ path: `${SHOT_DIR}/tr-1.4-ekranas-${s.file}-${scheme}.png`, fullPage: true });
      }
    } finally {
      await context.close();
    }
  });
}

/** Starts the routine and returns the first bench set's row. */
async function openFirstSet(page: Page): Promise<{ row: Locator; weight: Locator; reps: Locator; tick: Locator }> {
  await page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true }).click();
  const card = page.getByRole('group', { name: BENCH_NAME, exact: true });
  await expect(card).toBeVisible();
  const row = card.getByRole('group', { name: `${lt.workout.setLabel} 1`, exact: true });
  return {
    row,
    weight: row.getByLabel(lt.workout.weightLabel, { exact: true }),
    reps: row.getByLabel(lt.workout.repsLabel, { exact: true }),
    tick: row.getByRole('checkbox', { name: `${lt.workout.setLabel} 1`, exact: true }),
  };
}

test('one set is one row at 360 px: 101,25 kg × 12, RPE 9,5', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    const { row, weight, reps, tick } = await openFirstSet(page);
    await row.getByRole('button', { name: `${lt.workout.weightLabel}: ${lt.workout.selectField}`, exact: true }).click();
    await weight.fill('101,25');
    await row.getByRole('button', { name: `${lt.workout.repsLabel}: ${lt.workout.selectField}`, exact: true }).click();
    await reps.fill('12');
    await tick.click();
    await expect(tick).toHaveAttribute('aria-checked', 'true');
    await row.getByRole('group', { name: lt.workout.rpePrompt }).getByRole('button', { name: 'RPE 9,5', exact: true }).click();
    await expect(row.getByRole('button', { name: 'RPE 9,5', exact: true })).toBeVisible();
    await expect(weight).toHaveValue('101,25');

    const parts = [row.getByRole('button', { name: new RegExp(lt.workout.typeChange) }), weight, reps, row.getByRole('button', { name: 'RPE 9,5', exact: true }), tick];
    const boxes = [];
    for (const p of parts) {
      const b = await p.boundingBox();
      expect(b).not.toBeNull();
      boxes.push(b!);
    }
    // All in one row, left to right, inside the 360 px screen, each at least 48 px high; buttons at least 48 px wide.
    for (const b of boxes) {
      expect(Math.abs(b.y - boxes[0].y)).toBeLessThanOrEqual(1);
      expect(b.height).toBeGreaterThanOrEqual(47.5);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(360);
    }
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 0.5);
    for (const i of [0, 3, 4]) expect(boxes[i].width).toBeGreaterThanOrEqual(47.5);
    await expect(row.getByText(lt.units.kg, { exact: true })).toBeVisible();
    await expect(row.getByText('×', { exact: true })).toBeVisible();
    for (const input of [weight, reps]) {
      expect(await input.evaluate((el) => (el as HTMLInputElement).scrollWidth <= (el as HTMLInputElement).clientWidth)).toBe(true);
    }
    await assertFits(page, 44);
  } finally {
    await context.close();
  }
});

test('the − / + bar opens on the first touch without the keyboard; the second touch opens the keyboard', async ({ browser }) => {
  test.setTimeout(90_000);
  const u = await makeUser();
  await seedRoutine(u);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page, u);
    const { row, weight } = await openFirstSet(page);
    const plus = page.getByRole('button', { name: lt.workout.weightPlus, exact: true });
    await expect(plus).toHaveCount(0);
    await row.getByRole('button', { name: `${lt.workout.weightLabel}: ${lt.workout.selectField}`, exact: true }).click();
    await expect(plus).toBeVisible();
    expect(await weight.evaluate((el) => document.activeElement === el)).toBe(false); // first touch: no keyboard
    await plus.click();
    await expect(weight).toHaveValue(/^\d+(,\d+)?$/);
    expect((await weight.inputValue()).length).toBeGreaterThan(0);
    await weight.click(); // second touch, on the input itself
    expect(await weight.evaluate((el) => document.activeElement === el)).toBe(true);
    await assertFits(page, 44);
  } finally {
    await context.close();
  }
});

// Backup reminder (TR-1.4 PR 7): shown when no copy was saved from this phone for over 7 days, or never.
test.describe('backup reminder on Today', () => {
  const reminder = (page: Page) => page.getByText('⚠ ' + lt.backupReminder.title, { exact: true });

  test('shown when never saved; "Vėliau" hides it; it stays hidden after a reload', async ({ browser }) => {
    test.setTimeout(90_000);
    const u = await makeUser();
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    try {
      await signIn(page, u);
      await expect(reminder(page)).toBeVisible();
      await expect(page.getByText(lt.backupReminder.never)).toBeVisible();
      await assertFits(page, 44);
      await page.screenshot({ path: `${SHOT_DIR}/tr-1.4-kopijos-priminimas.png`, fullPage: true });
      await page.getByRole('button', { name: lt.backupReminder.later, exact: true }).click();
      await expect(reminder(page)).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true })).toBeVisible({ timeout: 15_000 });
      await expect(reminder(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('a copy 8 days old shows the number of days; a copy from yesterday shows nothing; the button opens Settings', async ({ browser }) => {
    test.setTimeout(90_000);
    const u = await makeUser();
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    try {
      await signIn(page, u);
      const set = async (daysAgo: number) => {
        await page.evaluate((d) => localStorage.setItem('train.backup.v1', JSON.stringify({ lastSavedAt: new Date(Date.now() - d * 86_400_000).toISOString(), snoozedUntil: null })), daysAgo);
        await page.reload();
        await expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true })).toBeVisible({ timeout: 15_000 });
      };
      await set(1);
      await expect(reminder(page)).toHaveCount(0);
      await set(8);
      await expect(page.getByText(lt.backupReminder.old(8))).toBeVisible();
      await page.getByRole('button', { name: lt.backupReminder.open, exact: true }).click();
      await expect(page.getByRole('heading', { name: lt.screens.settings.title, exact: true })).toBeVisible();
      await expect(page.getByText(lt.hevy.backupTitle, { exact: true }).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
