import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';

import { uuidV5 } from '../src/train/domain/uuid-v5';
import { trainLt as lt } from '../src/train/i18n/lt';
import { assertFits, expectNotice, SHOT_DIR } from '../e2e/helpers';
import { lt as common } from '../src/i18n/lt';
import { tokens } from '../src/theme/tokens';
import { weekColors } from '../src/train/theme/figure-colors';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-2.1 PR 2 (T1): the exercise progress screen against LOCAL Supabase, in a real browser at 360 px, with fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const NS = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', NS);
const SQUAT = uuidV5('exercise:Squat (Barbell)', NS);
const PLANK = uuidV5('exercise:Plank', NS);
const users: string[] = [];

test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});
test.describe.configure({ mode: 'serial' });

async function newUser(label: string) {
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  const client = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
  return { id: data.user!.id, email, client };
}

const NOW = Date.now(); // read once: a run that crosses midnight UTC must not move the days between seeding and checking
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000);
const dateOf = (d: Date) => d.toISOString().slice(0, 10); // 07:00 UTC is the same day in Vilnius

type S = [type: string, weight: number | null, reps: number | null, durationS?: number];
async function save(client: SupabaseClient, name: string, daysBack: number, exercise: string, sets: S[]) {
  const started = daysAgo(daysBack);
  started.setUTCHours(7, 0, 0, 0);
  const { data, error } = await client.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name, status: 'done', started_at: started.toISOString(), ended_at: new Date(started.getTime() + 3600e3).toISOString(), session_rpe: 8, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{ id: randomUUID(), exercise_id: exercise, pain: false, sets: sets.map(([type, weight, reps, duration], i) => ({ id: randomUUID(), set_type: type, weight_kg: weight, reps, duration_s: duration ?? null, rpe: null })) }],
      cardio: [],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-2.1-${name}-${scheme}.png`, fullPage: true });
async function signIn(page: Page, email: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('tab', { name: lt.tabs.today })).toBeVisible();
}
const openProgress = (page: Page) => page.getByRole('tab', { name: lt.tabs.progress }).click();
// TR-1.10: a tap on an exercise of the list opens the exercise card (Apžvalga, Istorija, Kaip atlikti); the old "Detail" page is gone.
const L = lt.card.stats;
const openExercise = async (page: Page, search: string) => {
  await page.getByLabel(lt.progress.listLabel, { exact: true }).fill(search);
  await page.getByRole('button', { name: lt.progress.openLabel(''), exact: false }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
};
const cardTab = (page: Page, name: string) => page.getByRole('dialog').getByRole('tab', { name, exact: true });
const chartLabel = (title: string, n: number, from: number, to: number) => lt.progress.chartA11y(title, n, dateOf(daysAgo(from)), dateOf(daysAgo(to)));

let owner: Awaited<ReturnType<typeof newUser>>;
test('seed', async () => {
  owner = await newUser('pazanga');
  const c = owner.client;
  await save(c, 'Spaudimas 1', 250, BENCH, [['normal', 60, 8]]); // e1RM 76
  await save(c, 'Spaudimas 2', 120, BENCH, [['warmup', 40, 10], ['normal', 65, 6], ['drop', 50, 15]]); // 78 (the warm-up and drop set do not count)
  await save(c, 'Spaudimas 3', 60, BENCH, [['normal', 70, 5]]); // 81.7
  await save(c, 'Spaudimas 4', 30, BENCH, [['normal', 40, 14]]); // 58.7, less exact, not a record
  await save(c, 'Spaudimas 5', 10, BENCH, [['normal', 80, 10], ['normal', 100, 1], ['normal', null, 8]]); // 106.7 from 80 x 10; the heaviest is 100 x 1
  await save(c, 'Pritūpimai', 5, SQUAT, [['warmup', 60, 10]]); // only a warm-up: not in the list
  await save(c, 'Lenta', 5, PLANK, [['normal', null, null, 45], ['normal', null, null, 90]]);
});

test('the list has only exercises with counted sets; the exercise shows best and heaviest set, chart, ranges and a table', async ({ page }) => {
  await signIn(page, owner.email);
  await openProgress(page);
  await expect(page.getByText('Atnaujinta', { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible();
  await expect(page.getByText('Ilgiausia 1:30')).toBeVisible(); // the plank follows time
  await page.getByLabel(lt.progress.listLabel, { exact: true }).fill('squat');
  await expect(page.getByText(lt.progress.listNone)).toBeVisible(); // a warm-up alone is not progress
  await page.getByLabel(lt.progress.listLabel, { exact: true }).fill('');
  await assertFits(page, 44);
  await shot(page, 'sarasas', 'light');

  await openExercise(page, 'Bench Press');
  const card = page.getByRole('dialog');
  await expect(card.getByText(L.recordsTitle, { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await expect(card.getByText('80 kg × 10').first()).toBeVisible(); // the best set
  await expect(card.getByText('100 kg', { exact: true })).toBeVisible(); // the heaviest weight (100 kg × 1)
  await expect(card.getByText('106,7 kg', { exact: true })).toBeVisible(); // the best 1RM
  await expect(card.getByTestId('progress-chart').locator('svg')).toBeVisible();
  await expect(card.getByTestId('rep-row-10')).toContainText('80 kg'); // the warm-up and the drop set are not the number:
  await expect(card.getByTestId('rep-row-15')).toContainText(L.repNone); // a drop set of 15 is no 15-rep best
  await assertFits(page, 44);
  await shot(page, 'pratimas', 'light');
  await card.getByTestId('progress-chart').scrollIntoViewIfNeeded();
  await shot(page, 'grafikas', 'light');
  // the 1RM chart: one dot is less exact (14 reps), and the chart says so
  await card.getByRole('button', { name: L.kindE1rm, exact: true }).click();
  await expect(card.getByText(lt.progress.legendLow)).toBeVisible();

  // the history tab: every workout with the exercise (the list that was the table of the old page), the records marked
  await cardTab(page, lt.card.tabHistory).click();
  const row = (d: number) => card.getByTestId(`history-row-${dateOf(daysAgo(d))}`);
  for (const d of [250, 120, 60, 30, 10]) await expect(row(d)).toBeVisible();
  await expect(card.getByText(/★ rekordas/)).toHaveCount(3); // 120, 60 and 10 days ago; the first workout is the start
  await expect(row(120)).toContainText('Apšilimas'); // the warm-up and the drop set are in the history, with their words
  await expect(row(120)).toContainText('Drop');
  await assertFits(page, 44);
  await shot(page, 'istorija', 'light');

  // periods of the chart: 3 months = the last three workouts, a year and all = all five
  await cardTab(page, lt.card.tabOverview).click();
  await expect(card.getByRole('tab', { name: L.rangeAll, exact: true })).toHaveAttribute('aria-selected', 'true');
  await card.getByRole('button', { name: L.kindHeaviest, exact: true }).click();
  await card.getByRole('tab', { name: L.range3m, exact: true }).click();
  await expect(card.getByRole('img', { name: chartLabel(L.chartHeaviest, 3, 60, 10) })).toBeVisible();
  await card.getByRole('tab', { name: L.range1y, exact: true }).click();
  await expect(card.getByRole('img', { name: chartLabel(L.chartHeaviest, 5, 250, 10) })).toBeVisible();
  await card.getByRole('button', { name: lt.card.close, exact: true }).click();
  await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible();
});

test('a range with no workouts says so', async ({ browser }) => {
  const u = await newUser('pazanga-sena');
  await save(u.client, 'Sena', 300, BENCH, [['normal', 60, 8]]);
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await signIn(page, u.email);
  await openProgress(page);
  await openExercise(page, 'Bench Press');
  await cardTab(page, L.range3m).click();
  await expect(page.getByText(L.rangeEmpty)).toBeVisible({ timeout: 20_000 });
  await cardTab(page, L.rangeAll).click();
  await expect(page.getByText(lt.progress.chartOnlyOne)).toBeVisible();
});

test('no workouts at all: an empty state, no made-up numbers', async ({ page }) => {
  const u = await newUser('pazanga-tuscia');
  await signIn(page, u.email);
  await openProgress(page);
  await expect(page.getByText(lt.progress.emptyTitle)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/e1RM/)).toHaveCount(0);
});

test('no connection and no copy on the phone: it says so and offers to try again', async ({ page }) => {
  await signIn(page, owner.email);
  await page.route('**/rest/v1/**', (r) => r.abort());
  await openProgress(page);
  const offline = page.getByText(common.states.offlineTitle, { exact: true }).first();
  await expect(offline).toBeVisible({ timeout: 40_000 });
  await expectNotice(offline, 'error', tokens.light); // the error icon and colour, not only the words
  await expect(page.getByText(/e1RM \d/)).toHaveCount(0);
});

async function installOffline(browser: Browser, email: string, scheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme, serviceWorkers: 'allow' }); // the phone opens the app offline from the service worker
  const page = await context.newPage();
  await signIn(page, email);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);
  return { context, page };
}

test('without a connection the numbers come from the copy on the phone, and say so', async ({ browser }) => {
  const { context, page } = await installOffline(browser, owner.email);
  try {
    await openProgress(page);
    await expect(page.getByText('Atnaujinta', { exact: false })).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500); // the copy is written just after the answer
    await context.setOffline(true);
    await page.goto('/train');
    await openProgress(page);
    await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Rodomi telefone išsaugoti skaičiai', { exact: false })).toBeVisible();
    await openExercise(page, 'Bench Press');
    await expect(page.getByRole('dialog').getByText('100 kg', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('progress-chart').locator('svg')).toBeVisible();
    await cardTab(page, lt.card.tabHistory).click(); // the history of the exercise also comes from the phone
    await expect(page.getByRole('dialog').getByTestId(`history-row-${dateOf(daysAgo(10))}`)).toBeVisible();
  } finally {
    await context.close();
  }
});

test('dark theme: list and exercise fit 360 px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  const page = await context.newPage();
  try {
    await signIn(page, owner.email);
    await openProgress(page);
    await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible({ timeout: 20_000 });
    await assertFits(page, 44);
    await shot(page, 'sarasas', 'dark');
    await openExercise(page, 'Bench Press');
    await expect(page.getByTestId('progress-chart').locator('svg')).toBeVisible({ timeout: 20_000 });
    await assertFits(page, 44);
    await shot(page, 'pratimas', 'dark');
    await page.getByTestId('progress-chart').scrollIntoViewIfNeeded();
    await shot(page, 'grafikas', 'dark');
  } finally {
    await context.close();
  }
});

// ---- TR-2.1 PR 3 (T2): sets per muscle per week
const vilniusToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vilnius' }).format(new Date(NOW));
const mondayOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t;
};
/** A Wednesday 07:00 UTC of the week that began `weeksBack` Mondays ago (0 = this week: a minute ago instead, so it is never in the future). */
const inWeek = (weeksBack: number) => {
  if (weeksBack === 0) return -1;
  const t = mondayOf(vilniusToday());
  t.setUTCDate(t.getUTCDate() - 7 * weeksBack + 2);
  t.setUTCHours(7, 0, 0, 0);
  return Math.round((NOW - t.getTime()) / 86_400_000 * 1000) / 1000; // days back, as a fraction
};
const normal = (n: number): S[] => Array.from({ length: n }, () => ['normal', 60, 8] as S);
async function saveAt(client: SupabaseClient, name: string, daysBack: number, exercise: string, sets: S[]) {
  const started = daysBack === -1 ? new Date(Date.now() - 60_000) : new Date(NOW - daysBack * 86_400_000);
  const { data, error } = await client.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name, status: 'done', started_at: started.toISOString(), ended_at: new Date(started.getTime() + 1000).toISOString(), session_rpe: 8, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{ id: randomUUID(), exercise_id: exercise, pain: false, sets: sets.map(([type, weight, reps]) => ({ id: randomUUID(), set_type: type, weight_kg: weight, reps, duration_s: null, rpe: null })) }],
      cardio: [],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}
const openWeeks = async (page: Page) => {
  await openProgress(page);
  await btn(page, lt.progress.tabWeeks).click();
};

let weekly: Awaited<ReturnType<typeof newUser>>;
test('weeks: seed', async () => {
  weekly = await newUser('savaites');
  const c = weekly.client;
  // chest: 6 sets in each of the 4 weeks before the last full week, 2 in the last full week, 1 now
  for (const back of [5, 4, 3, 2]) await saveAt(c, `Krūtinė ${back}`, inWeek(back), BENCH, normal(6));
  await saveAt(c, 'Krūtinė 1', inWeek(1), BENCH, [...normal(2), ['warmup', 40, 10], ['normal', null, null]]); // the warm-up and the empty set do not count
  await saveAt(c, 'Krūtinė 0', inWeek(0), BENCH, normal(1));
  // an exercise of the owner's own, with no muscles
  const own = randomUUID();
  const made = await admin.from('train_exercises').insert({ id: own, user_id: weekly.id, name_lt: 'Mano išgalvotas pratimas', kind: 'strength', load_kind: 'external' });
  expect(made.error).toBeNull();
  await saveAt(c, 'Be raumenų', inWeek(0), own, normal(4));
  // an exercise whose muscle split is a guess
  const guess = await admin.from('train_exercise_muscles').select('exercise_id').eq('needs_review', true).limit(1);
  const gid = guess.data![0].exercise_id as string;
  await saveAt(c, 'Spėtas', inWeek(0), gid, normal(2));
});

test('weeks: the table says "atsilieka" in words, the current week is "iki šiol", unassigned and guessed split are marked', async ({ page }) => {
  await signIn(page, weekly.email);
  await openWeeks(page);
  const chest = page.getByLabel('Krūtinė', { exact: true }).first();
  await expect(page.getByText(lt.progress.statusLagging('2', '6'))).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(lt.progress.weekLead(4, lt.progress.shareHalf))).toBeVisible(); // one sentence on top
  await expect(page.getByText(lt.progress.weekNowNote)).toHaveCount(0); // the rest is behind "Kaip skaičiuojama?"
  const how = btn(page, lt.progress.howTitle);
  await expect(how).toHaveAttribute('aria-expanded', 'false');
  await how.click();
  await expect(how).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(lt.progress.weekNowNote)).toBeVisible();
  await expect(page.getByText(lt.progress.weekHint)).toBeVisible();
  await expect(page.getByText(lt.progress.guessedNote)).toBeVisible();
  await how.click();
  await expect(page.getByText(lt.progress.weekNowNote)).toHaveCount(0);
  // triceps helps with half a set: an average of 3 is under 4, so no judgement
  await expect(page.getByText(lt.progress.statusOk).first()).toBeVisible();
  // the cells of the chest card: 6 6 6 6 (oldest were empty) ... 2 and the current week 1
  const label = (week: number, v: string) => lt.progress.cellA11y('Krūtinė', week === 0 ? `${lt.progress.weekOf(dateOfWeek(0))}, ${lt.progress.weekNow}` : lt.progress.weekOf(dateOfWeek(week)), v);
  function dateOfWeek(back: number) {
    const t = mondayOf(vilniusToday());
    t.setUTCDate(t.getUTCDate() - 7 * back);
    return t.toISOString().slice(0, 10);
  }
  await expect(page.getByLabel(label(0, '1'))).toBeVisible();
  await expect(page.getByLabel(label(1, '2'))).toBeVisible();
  await expect(page.getByLabel(label(2, '6'))).toBeVisible();
  await expect(page.getByLabel(label(7, '0'))).toBeVisible(); // seven weeks ago: nothing, shown as 0 (a known count)
  void chest;
  await expect(page.getByText(lt.progress.unassignedTitle, { exact: true })).toBeVisible();
  await expect(page.getByLabel(lt.progress.cellA11y(lt.progress.unassignedTitle, `${lt.progress.weekOf(dateOfWeek(0))}, ${lt.progress.weekNow}`, '4'))).toBeVisible();
  await expectNotice(page.getByText(lt.progress.guessed).first(), 'unclear');
  await assertFits(page, 44);
  await shot(page, 'savaites', 'light');
});

test('weeks: nothing in the last 8 weeks says so', async ({ page }) => {
  const u = await newUser('savaites-sena');
  await saveAt(u.client, 'Sena', 300, BENCH, normal(3));
  await signIn(page, u.email);
  await openWeeks(page);
  await expect(page.getByText(lt.progress.weekEmptyTitle)).toBeVisible({ timeout: 20_000 });
});

test('weeks: without a connection the muscles and weeks come from the copy on the phone', async ({ browser }) => {
  const { context, page } = await installOffline(browser, weekly.email);
  try {
    await openWeeks(page);
    await expect(page.getByText(lt.progress.statusLagging('2', '6'))).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    await context.setOffline(true);
    await page.goto('/train');
    await openWeeks(page);
    await expect(page.getByText(lt.progress.statusLagging('2', '6'))).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Rodomi telefone išsaugoti skaičiai', { exact: false }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test('weeks: dark theme fits 360 px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  const page = await context.newPage();
  try {
    await signIn(page, weekly.email);
    await openWeeks(page);
    await expect(page.getByText(lt.progress.statusLagging('2', '6'))).toBeVisible({ timeout: 20_000 });
    await assertFits(page, 44);
    await shot(page, 'savaites', 'dark');
  } finally {
    await context.close();
  }
});

// TR-1.8 PR 2: the weekly figure above the muscle cards (last full week / this week so far).
for (const scheme of ['light', 'dark'] as const) {
  test(`weeks figure: bands in words, "atsilieka" as a dashed outline AND text, this week is not judged, fits 360 px (${scheme})`, async ({ browser }) => {
    test.setTimeout(90_000);
    const c = weekColors(tokens[scheme]);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    try {
      await signIn(page, weekly.email);
      await openWeeks(page);
      const fig = page.getByTestId('weekly-figure');
      await expect(fig).toBeVisible({ timeout: 20_000 });
      // last full week: chest 2 sets (low), triceps and front deltoids 1 (low); the chest lagged (2 < half of 6)
      await expect(fig.getByText(lt.progress.figLagging('Krūtinė'))).toBeVisible();
      await expect(fig.getByText(lt.progress.legendLine(lt.progress.levelHigh, lt.progress.rangeHigh))).toBeVisible();
      await expect(fig.getByRole('img', { name: new RegExp(`praėjusi savaitė\\. ${lt.progress.levelLow}: .*Krūtinė.*${lt.progress.figLagging('Krūtinė')}`) })).toBeVisible();
      const count = (sel: string, side: 'front' | 'back') => page.evaluate(([s, sd]) => document.querySelectorAll(`[data-testid="muscle-figure-${sd}"] ${s}`).length, [sel, side] as const);
      await expect.poll(() => count('path[stroke-dasharray]', 'front')).toBeGreaterThan(0); // the chest, outlined with dashes
      expect(await count('path[stroke-dasharray]', 'back')).toBe(0);
      const low = await page.evaluate((fill) => Array.from(document.querySelectorAll('[data-testid="muscle-figure-front"] path')).filter((p) => (p.getAttribute('fill') ?? '').toLowerCase() === fill.toLowerCase()).length, c.low);
      expect(low).toBeGreaterThan(0);
      await assertFits(page, 44);
      const box = await page.getByRole('img', { name: /Raumenų schema/ }).first().boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(360);

      // this week so far: the dashes go, and it says why
      await btn(page, lt.progress.figPickNow).click();
      await expect(fig.getByText(lt.progress.figNowNotJudged)).toBeVisible();
      await expect(fig.getByText(lt.progress.figLagging('Krūtinė'))).toHaveCount(0);
      expect(await count('path[stroke-dasharray]', 'front')).toBe(0);
    } finally {
      await context.close();
    }
  });
}

test('weeks figure: works from the phone without a connection', async ({ browser }) => {
  const { context, page } = await installOffline(browser, weekly.email);
  try {
    await openWeeks(page);
    await expect(page.getByTestId('weekly-figure')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    await context.setOffline(true);
    await page.goto('/train');
    await openWeeks(page);
    await expect(page.getByTestId('weekly-figure').getByText(lt.progress.figLagging('Krūtinė'))).toBeVisible({ timeout: 15_000 });
  } finally {
    await context.close();
  }
});

test('weeks figure: all four bands are painted (none / 1-4 / 5-9 / 10+), the chest lags and is dashed', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await newUser('schema');
  const ROW = uuidV5('exercise:Dumbbell Row', NS);
  for (const back of [5, 4, 3, 2]) await saveAt(u.client, `Krūtinė ${back}`, inWeek(back), BENCH, normal(20));
  await saveAt(u.client, 'Krūtinė 1', inWeek(1), BENCH, normal(8)); // chest 8 = 5-9, but under half of 20: lagging
  await saveAt(u.client, 'Kojos 1', inWeek(1), SQUAT, normal(12)); // quads 12 = 10+
  await saveAt(u.client, 'Nugara 1', inWeek(1), ROW, normal(2)); // back 2 = 1-4
  for (const scheme of ['light', 'dark'] as const) {
    const c = weekColors(tokens[scheme]);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    try {
      await signIn(page, u.email);
      await openWeeks(page);
      const fig = page.getByTestId('weekly-figure');
      // the chest (8 of a usual 20) and the muscles that help it (half of that) all lagged
      await expectNotice(fig.getByText(/^Atsilieka: .*Krūtinė/), 'error', undefined, 20_000);
      const painted = (fill: string, side: 'front' | 'back') => page.evaluate(([f, sd]) => Array.from(document.querySelectorAll(`[data-testid="muscle-figure-${sd}"] path`)).filter((p) => (p.getAttribute('fill') ?? '').toLowerCase() === f.toLowerCase()).length, [fill, side] as const);
      expect(await painted(c.high, 'front')).toBeGreaterThan(0); // quads
      expect(await painted(c.mid, 'front')).toBeGreaterThan(0); // chest
      expect(await painted(c.low, 'back')).toBeGreaterThan(0); // the back muscles (rows) and the helping ones
      await expect(fig.getByRole('img', { name: new RegExp(`${lt.progress.levelHigh}: .*Keturgalvis`) })).toBeVisible();
      await fig.scrollIntoViewIfNeeded();
      await page.setViewportSize({ width: 360, height: 1500 });
      await page.screenshot({ path: `${SHOT_DIR}/tr-1.8-savaites-schema-${scheme}.png`, fullPage: false });
    } finally {
      await context.close();
    }
  }
});
