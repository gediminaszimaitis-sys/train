import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, expectNotice, noTextOverflow, SHOT_DIR, textContrastProblems } from '../e2e/helpers';

// TR-UI.1 PR 1: the design base (the same as in EAT). /train/dizainas in both themes at 360 px, and the rule that slow fonts never move
// a set under the finger. Fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const ROUTINE = 'Stūmimo diena';
let BENCH_NAME = '';
const users: { id: string; email: string; owner: SupabaseClient }[] = [];

async function makeUser() {
  const email = `ui1-${randomUUID().slice(0, 8)}@example.test`;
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

async function login(page: Page, email: string) {
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
}

for (const scheme of ['light', 'dark'] as const) {
  test(`/train/dizainas at 360 px (${scheme}): nothing overflows, every text is readable, targets are big enough, messages carry their sign`, async ({ browser }) => {
    test.setTimeout(90_000);
    const u = await makeUser();
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    await page.goto('/train');
    await login(page, u.email);
    await expect(page.getByRole('tab', { name: lt.tabs.history })).toBeVisible({ timeout: 20_000 }); // signed in (the session is kept for the next address)
    await page.goto('/train/dizainas');
    await expect(page.getByRole('heading', { name: lt.design.title, level: 1 })).toBeVisible({ timeout: 20_000 });
    expect(await noTextOverflow(page), 'text outside its box').toEqual([]);
    expect(await textContrastProblems(page, 4.5), 'unreadable text').toEqual([]);
    await assertFits(page, 44);
    // the messages: sign (icon) + tone colour + the words, never a typed sign
    const t = tokens[scheme];
    await expectNotice(page.getByText(lt.design.noticeError, { exact: true }), 'error', t);
    await expectNotice(page.getByText(lt.design.noticeUnclear, { exact: true }), 'unclear', t);
    await expectNotice(page.getByText(lt.design.noticeText, { exact: true }), 'text', t);
    // no pair fails
    await expect(page.getByText(lt.design.fail, { exact: true })).toHaveCount(0);
    await page.screenshot({ path: `${SHOT_DIR}/tr-ui1-dizainas-${scheme}.png`, fullPage: true });
    await context.close();
  });
}

/**
 * Holds the fonts of the new design (Inter, Space Grotesk, JetBrains Mono) until `release()` is called. The old tab-bar icon font (Ionicons) is NOT held:
 * its late arrival makes the tab bar grow and is a known shift that goes away with TR-UI.1 PR 3 (the tab bar gets the svg icons).
 */
async function holdFonts(context: BrowserContext): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await context.route(/(Inter_|SpaceGrotesk_|JetBrainsMono_)[^/]*\.ttf(\?|$)/, async (route) => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  return release;
}

test('slow fonts: the app starts with the system font, the early tick stays where it is, and the fonts arriving later change nothing', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const { error } = await u.owner.rpc('train_save_routine', {
    p: {
      change_id: randomUUID(), base_revision: null,
      routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, position: 0, sets: 2, superset_group: null, note: null }],
    },
  });
  expect(error).toBeNull();
  // the owner's last numbers exist, so a tick is made at once (as in the early-tick tests)
  const last = await u.owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Praėjusi', status: 'done', started_at: '2026-04-01T14:00:00Z', ended_at: '2026-04-01T15:00:00Z', session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, pain: false, sets: [{ id: randomUUID(), set_type: 'normal', weight_kg: 60, reps: 8, rpe: 8, completed_at: '2026-04-01T14:10:00Z' }] }],
      cardio: [],
    },
  });
  expect(last.error).toBeNull();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const release = await holdFonts(context);
  try {
    const page = await context.newPage();
    await page.goto('/train');
    // before the give-up (4 s) nothing of the app is shown: a plain screen, then the loading note; never a half-styled app
    await expect(page.getByRole('textbox', { name: lt.auth.email, exact: true })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: lt.auth.email, exact: true })).toBeVisible({ timeout: 15_000 }); // after the give-up: system font
    await login(page, u.email);
    await page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true }).click();
    const card = page.getByRole('group', { name: BENCH_NAME, exact: true });
    await expect(card).toBeVisible({ timeout: 15_000 });
    const box = card.getByRole('checkbox', { name: `${lt.workout.setLabel} 1`, exact: true });
    await box.click(); // an early tick: the fonts have not arrived
    await expect(box).toHaveAttribute('aria-checked', 'true');
    await page.waitForTimeout(3000); // what the tick itself brings (the rest timer, the numbers read from the server) has settled; only the fonts are still to come
    // the family of the words in the card (the exercise name), not of the box around them
    const family = () => card.getByText(BENCH_NAME, { exact: true }).first().evaluate((el) => getComputedStyle(el).fontFamily);
    const before = { y: (await box.boundingBox())!.y, family: await family(), height: (await card.boundingBox())!.height };
    expect(before.family).not.toMatch(/Inter|Space Grotesk|JetBrains/); // the system font is in use
    release(); // the fonts arrive now
    await page.waitForTimeout(2500);
    await expect(box).toHaveAttribute('aria-checked', 'true'); // the tick is still there
    const after = { y: (await box.boundingBox())!.y, family: await family(), height: (await card.boundingBox())!.height };
    expect(after).toEqual(before); // nothing moved, nothing restyled (the family stays the system one)
    await assertFits(page, 48);
  } finally {
    release();
    await context.close();
  }
});
