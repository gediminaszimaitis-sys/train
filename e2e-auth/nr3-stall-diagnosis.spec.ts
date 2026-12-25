import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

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

async function open(browser: Browser, u: U, scheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
  await context.addInitScript(WATCH_INIT);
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


// ---- TEMPORARY DIAGNOSIS (branch claude/flaky-diagnosis-d only, never merged) ----
const WATCH_INIT = () => {
  const w = window as unknown as { __c: Record<string, number> };
  w.__c = { raf: 0, timeouts: 0, intervals: 0, fetches: 0, mutations: 0, longtasks: 0, longMs: 0, beats: 0 };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { w.__c.raf++; return raf(cb); };
  const st = window.setTimeout.bind(window) as unknown as (...a: unknown[]) => number;
  (window as unknown as { setTimeout: unknown }).setTimeout = (...a: unknown[]) => { w.__c.timeouts++; return st(...a); };
  const si = window.setInterval.bind(window) as unknown as (...a: unknown[]) => number;
  (window as unknown as { setInterval: unknown }).setInterval = (...a: unknown[]) => { w.__c.intervals++; return si(...a); };
  const f = window.fetch.bind(window);
  window.fetch = (...a: Parameters<typeof fetch>) => { w.__c.fetches++; return f(...a); };
  new MutationObserver((m) => { w.__c.mutations += m.length; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { w.__c.longtasks++; w.__c.longMs += e.duration; } }).observe({ entryTypes: ['longtask'] }); } catch { /* none */ }
  st(function beat() { w.__c.beats++; st(beat, 100); }, 100);
};

type Net = { events: { t: number; kind: string; what: string }[] };
function netLog(page: Page): Net {
  const events: Net['events'] = [];
  const short = (u: string) => { try { const x = new URL(u); return x.pathname.replace('/rest/v1/', '').slice(0, 50) + (x.search ? '?' + x.search.slice(1, 30) : ''); } catch { return u.slice(0, 60); } };
  page.on('request', (r) => events.push({ t: Date.now(), kind: 'req', what: `${r.method()} ${short(r.url())}` }));
  page.on('requestfailed', (r) => events.push({ t: Date.now(), kind: 'fail', what: `${r.method()} ${short(r.url())} ${r.failure()?.errorText ?? ''}` }));
  page.on('requestfinished', (r) => events.push({ t: Date.now(), kind: 'done', what: `${r.method()} ${short(r.url())}` }));
  return { events };
}

const within = async <T>(p: Promise<T>, ms: number): Promise<T | 'NO ANSWER'> => {
  let t: NodeJS.Timeout | undefined;
  const r = await Promise.race([p.catch((e) => `ERROR ${String(e).slice(0, 80)}` as unknown as T), new Promise<'NO ANSWER'>((res) => { t = setTimeout(() => res('NO ANSWER'), ms); })]);
  if (t) clearTimeout(t);
  return r;
};

