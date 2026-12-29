import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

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

async function openSignedIn(browser: Browser, u: (typeof users)[number]) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signIn(page, u);
  return { context, page };
}
// TEMPORARY (branch claude/flaky-diagnosis-6 only, never merged): Nr. 6 = workout-live "finished with no connection".
// When "Neišsiųstos treniruotės" does not show within 5 s after "Į šiandien", it is waited for up to 40 s and what the screen,
// the phone's storage, the page and the network looked like is written down. Made-up data only.
const idbKeys = (page: Page) => page.evaluate(() => new Promise<unknown>((resolve) => {
  const req = indexedDB.open('train-workouts', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('kv');
  req.onerror = () => resolve({ error: String(req.error) });
  req.onsuccess = () => {
    const db = req.result;
    try {
      const store = db.transaction('kv').objectStore('kv');
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        const names = (keys.result as string[]).map((k) => String(k).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>'));
        const mine = (keys.result as string[]).filter((k) => /^w\./.test(String(k)));
        const out: Record<string, unknown> = {};
        let left = mine.length;
        if (left === 0) { db.close(); resolve({ names, workouts: out }); return; }
        for (const k of mine) {
          const g = db.transaction('kv').objectStore('kv').get(k);
          g.onsuccess = () => {
            const v = g.result as { phase?: string; send?: unknown; version?: number } | null;
            out[String(k).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>')] = { phase: v?.phase, send: v?.send, version: v?.version };
            if (--left === 0) { db.close(); resolve({ names, workouts: out }); }
          };
          g.onerror = () => { if (--left === 0) { db.close(); resolve({ names, workouts: out, readError: true }); } };
        }
      };
      keys.onerror = () => resolve({ error: 'keys' });
    } catch (e) { resolve({ error: String(e) }); }
  };
}));

async function snapshot(page: Page, log: string[], t0: number, u?: (typeof users)[number]) {
  const t = Date.now();
  const pong = await Promise.race([
    page.evaluate(() => performance.now()).then(() => Date.now() - t),
    new Promise<number>((r) => setTimeout(() => r(-1), 3000)),
  ]).catch(() => -2);
  const body = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '(no text)');
  return {
    atMs: Date.now() - t0,
    url: page.url().replace(/^https?:\/\/[^/]+/, ''),
    pageAnswersMs: pong, // -1 = no answer within 3 s
    screen: body.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 14),
    storage: await Promise.race([idbKeys(page), new Promise((r) => setTimeout(() => r('(storage did not answer in 3 s)'), 3000))]).catch((e) => String(e)),
    requestsSinceDone: log.slice(-25),
    serverRows: u ? ((await admin.from('train_workouts').select('id,created_at,updated_at,status').eq('user_id', u.id)).data ?? []) : null,
    serverNow: new Date().toISOString(),
  };
}

test('DIAG Nr. 6: finished with no connection (same steps as the real test; a failure prints what happened)', async ({ browser }) => {
  test.setTimeout(180_000);
  const u = await makeUser();
  await seedRoutine(u);
  // DIAG_SW=block: the browser's service worker is not allowed at all (to find out whether it is what lets the save past the abort)
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, ...(process.env.DIAG_SW === 'block' ? { serviceWorkers: 'block' as const } : {}) });
  await context.addInitScript(() => {
    const w = window as unknown as { __ctl: string[] };
    w.__ctl = [];
    const note = (what: string) => w.__ctl.push(`${Math.round(performance.now())}ms ${what}`);
    if (navigator.serviceWorker) {
      note(`start controlled=${!!navigator.serviceWorker.controller}`);
      navigator.serviceWorker.addEventListener('controllerchange', () => note('CONTROLLER CHANGED'));
    }
  });
  const page = await context.newPage();
  await signIn(page, u);
  const T = Date.now();
  const at = () => `${Date.now() - T}ms/${new Date().toISOString().slice(17, 23)}`;
  const events: string[] = []; // everything that happens to the save and to the page, from the start of the workout
  const isSave = (x: string) => x.includes('train_save_workout');
  context.on('request', (r) => { if (isSave(r.url())) events.push(`${at()} request ${r.method()} by ${r.serviceWorker() ? 'SERVICE WORKER' : 'page'} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  context.on('requestfailed', (r) => { if (isSave(r.url())) events.push(`${at()} failed ${r.failure()?.errorText}`); });
  context.on('response', (r) => { if (isSave(r.url())) events.push(`${at()} answered ${r.status()}`); });
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) events.push(`${at()} navigated ${f.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') events.push(`${at()} console.${m.type()} ${m.text().slice(0, 120)}`); });
  page.on('pageerror', (e) => events.push(`${at()} pageerror ${String(e).slice(0, 120)}`));
  const log: string[] = [];
  const mark = (what: string) => events.push(`${at()} -- ${what}`);
  let step = 'start';
  try {
    await startRoutine(page);
    mark('workout started');
    step = 'route';
    await page.route('**/rest/v1/rpc/train_save_workout', (route) => { events.push(`${at()} route: aborting`); return route.abort('connectionreset'); });
    mark('abort route set');
    const s1 = setRow(card(page, BENCH_NAME), '1');
    await typeNumber(s1, lt.workout.repsLabel, '5');
    await tickBox(s1, '1').click();
    await expect(tickBox(s1, '1')).toHaveAttribute('aria-checked', 'true');
    step = 'finish';
    await btn(page, lt.live.finish).click();
    await btn(page, lt.live.finishConfirm).click();
    mark('finish confirmed');
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    mark('done screen shown');
    step = 'doneToday';
    await btn(page, lt.live.doneToday).click();
    mark('"Į šiandien" pressed');
    step = 'url';
    await expect(page).toHaveURL(/\/train$/);
    mark('url is /train');
    step = 'unsent list (5 s)';
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
    mark('unsent list shown');
    step = 'server has none';
    expect(await serverWorkouts(u)).toHaveLength(0);
  } catch (e) {
    const snap = await snapshot(page, log, T, u);
    const ctl = await page.evaluate(() => (window as unknown as { __ctl?: string[] }).__ctl ?? null).catch(() => null);
    const out = { failedAt: step, error: String(e).split('\n')[0].slice(0, 160), sw: process.env.DIAG_SW ?? 'allow', ctl, events, ...snap };
    console.log('DIAG6 ' + JSON.stringify(out));
    test.info().annotations.push({ type: 'diag', description: JSON.stringify({ slow: true, atMs: 0, class: 'failed at: ' + step, events: events.slice(-12) }) });
    throw e;
  } finally {
    await context.close();
  }
});
