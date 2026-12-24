import { expect, test, type Page } from '@playwright/test';

// TEMPORARY (branch claude/flaky-diagnosis only, never merged). Two investigations on the test-only storage screen:
//  1. "tick": a set is ticked right after the workout is shown; if the tick (a "done" mark) is not visible within 5 s, a note
//     says what the button looked like, whether the click reached the page, and what the storage and the screen showed at once,
//     after 5 s and after 15 s.
//  2. "navigation": the same steps as the "slow storage" test of storage.spec.ts up to its page.goto; every navigation of
//     the page is noted, so that a goto "interrupted by another navigation" can be explained.
// Fictional data only.
const URL = '/train/saugyklos-bandymas';
// NO_SW=1: the service worker is blocked, to see whether it has to do with pages that load twice.
if (process.env.NO_SW) test.use({ serviceWorkers: 'block' });

/** Every document the page loads writes one line into sessionStorage (it survives a reload): when, how, and with which service worker state. */
const DOC_LOG = () => {
  const add = (what: string) => {
    try {
      const a = JSON.parse(sessionStorage.getItem('__docs') ?? '[]');
      a.push(`${what} @${Date.now()}`);
      sessionStorage.setItem('__docs', JSON.stringify(a));
    } catch { /* storage not available */ }
  };
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  add(`doc ${location.pathname}${location.search} type=${nav?.type ?? '?'} sw=${navigator.serviceWorker?.controller ? 'controlled' : 'none'}`);
  navigator.serviceWorker?.addEventListener('controllerchange', () => add('controllerchange'));
  window.addEventListener('pagehide', (e) => add(`pagehide persisted=${e.persisted}`));
  window.addEventListener('pageshow', (e) => add(`pageshow persisted=${e.persisted}`));
  window.addEventListener('beforeunload', () => add('beforeunload'));
};
const docsOf = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('__docs') ?? '[]') as string[]).catch(() => ['unreadable']);


type Snap = { t: number; storage: string; screen: string; done: boolean[] | string };
const snap = (page: Page, t0: number): Promise<Snap> =>
  page.evaluate(async (start) => {
    const rec = await new Promise<{ keys: string[]; done: boolean[] | string }>((resolve) => {
      const timer = setTimeout(() => resolve({ keys: ['timeout'], done: 'timeout' }), 2000);
      try {
        const r = indexedDB.open('train-workouts');
        r.onerror = () => { clearTimeout(timer); resolve({ keys: ['error'], done: 'error' }); };
        r.onsuccess = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('kv')) { db.close(); clearTimeout(timer); resolve({ keys: ['no-store'], done: 'no-store' }); return; }
          const store = db.transaction('kv').objectStore('kv');
          const q = store.getAllKeys();
          q.onsuccess = () => {
            const keys = q.result.map(String);
            const wk = keys.find((k) => k.startsWith('w.') && !k.includes('diagnostic'));
            if (!wk) { db.close(); clearTimeout(timer); resolve({ keys, done: 'no-workout' }); return; }
            const g = db.transaction('kv').objectStore('kv').get(wk);
            g.onsuccess = () => {
              db.close(); clearTimeout(timer);
              const w = g.result as { exercises: { sets: { done: boolean }[] }[] };
              resolve({ keys, done: w.exercises.flatMap((e) => e.sets.map((s) => s.done)) });
            };
            g.onerror = () => { db.close(); clearTimeout(timer); resolve({ keys, done: 'error' }); };
          };
          q.onerror = () => { db.close(); clearTimeout(timer); resolve({ keys: ['error'], done: 'error' }); };
        };
      } catch { clearTimeout(timer); resolve({ keys: ['error'], done: 'error' }); }
    });
    const body = document.body.innerText;
    const pick = (re: RegExp) => (body.match(re) ?? [''])[0];
    return {
      t: Math.round(performance.now() - start),
      storage: rec.keys.join(','),
      done: rec.done,
      screen: [pick(/Būsena: \w+/), pick(/Serija 1\.1: \S/), pick(/⚠ Nepavyko išsaugoti telefone/), pick(/Atidaryta kitame lange/)].filter(Boolean).join(' | '),
    };
  }, t0);

const cleanAndOpen = async (page: Page) => {
  await page.goto('/train');
  await page.evaluate(() => new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase('train-workouts');
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  }));
  await page.goto(URL);
  await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
};