async function watchdog(browser: Browser, context: BrowserContext, page: Page, net: Net, getMark: () => { n: number; at: number }, stop: { v: boolean }, info: import('@playwright/test').TestInfo, u: U) {
  const started = Date.now(); 
  while (!stop.v) {
    await new Promise((r) => setTimeout(r, 1000));
    if (stop.v) return;
    const m = getMark();
    if (Date.now() - m.at < Number(process.env.STALL_S ?? 20) * 1000) continue;
    const out: Record<string, unknown> = { stalledAtLine: m.n, secondsInThatStep: Math.round((Date.now() - m.at) / 1000), testElapsedS: Math.round((Date.now() - started) / 1000) };
    out.url = page.url().replace(/^https?:\/\/[^/]+/, '');
    // 1) does the page's main thread answer?
    const beats: unknown[] = [];
    for (let i = 0; i < 3; i++) { const t = Date.now(); const r = await within(page.evaluate(() => Date.now()), 4000); beats.push(r === 'NO ANSWER' ? 'NO ANSWER (4 s)' : `${Date.now() - t} ms`); }
    out.mainThreadAnswers = beats;
    // 2a) THE QUESTION OF THIS ROUND: the button, the unsent list, the phone's storage, the server
    out.buttons = await within(page.evaluate(() => [...document.querySelectorAll('[role="button"],button')].map((b) => ({ t: (b.textContent ?? '').trim().slice(0, 40), disabled: b.getAttribute('aria-disabled') === 'true' || (b as HTMLButtonElement).disabled === true })).filter((b) => /Siųsti|Siunčiama|Bandyti|Pakartoti|Išsiųsta|Siųsta/i.test(b.t))), 5000);
    out.sectionText = await within(page.evaluate(() => { const t = document.body.innerText.replace(/\s+/g, ' '); const i = t.indexOf('Neišsiųst'); return i < 0 ? 'NO "Neišsiųst..." TEXT ON SCREEN; screen starts: ' + t.slice(0, 160) : t.slice(i, i + 420); }), 5000);
    out.phoneStorage = await within(page.evaluate(() => new Promise((resolve) => {
      const open = indexedDB.open('train-workouts', 1);
      open.onerror = () => resolve('open error');
      open.onsuccess = () => {
        const store = open.result.transaction('kv').objectStore('kv');
        const keys = store.getAllKeys(); const vals = store.getAll();
        vals.onsuccess = () => { const ks = keys.result as string[]; resolve(ks.map((k, i) => ({ k: String(k).slice(0, 14), v: ((): unknown => { const v = (vals.result as Record<string, unknown>[])[i] as { send?: Record<string, unknown>; status?: string; sentAt?: unknown } | null; return v && typeof v === 'object' ? { send: v.send ? { status: v.send.status, tries: v.send.tries, lastTryAt: v.send.lastTryAt, code: v.send.code } : 'no send field', keys: Object.keys(v).slice(0, 14) } : String(v).slice(0, 30); })() })).filter((x) => x.k.startsWith('w.'))); };
      };
    })), 5000);
    out.serverWorkouts = await within(Promise.resolve(serverWorkouts(u)).then((w) => w.length), 8000);
    out.serverOwnExercises = await within(Promise.resolve(admin.from('train_exercises').select('id').eq('user_id', u.id)).then((r) => (r.data ?? []).length), 8000);
    out.networkLast30s = net.events.filter((e) => e.t > Date.now() - 30_000).map((e) => `${Math.round((e.t - Date.now()) / 1000)}s ${e.kind} ${e.what}`).slice(-14);
    // 2) rates inside the page over 2 s
    const snap = () => within(page.evaluate(() => ({ ...(window as unknown as { __c: Record<string, number> }).__c })), 4000);
    const a = await snap(); await new Promise((r) => setTimeout(r, 2000)); const b = await snap();
    if (typeof a === 'object' && typeof b === 'object') { const d: Record<string, number> = {}; for (const k of Object.keys(b)) d[k + '_per_s'] = Math.round(((b as Record<string, number>)[k] - (a as Record<string, number>)[k]) / 2 * 10) / 10; out.pageRates = d; } else out.pageRates = { a, b };
    // 3) network seen from outside the page, last 10 s
    const recent = net.events.filter((e) => e.t > Date.now() - 10_000);
    const count = new Map<string, number>(); for (const e of recent) count.set(`${e.kind} ${e.what}`, (count.get(`${e.kind} ${e.what}`) ?? 0) + 1);
    out.networkLast10s = { total: recent.length, top: [...count.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6) };
    // 4) browser-level numbers and a CPU profile
    try {
      const cdp = await context.newCDPSession(page);
      const metrics = async () => { const r = await within(cdp.send('Performance.getMetrics'), 4000); return typeof r === 'object' ? Object.fromEntries((r as { metrics: { name: string; value: number }[] }).metrics.map((x) => [x.name, x.value])) : r; };
      await within(cdp.send('Performance.enable'), 3000);
      const m1 = await metrics(); await within(cdp.send('Profiler.enable'), 3000); await within(cdp.send('Profiler.start'), 3000);
      await new Promise((r) => setTimeout(r, 3000));
      const prof = await within(cdp.send('Profiler.stop'), 8000); const m2 = await metrics();
      if (typeof m1 === 'object' && typeof m2 === 'object') {
        const g = (o: Record<string, number>, k: string) => o[k] ?? 0;
        out.browser = { scriptSecondsPer3s: +(g(m2 as Record<string, number>, 'ScriptDuration') - g(m1 as Record<string, number>, 'ScriptDuration')).toFixed(2), taskSecondsPer3s: +(g(m2 as Record<string, number>, 'TaskDuration') - g(m1 as Record<string, number>, 'TaskDuration')).toFixed(2), layoutsPer3s: g(m2 as Record<string, number>, 'LayoutCount') - g(m1 as Record<string, number>, 'LayoutCount'), styleRecalcsPer3s: g(m2 as Record<string, number>, 'RecalcStyleCount') - g(m1 as Record<string, number>, 'RecalcStyleCount') };
      } else out.browser = { m1, m2 };
      if (typeof prof === 'object') {
        const p = (prof as { profile: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[]; samples: number[]; timeDeltas: number[] } }).profile;
        const self = new Map<number, number>(); p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (p.timeDeltas[i] ?? 0)));
        const total = [...self.values()].reduce((x, y) => x + y, 0) || 1;
        const byName = new Map<string, number>();
        for (const n of p.nodes) { const cf = n.callFrame; const key = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()?.slice(0, 40) ?? ''}:${cf.lineNumber}`; byName.set(key, (byName.get(key) ?? 0) + (self.get(n.id) ?? 0)); }
        out.profileTop = [...byName.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${Math.round((v / total) * 100)}% ${k}`);
      } else out.profileTop = prof;
    } catch (e) { out.cdpError = String(e).slice(0, 120); }
    // 5) is the whole browser alive? and what does the screen say
    out.otherContextAlive = await within((async () => { const c = await browser.newContext(); const pg = await c.newPage(); const r = await pg.evaluate(() => 1 + 1); await c.close(); return r; })(), 8000);
    out.screenText = await within(page.locator('body').innerText({ timeout: 3000 }).then((s) => s.replace(/\s+/g, ' ').slice(0, 300)), 5000);
    const line = JSON.stringify({ ...out, slow: true });
    console.log('STALL ' + line);
    info.annotations.push({ type: 'diag', description: line });
    // keep watching: report if the step ever finishes
    const t0 = Date.now(); const stuck = m.n;
    while (!stop.v && getMark().n === stuck && Date.now() - t0 < 40_000) await new Promise((r) => setTimeout(r, 1000));
    console.log(`STALL-END line ${stuck}: ${getMark().n === stuck ? 'still in the same step after 40 s more' : 'moved on to line ' + getMark().n}`);
    return;
  }
}

test('Nr. 3 stall diagnosis: copy of the own-exercise test, with a watchdog', async ({ browser }, info) => {
  test.setTimeout(80_000);
  let lastMark = { n: 0, at: Date.now() };
  const mark = (n: number) => { lastMark = { n, at: Date.now() }; };
  const stop = { v: false };
  const u = await makeUser();
  const NAME = `Mano ratukai ${randomUUID().slice(0, 5)}`;
  const { context, page } = await open(browser, u);
  const net = netLog(page);
  void watchdog(browser, context, page, net, () => lastMark, stop, info, u);
  try {
    mark(261);
    await btn(page, lt.live.startEmpty).click();
    mark(262);
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    // open the list once with a connection so the phone has its copy, then go offline
    mark(264);
    await btn(page, lt.live.addExercise).click();
    mark(265);
    await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(BENCH_NAME);
    mark(266);
    await expect(btn(page, BENCH_NAME)).toBeVisible({ timeout: 15_000 });
    mark(267);
    await page.waitForTimeout(1000);
    mark(268);
    await context.setOffline(true);
    mark(269);
    await btn(page, lt.live.customOpen).click();
    // an existing name is refused, an empty one too
    mark(271);
    await page.getByLabel(lt.live.customName, { exact: true }).fill(BENCH_NAME);
    mark(272);
    await btn(page, lt.live.customAdd).click();
    mark(273);
    await expect(page.getByText('⚠ ' + lt.live.customProblem.exists)).toBeVisible();
    mark(274);
    await page.getByLabel(lt.live.customName, { exact: true }).fill('   ');
    mark(275);
    await btn(page, lt.live.customAdd).click();
    mark(276);
    await expect(page.getByText('⚠ ' + lt.live.customProblem.empty)).toBeVisible();
    mark(277);
    await page.getByLabel(lt.live.customName, { exact: true }).fill(NAME);
    mark(278);
    await shot(page, 'savas', 'light');
    mark(279);
    await btn(page, lt.live.customTypes.per_hand).click();
    mark(280);
    await btn(page, lt.live.customAdd).click();
    const mine = card(page, NAME);
    mark(282);
    await expect(mine).toBeVisible();
    mark(283);
    await expect(mine.getByText(lt.workout.weightPerHand)).toBeVisible();
    const row = setRow(mine, '1');
    mark(285);
    await typeNumber(row, lt.workout.repsLabel, '10');
    mark(286);
    await typeNumber(row, lt.workout.weightLabel, '12,5');
    mark(287);
    await tickBox(row, '1').click();
    mark(288);
    await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true');
    // it is also in the list for the next exercise, while still unsent
    mark(290);
    await btn(page, lt.live.finish).click();
    mark(291);
    await btn(page, lt.live.finishConfirm).click();
    mark(292);
    await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
    mark(293);
    expect(await serverWorkouts(u)).toHaveLength(0);
    mark(294);
    expect((await admin.from('train_exercises').select('id').eq('user_id', u.id)).data).toHaveLength(0);

    // connection back, but the answer to the workout is lost once: the exercise is not made twice, nor the workout
    let aborted = 0;
    mark(298);
    await page.route('**/rest/v1/rpc/train_save_workout', (route) => {
      if (aborted++ === 0) return route.abort('connectionreset');
      return route.continue();
    });
    mark(302);
    await context.setOffline(false);
    mark(303);
    await btn(page, lt.live.doneToday).click();
    mark(304);
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible({ timeout: 15_000 });
    mark(305);
    if (process.env.FAKE_HOLD) await page.waitForTimeout(30_000);
    await btn(page, lt.work.sendNow).click();
    mark(306);
    await expect.poll(async () => (await admin.from('train_exercises').select('id').eq('user_id', u.id).eq('name_lt', NAME)).data!.length, { timeout: 20_000 }).toBe(1);
    mark(307);
    await page.waitForTimeout(1500);
    mark(308);
    if ((await serverWorkouts(u)).length === 0) await btn(page, lt.work.sendNow).click();
    mark(309);
    await expect.poll(async () => (await serverWorkouts(u)).length, { timeout: 20_000 }).toBe(1);
    mark(310);
    await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0, { timeout: 20_000 });
    mark(311);
    await page.waitForTimeout(2500);
    mark(312);
    expect(await serverWorkouts(u)).toHaveLength(1);
    const own = (await admin.from('train_exercises').select('id,kind,load_kind,user_id').eq('user_id', u.id).eq('name_lt', NAME)).data!;
    mark(314);
    expect(own).toHaveLength(1);
    mark(315);
    expect(own[0]).toMatchObject({ kind: 'strength', load_kind: 'per_hand' });
    const [w] = await serverWorkouts(u);
    const ex = (await admin.from('train_workout_exercises').select('exercise_id').eq('workout_id', w.id)).data!;
    mark(318);
    expect(ex).toEqual([{ exercise_id: own[0].id }]);
  } finally {
    mark(320);
    await closeContext(context);
  }
});