test('tick: a set is ticked right after the workout is shown', async ({ page }, info) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`.slice(0, 200)));
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message.slice(0, 200)));
  await page.addInitScript(DOC_LOG);
  const t0abs = Date.now();
  try {
  await cleanAndOpen(page);
  // the start itself waits until the button can be pressed (that part is investigated in storage-diagnosis.spec.ts)
  const startBtn = page.getByRole('button', { name: 'Pradėti bandymo treniruotę', exact: true });
  await expect(startBtn).toBeEnabled();
  await startBtn.click();
  await expect(page.getByText('Būsena: saved')).toBeVisible();

  const tickBtn = page.getByRole('button', { name: 'Pažymėti 1.1', exact: true });
  await page.evaluate(() => {
    const w = window as unknown as { __ev: unknown[] };
    w.__ev = [];
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
      document.addEventListener(type, (e) => {
        const el = e.target as Element;
        const b = el.closest('[role=button]');
        w.__ev.push({ type, label: b?.getAttribute('aria-label') ?? el.tagName, ariaDisabled: b?.getAttribute('aria-disabled') ?? null, at: Math.round(performance.now()) });
      }, true);
    }
  });
  const t0 = await page.evaluate(() => performance.now());
  const before = await snap(page, t0);
  const state = await tickBtn.evaluate((el) => ({ ariaDisabled: el.getAttribute('aria-disabled'), rect: el.getBoundingClientRect().toJSON() }));
  await tickBtn.click();
  let ok = true;
  try { await expect(page.getByText('Serija 1.1: ✓')).toBeVisible({ timeout: 5000 }); } catch { ok = false; }
  const note: Record<string, unknown> = { ok, buttonBefore: state, before };
  if (!ok) {
    const events = await page.evaluate(() => (window as unknown as { __ev: unknown[] }).__ev);
    const at5 = await snap(page, t0);
    let later = false;
    try { await expect(page.getByText('Serija 1.1: ✓')).toBeVisible({ timeout: 10_000 }); later = true; } catch { /* no */ }
    const at15 = await snap(page, t0);
    let secondWorks = false;
    if (!later) {
      try { await tickBtn.click({ timeout: 3000 }); await expect(page.getByText('Serija 1.1: ✓')).toBeVisible({ timeout: 5000 }); secondWorks = true; } catch { /* no */ }
    }
    const clicks = (events as { type: string; label: string; ariaDisabled: string | null }[]).filter((e) => e.type === 'click' && e.label === 'Pažymėti 1.1');
    const downs = (events as { type: string; label: string }[]).filter((e) => e.type === 'pointerdown' || e.type === 'mousedown');
    const storedDone = Array.isArray(at5.done) && at5.done[0] === true;
    const cls =
      later ? `D tick came late (after 5 s, before 15 s); screen at 5 s: ${at5.screen}`
      : state.ariaDisabled === 'true' ? 'T0 the button was disabled when the test pressed it'
      : downs.length === 0 ? 'T1 the press did not reach the page'
      : clicks.length === 0 ? `T1b the press reached the page (${downs.length} down events) but no click on the button`
      : clicks[0].ariaDisabled === 'true' ? 'T2 click delivered on a disabled button'
      : storedDone ? 'T3 click delivered, tick is stored, the screen does not show it'
      : /slow|failed/.test(at15.screen) ? 'T4 click delivered, not stored, the screen says slow/failed'
      : 'T5 click delivered on an enabled button, nothing stored, nothing said (silent)';
    Object.assign(note, { class: cls, events, at5, at15, secondWorks, logs: logs.slice(-6) });
  }
  info.annotations.push({ type: 'diag', description: JSON.stringify(note) });
  expect(ok, JSON.stringify(note)).toBe(true);
  } catch (e) {
    if (!/Execution context|Navigation|Frame load/.test(String(e))) throw e;
    await page.waitForLoadState('load').catch(() => undefined);
    const docs = (await docsOf(page)).map((d) => d.replace(/@(\d+)/, (_m, n) => `+${Number(n) - t0abs}ms`));
    const note = { ok: false, atMs: Date.now() - t0abs, error: String(e).slice(0, 120), docs };
    info.annotations.push({ type: 'diag', description: JSON.stringify(note) });
    throw new Error(JSON.stringify(note));
  }
});

test('navigation: start, then go to the same screen with ?lete=1800', async ({ page }, info) => {
  const nav: string[] = [];
  const t0 = Date.now();
  const t0abs = t0;
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) nav.push(`${Date.now() - t0} ms ${f.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  page.on('request', (r) => { if (r.isNavigationRequest()) nav.push(`${Date.now() - t0} ms request ${r.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  await page.addInitScript(DOC_LOG);
  await cleanAndOpen(page);
  const startBtn = page.getByRole('button', { name: 'Pradėti bandymo treniruotę', exact: true });
  await expect(startBtn).toBeEnabled();
  await startBtn.click();
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  const mark = Date.now() - t0;
  let ok = true;
  let err = '';
  try { await page.goto(URL + '?lete=1800'); } catch (e) { ok = false; err = String(e).slice(0, 160); }
  await page.waitForLoadState('load').catch(() => undefined);
  const docs = (await docsOf(page)).map((d) => d.replace(/@(\d+)/, (_m, n) => `+${Number(n) - t0abs}ms`));
  const note = { ok, err, gotoAtMs: mark, navigations: nav, docs };
  info.annotations.push({ type: 'diag', description: JSON.stringify(note) });
  expect(ok, JSON.stringify(note)).toBe(true);
});
