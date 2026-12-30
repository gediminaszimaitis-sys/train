import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { lt as shared } from '../src/i18n/lt';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, expectNotice, SHOT_DIR } from '../e2e/helpers';
import { tokens } from '../src/theme/tokens';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-1.3 C: routines, exercise settings and the trial workout, against LOCAL Supabase, with fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `rutinos-${randomUUID().slice(0, 8)}@example.test`;
let userId = '';
let owner: SupabaseClient;

const SEED_NAMESPACE = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const ex = (hevy: string) => uuidV5('exercise:' + hevy, SEED_NAMESPACE);
const BENCH = ex('Bench Press (Barbell)');
const SQUAT = ex('Squat (Barbell)');
const RUNNING = ex('Running');
const SQUAT_NAME = 'Pritūpimai su štanga';
const BENCH_NAME = 'Štangos spaudimas gulint';

// A change is written on the phone first (the message), then sent by the queue (the waiting card disappears).
const sentAll = (page: Page) => expect(page.getByText(/Laukia išsiuntimo/)).toHaveCount(0, { timeout: 20_000 });
const savedAndSent = async (page: Page) => {
  await expect(page.getByText(/^(✓ )?Išsaugota (telefone|ir išsiųsta)/)).toBeVisible({ timeout: 15_000 });
  await sentAll(page);
};
const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const shot = (page: Page, name: string, scheme = 'light') => page.screenshot({ path: `${SHOT_DIR}/tr-1.3c-${name}-${scheme}.png`, fullPage: true });

async function signIn(page: Page, mail = email) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(mail);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.rout.open)).toBeVisible({ timeout: 15_000 });
}
const openRoutines = async (page: Page) => {
  await page.getByRole('tab', { name: lt.tabs.today }).click();
  await btn(page, lt.rout.open).first().click();
  await expect(page.getByRole('heading', { name: lt.rout.title, exact: true }).first()).toBeVisible();
};
const openSettingsList = async (page: Page) => {
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await btn(page, lt.exset.open).click();
  await expect(page.getByRole('textbox', { name: lt.exset.search, exact: true })).toBeVisible({ timeout: 15_000 });
};

type RoutineRow = { id: string; name: string; revision: number; archived_at: string | null };
async function serverRoutines(): Promise<(RoutineRow & { exercises: { exercise_id: string; sets: number | null; position: number }[] })[]> {
  const { data: rs, error } = await admin.from('train_routines').select('id,name,revision,archived_at').eq('user_id', userId).order('created_at');
  expect(error).toBeNull();
  const { data: es } = await admin.from('train_routine_exercises').select('routine_id,exercise_id,sets,position').eq('user_id', userId).is('deleted_at', null).order('position');
  return (rs as RoutineRow[]).map((r) => ({ ...r, exercises: ((es ?? []) as { routine_id: string; exercise_id: string; sets: number | null; position: number }[]).filter((e) => e.routine_id === r.id) }));
}
const countRows = async (table: string) => {
  const { count, error } = await admin.from(table).select('*', { count: 'exact', head: true }).eq('user_id', userId);
  expect(error).toBeNull();
  return count ?? 0;
};

async function saveRoutineAsOwner(id: string, name: string, base: number | null) {
  const { data, error } = await owner.rpc('train_save_routine', {
    p: { change_id: randomUUID(), base_revision: base, routine: { id, name, position: 0 }, exercises: [{ id: randomUUID(), exercise_id: SQUAT, position: 0, sets: 3, superset_group: null, note: null }] },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const sets = (n: number) => Array.from({ length: n }, (_, i) => ({ id: randomUUID(), set_type: i === 0 ? 'warmup' : 'normal', weight_kg: 40 + i * 10, reps: 8, rpe: null }));
  const r = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Kojų diena', status: 'done', started_at: '2025-06-14T07:00:00Z', ended_at: '2025-06-14T08:00:00Z', session_rpe: 8, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [
        { id: randomUUID(), exercise_id: SQUAT, pain: false, sets: sets(4) }, // 1 warm-up + 3 working
        { id: randomUUID(), exercise_id: BENCH, pain: false, sets: sets(2).map((s) => ({ ...s, set_type: 'warmup' })) }, // only warm-up
      ],
      cardio: [{ id: randomUUID(), exercise_id: RUNNING, started_at: '2025-06-14T08:00:00Z', duration_s: 600, distance_m: 2000, type: 'easy' }],
    },
  });
  expect(r.error).toBeNull();
  expect(r.data.result).toBe('saved');
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

test.describe.configure({ mode: 'serial' });

test('a routine from a done workout: reorder, set count, rename, archive, restore; all of it is there after a reload', async ({ page }) => {
  await signIn(page);
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await btn(page, '2025').click();
  await btn(page, /^birželis/).click();
  await btn(page, `${lt.history.open}: 2025-06-14 Kojų diena`).click();
  await btn(page, lt.rout.fromWorkout).click();

  // the editor opens with the workout's exercises; nothing is saved yet, and what was left out is said
  await expect(page.getByText(lt.rout.fromWorkoutNote)).toBeVisible();
  await expect(page.getByText(`3. Bėgimas`)).toBeVisible(); // cardio comes along, after the lifting exercises
  await expect(page.getByRole('group', { name: 'Bėgimas', exact: true }).getByText(lt.rout.cardioTag, { exact: true })).toBeVisible(); // the "Kardio" tag instead of a set count
  await expect(btn(page, `${lt.rout.plus}: Bėgimas`)).toHaveCount(0); // no set count to change
  await expect(page.getByText(lt.rout.warmupOnly(BENCH_NAME))).toBeVisible();
  expect(await serverRoutines()).toHaveLength(0);
  const name = page.getByRole('textbox', { name: lt.rout.nameLabel, exact: true });
  await expect(name).toHaveValue('Kojų diena');
  await expect(page.getByText(`1. ${SQUAT_NAME}`)).toBeVisible();
  await expect(page.getByText('3 serijos')).toBeVisible();
  await expect(page.getByText(lt.rout.sets(1))).toHaveCount(0);
  await expect(page.getByText(lt.rout.sets(null))).toBeVisible(); // warm-up only: empty, not 0
  await assertFits(page, 44);
  await shot(page, 'redaktorius');
  await name.fill('Kojų A');
  await btn(page, lt.rout.save).click();
  await savedAndSent(page);
  await expect(page.getByRole('group', { name: 'Kojų A', exact: true }).last()).toBeVisible();
  let rows = await serverRoutines();
  expect(rows).toHaveLength(1);
  expect(rows[0].exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[SQUAT, 3], [BENCH, null], [RUNNING, null]]);
  await shot(page, 'sarasas');

  // order, set count, name
  await btn(page, `${lt.rout.edit}: Kojų A`).click();
  await btn(page, `${lt.rout.down}: ${SQUAT_NAME}`).click();
  await btn(page, `${lt.rout.plus}: ${SQUAT_NAME}`).click();
  await name.fill('Kojų B');
  await btn(page, lt.rout.save).click();
  await savedAndSent(page);
  await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).last()).toBeVisible();
  rows = await serverRoutines();
  expect(rows[0].name).toBe('Kojų B');
  expect(rows[0].revision).toBe(2);
  expect(rows[0].exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[BENCH, null], [SQUAT, 4], [RUNNING, null]]);

  // archive and restore
  await btn(page, `${lt.rout.archive}: Kojų B`).click();
  await expect(page.getByText(lt.rout.archivedTitle)).toBeVisible();
  await expect(btn(page, `${lt.rout.restore}: Kojų B`)).toBeVisible();
  await expect.poll(async () => (await serverRoutines())[0].archived_at, { timeout: 20_000 }).not.toBeNull();
  await btn(page, `${lt.rout.restore}: Kojų B`).click();
  await expect(btn(page, `${lt.rout.archive}: Kojų B`)).toBeVisible();
  await expect.poll(async () => (await serverRoutines())[0].archived_at, { timeout: 20_000 }).toBeNull();

  // after a reload everything is still there, in the new order
  await page.reload();
  await openRoutines(page);
  await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).last()).toBeVisible();
  const lines = await page.getByText(/ · (\d+ serij(a|os|ų)|serijų skaičius nenurodytas)$/).allTextContents();
  expect(lines).toEqual([`${BENCH_NAME} · ${lt.rout.sets(null)}`, `${SQUAT_NAME} · ${lt.rout.sets(4)}`]);
  await expect(page.getByText('Bėgimas · ' + lt.rout.cardioTag)).toBeVisible();
  await expect(btn(page, `${lt.rout.edit}: Kojų B`)).toBeEnabled();
  // Šiandien shows the real routine, and starting from it is not offered
  await page.getByRole('tab', { name: lt.tabs.today }).click();
  await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).first()).toBeVisible();
  await expect(btn(page, lt.live.startRoutineLabel('Kojų B'))).toBeVisible(); // a routine starts a workout
});

test('the answer is lost after saving: nothing is lost, the next change goes after it, and the server ends with one routine and the latest changes', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  await btn(page, lt.rout.create).click();
  await page.getByRole('textbox', { name: lt.rout.nameLabel, exact: true }).fill('Nauja');
  await btn(page, lt.rout.addExercise).click();
  await page.getByRole('textbox', { name: lt.rout.pickSearch, exact: true }).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  await btn(page, `${lt.rout.plus}: ${SQUAT_NAME}`).click();

  let calls = 0;
  await page.route(/\/rpc\/train_save_routine/, async (route) => {
    calls++;
    if (calls === 1) {
      await route.fetch(); // the server writes it...
      await route.abort('connectionreset'); // ...and the answer never arrives
    } else await route.continue();
  });
  await btn(page, lt.rout.save).click();
  // on the phone at once; the answer did not come, so it still waits
  await expect(page.getByText(lt.queue.savedSending)).toBeVisible();
  await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();
  await expect.poll(async () => (await serverRoutines()).filter((r) => r.name === 'Nauja').length).toBe(1); // it was written
  await expect(page.getByText(lt.rout.conflictTitle)).toHaveCount(0); // never a conflict with itself
  await assertFits(page, 44);
  await shot(page, 'laukia-isiuntimo');

  // editing is not locked: a newer change is queued after the one already sent (same chain), and the old one is sent again as it was
  await btn(page, `${lt.rout.edit}: Nauja`).click();
  await page.getByRole('textbox', { name: lt.rout.nameLabel, exact: true }).fill('Nauja 2');
  await btn(page, lt.rout.save).click();
  await expect(page.getByText(lt.queue.savedSending)).toBeVisible(); // not "replaced": the first was already sent
  await sentAll(page);
  await expect(page.getByText(lt.rout.conflictTitle)).toHaveCount(0);
  await expect.poll(async () => (await serverRoutines()).filter((r) => r.name.startsWith('Nauja')).map((r) => r.name)).toEqual(['Nauja 2']);
  const mine = (await serverRoutines()).filter((r) => r.name.startsWith('Nauja'));
  expect(mine).toHaveLength(1); // not two routines
  expect(mine[0].revision).toBe(2); // two writes in all: the first (answer lost, sent again = duplicate) and the second
  expect(mine[0].exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[SQUAT, 3]]);
  await expect(page.getByRole('group', { name: 'Nauja 2', exact: true }).last()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Nauja', exact: true })).toHaveCount(0);

  // a lost answer and no more changes: it is simply sent again and the server says "duplicate"
  await page.unroute(/\/rpc\/train_save_routine/);
  let again = 0;
  await page.route(/\/rpc\/train_save_routine/, async (route) => {
    again++;
    if (again === 1) {
      await route.fetch();
      await route.abort('connectionreset');
    } else await route.continue();
  });
  await btn(page, `${lt.rout.edit}: Nauja 2`).click();
  await page.getByRole('textbox', { name: lt.rout.nameLabel, exact: true }).fill('Nauja 3');
  await btn(page, lt.rout.save).click();
  await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();
  await btn(page, lt.queue.sendNow).click();
  await sentAll(page);
  const after = (await serverRoutines()).filter((r) => r.name.startsWith('Nauja'));
  expect(after).toHaveLength(1);
  expect(after[0].name).toBe('Nauja 3');
  expect(after[0].revision).toBe(3); // one write for this change, not two
});

test('the same routine changed on another device: the owner is asked which version to keep, neither is lost silently', async ({ browser }) => {
  const id = randomUUID();
  await saveRoutineAsOwner(id, 'Bendra', null);
  const a = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const b = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const pa = await a.newPage();
  const pb = await b.newPage();
  try {
    await signIn(pa);
    await signIn(pb);
    await openRoutines(pa);
    await openRoutines(pb);
    const nameOf = (p: Page) => p.getByRole('textbox', { name: lt.rout.nameLabel, exact: true });
    const serverName = async () => (await serverRoutines()).find((r) => r.id === id)!;

    for (const keep of ['theirs', 'mine'] as const) {
      const base = (await serverName()).name;
      await btn(pa, `${lt.rout.edit}: ${base}`).click();
      await nameOf(pa).fill(`A ${keep}`);
      await btn(pb, `${lt.rout.edit}: ${base}`).click();
      await nameOf(pb).fill(`B ${keep}`);
      await btn(pb, lt.rout.save).click();
      await savedAndSent(pb);
      expect((await serverName()).name).toBe(`B ${keep}`);

      // device A saves on top of an older revision: it is on A's phone, the server refuses to overwrite, the owner is asked
      await btn(pa, lt.rout.save).click();
      await expect(pa.getByText('⚠ ' + lt.rout.conflictTitle)).toBeVisible();
      // both versions are on screen and the server still has the other device's
      await expect(pa.getByText(`A ${keep} · `)).toBeVisible();
      await expect(pa.getByText(`B ${keep} · `)).toBeVisible();
      expect((await serverName()).name).toBe(`B ${keep}`);
      // the routine that is waiting for the choice cannot be edited meanwhile
      await expect(btn(pa, `${lt.rout.edit}: A ${keep}`)).toBeDisabled();
      if (keep === 'theirs') {
        await assertFits(pa, 44);
        await shot(pa, 'konfliktas');
        await btn(pa, lt.rout.keepTheirs).click();
        await expect(pa.getByRole('group', { name: `B ${keep}`, exact: true }).last()).toBeVisible({ timeout: 15_000 });
        expect((await serverName()).name).toBe(`B ${keep}`);
        await expect(pa.getByText(`A ${keep}`)).toHaveCount(0);
      } else {
        await btn(pa, lt.rout.keepMine).click();
        await expect(pa.getByRole('group', { name: `A ${keep}`, exact: true }).last()).toBeVisible({ timeout: 15_000 });
        await expect.poll(async () => (await serverName()).name, { timeout: 20_000 }).toBe(`A ${keep}`);
        await sentAll(pa);
      }
      await openRoutines(pb);
      await openRoutines(pa);
    }
  } finally {
    await a.close();
    await b.close();
  }
});

test('leaving unsaved changes (routine or exercise settings) asks first', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  const name = page.getByRole('textbox', { name: lt.rout.nameLabel, exact: true });
  const first = (await serverRoutines()).find((r) => r.archived_at === null)!;

  // no change: no question
  await btn(page, `${lt.rout.edit}: ${first.name}`).click();
  await btn(page, lt.rout.back).click();
  await expect(page.getByText(lt.leave.title)).toHaveCount(0);

  // changed: the back button asks; "stay" keeps the draft; the tab bar asks too; "leave" drops it
  await btn(page, `${lt.rout.edit}: ${first.name}`).click();
  await name.fill('Neišsaugota');
  await btn(page, lt.rout.back).click();
  await expectNotice(page.getByText(lt.leave.title), 'unclear', tokens.light);
  await assertFits(page, 44);
  await shot(page, 'perspejimas');
  await btn(page, lt.leave.stay).click();
  await expect(name).toHaveValue('Neišsaugota');
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await expectNotice(page.getByText(lt.leave.title), 'unclear', tokens.light);
  await btn(page, lt.leave.stay).click();
  await expect(name).toHaveValue('Neišsaugota');
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await btn(page, lt.leave.go).click();
  await expect(page.getByRole('textbox', { name: lt.hist.searchLabel, exact: true })).toBeVisible();
  expect((await serverRoutines()).some((r) => r.name === 'Neišsaugota')).toBe(false);

  // the same for exercise settings
  await openSettingsList(page);
  await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  await page.getByRole('textbox', { name: lt.exset.restLabel, exact: true }).fill('150');
  await btn(page, lt.exset.back).click();
  await expectNotice(page.getByText(lt.leave.title), 'unclear', tokens.light);
  await btn(page, lt.leave.go).click();
  await expect(page.getByRole('textbox', { name: lt.exset.search, exact: true })).toBeVisible();
  const { data } = await admin.from('train_exercise_settings').select('rest_s').eq('user_id', userId);
  expect(data ?? []).toHaveLength(0);
});

test('exercise settings: an empty field is the default (null, not 0); "back to the default" clears them', async ({ page }) => {
  await signIn(page);
  await openSettingsList(page);
  await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  await assertFits(page, 44);
  await shot(page, 'pratimo-nustatymai');
  const f = (label: string) => page.getByRole('textbox', { name: label, exact: true });
  await f(lt.exset.restLabel).fill('120');
  await f(lt.exset.rpeLabel).fill('8,5');
  await f(lt.exset.repMinLabel).fill('6');
  await f(lt.exset.repMaxLabel).fill('4');
  await expectNotice(page.getByText(lt.exset.invalid.repMax), 'error', tokens.light);
  await expect(btn(page, lt.exset.save)).toBeDisabled();
  await f(lt.exset.repMaxLabel).fill('10');
  await btn(page, lt.exset.save).click();
  await savedAndSent(page);
  const row = async () => (await admin.from('train_exercise_settings').select('*').eq('user_id', userId).eq('exercise_id', SQUAT).single()).data;
  expect(await row()).toMatchObject({ rest_s: 120, target_rpe: 8.5, rep_min: 6, rep_max: 10, step_kg: null, revision: 1 });
  expect(Number((await row())!.button_step_kg)).toBe(1.25);

  await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai su stanga');
  // the catalogue has other squats whose names contain this text: look inside the squat's own button
  await expect(btn(page, SQUAT_NAME)).toContainText(/poilsis 120 s · žingsnis 1,25 kg \(numatytasis\) · kartojimai 6–10 · RPE 8,5/);
  await btn(page, SQUAT_NAME).click();
  await btn(page, lt.exset.reset).click();
  for (const l of [lt.exset.restLabel, lt.exset.rpeLabel, lt.exset.repMinLabel, lt.exset.repMaxLabel]) await expect(f(l)).toHaveValue('');
  await btn(page, lt.exset.save).click();
  await savedAndSent(page);
  expect(await row()).toMatchObject({ rest_s: null, target_rpe: null, rep_min: null, rep_max: null, step_kg: null, revision: 2 });
  await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai su stanga');
  await expect(btn(page, SQUAT_NAME)).toContainText(/poilsis 90 s \(numatytasis\) · žingsnis 1,25 kg \(numatytasis\)/);
});

async function installOffline(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'allow' }); // the phone opens the app offline from the service worker
  const page = await context.newPage();
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);
  return { context, page };
}

test('offline: routines and settings come from the phone and CAN be changed: the changes wait on the phone and go once the connection returns', async ({ browser }) => {
  const offId = randomUUID();
  await saveRoutineAsOwner(offId, 'Be ryšio 0', null);
  const { context, page } = await installOffline(browser);
  try {
    await openRoutines(page);
    await expect(btn(page, `${lt.rout.edit}: Be ryšio 0`)).toBeEnabled();
    await openSettingsList(page);
    await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai');
    await expect(btn(page, SQUAT_NAME)).toBeEnabled();
    await page.waitForTimeout(500); // the copies are written just after the read

    await context.setOffline(true);
    await page.goto('/train');
    await expect(btn(page, lt.rout.open)).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('group', { name: 'Be ryšio 0', exact: true }).first()).toBeVisible({ timeout: 10_000 }); // Šiandien: from the copy
    await btn(page, lt.rout.open).first().click();
    await expect(page.getByRole('group', { name: 'Be ryšio 0', exact: true }).last()).toBeVisible();
    await expectNotice(page.getByText(/^Rodoma iš telefono, atnaujinta /), 'unclear', tokens.light, 5000);
    await expect(btn(page, lt.rout.create)).toBeEnabled();
    await expect(btn(page, `${lt.rout.edit}: Be ryšio 0`)).toBeEnabled();
    await assertFits(page, 44);
    await shot(page, 'be-rysio-rutinos');

    // an unsent change is replaced by a newer one (it never reached the server)
    const before = (await serverRoutines()).find((r) => r.id === offId)!;
    await btn(page, `${lt.rout.edit}: Be ryšio 0`).click();
    await field(page, lt.rout.nameLabel).fill('Be ryšio 1');
    await btn(page, lt.rout.save).click();
    await expect(page.getByText(lt.queue.savedOnPhone)).toBeVisible();
    await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();
    await expect(page.getByText(lt.queue.waitingOffline).first()).toBeVisible();
    await expect(page.getByRole('group', { name: 'Be ryšio 1', exact: true }).last()).toBeVisible(); // the phone shows what was done
    await btn(page, `${lt.rout.edit}: Be ryšio 1`).click();
    await field(page, lt.rout.nameLabel).fill('Be ryšio 2');
    await btn(page, lt.rout.save).click();
    await expect(page.getByText(lt.queue.savedOnPhone + lt.queue.savedReplacedSuffix)).toBeVisible();
    await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible(); // still ONE waiting change
    await assertFits(page, 44);
    await shot(page, 'be-rysio-laukia');
    expect((await serverRoutines()).find((r) => r.id === before.id)!.name).toBe('Be ryšio 0'); // the server has not seen any of it

    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await btn(page, lt.exset.open).click();
    await expectNotice(page.getByText(/^Rodoma iš telefono, atnaujinta /), 'unclear', tokens.light, 5000);
    await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai');
    await btn(page, SQUAT_NAME).click();
    await field(page, lt.exset.restLabel).fill('77');
    await btn(page, lt.exset.save).click();
    await expect(page.getByText(lt.queue.savedOnPhone)).toBeVisible();
    await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();

    // the connection returns: both are sent, once
    await context.setOffline(false);
    await expect.poll(async () => (await serverRoutines()).find((r) => r.id === before.id)!.name, { timeout: 20_000 }).toBe('Be ryšio 2');
    await expect.poll(async () => (await admin.from('train_exercise_settings').select('rest_s').eq('user_id', userId).eq('exercise_id', SQUAT).single()).data?.rest_s, { timeout: 20_000 }).toBe(77);
    await sentAll(page);
    expect((await serverRoutines()).find((r) => r.id === before.id)!.revision).toBe(before.revision + 1); // one write, not two
  } finally {
    await context.close();
  }
});

const faults = {
  'opening the storage fails': () => {
    indexedDB.open = () => {
      const req: Record<string, unknown> = { error: new DOMException('boom', 'UnknownError') };
      setTimeout(() => (req.onerror as ((e: unknown) => void) | undefined)?.({}), 0);
      return req as unknown as IDBOpenDBRequest;
    };
  },
  'the storage is full': () => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  },
  'opening the storage never answers': () => {
    indexedDB.open = () => ({}) as unknown as IDBOpenDBRequest;
  },
} as const;

for (const [name, fault] of Object.entries(faults)) {
  test(`${name}: routines and settings are still shown, the storage failure is told separately`, async ({ browser }) => {
    const context: BrowserContext = await browser.newContext({ viewport: { width: 360, height: 740 } });
    await context.addInitScript(fault);
    const page = await context.newPage();
    try {
      await signIn(page);
      await openRoutines(page);
      await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).last()).toBeVisible({ timeout: 12_000 });
      await expect(page.getByText(lt.hist.saveFailed)).toBeVisible({ timeout: 12_000 });
      await expect(btn(page, `${lt.rout.edit}: Kojų B`)).toBeEnabled();
      await openSettingsList(page);
      await expect(page.getByText(lt.hist.saveFailed).last()).toBeVisible({ timeout: 12_000 });
      await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai');
      await expect(btn(page, SQUAT_NAME)).toBeEnabled();
    } finally {
      await context.close();
    }
  });
}

test('signed in: the made-up trial workout is not shown, a real one writes nothing until it is finished with ticked sets', async ({ page }) => {
  const tables = ['train_workouts', 'train_workout_exercises', 'train_sets', 'train_cardio', 'train_routines', 'train_routine_exercises', 'train_exercise_settings'];
  const before = await Promise.all(tables.map(countRows));
  await signIn(page);
  // Šiandien: real routines and the real start button; no trial card, no other made-up numbers
  await page.getByRole('tab', { name: lt.tabs.today }).click();
  await expect(page.getByText(lt.trial.cardTitle, { exact: true })).toHaveCount(0);
  await expect(page.getByText(lt.trial.cardBody)).toHaveCount(0);
  await expect(page.getByText(lt.history.importSoon)).toHaveCount(0);
  await expect(page.getByText(lt.today.cardioTitle, { exact: true })).toHaveCount(0);
  await assertFits(page, 44);
  await shot(page, 'siandien');
  await btn(page, lt.live.startEmpty).click();
  await expect(page.getByText(lt.trial.banner, { exact: true })).toHaveCount(0);
  await expect(btn(page, lt.live.finish)).toBeVisible();
  await shot(page, 'bandymas');
  await btn(page, lt.live.cancel).click();
  await btn(page, lt.live.cancelYes).click();
  const after = await Promise.all(tables.map(countRows));
  expect(after).toEqual(before); // not one workout, exercise, set or cardio row
  // Pažanga shows only real numbers read from the server (never the made-up trial ones)
  await page.getByRole('tab', { name: lt.tabs.progress }).click();
  await expect(page.getByText('Atnaujinta', { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(lt.trial.cardTitle, { exact: true })).toHaveCount(0);
});

test('an error screen shows a short code; a missing table, view or function says the database is not updated', async ({ browser }) => {
  const reply = (code: string) => ({ status: 404, contentType: 'application/json', body: JSON.stringify({ code, message: 'Could not find the table sb_secret_hidden', details: null, hint: null }) });
  const cases: { code: string; title: string; open: (p: Page) => Promise<void>; pattern: RegExp }[] = [
    { code: 'PGRST205', title: shared.states.dbOutdatedTitle, pattern: /train_history_summary/, open: async (p) => { await p.getByRole('tab', { name: lt.tabs.history }).click(); } },
    { code: '42P01', title: shared.states.dbOutdatedTitle, pattern: /\/train_routines/, open: async (p) => { await p.getByRole('tab', { name: lt.tabs.today }).click(); await btn(p, lt.rout.open).first().click(); } },
    { code: 'PGRST202', title: shared.states.dbOutdatedTitle, pattern: /\/train_exercise_settings/, open: async (p) => { await p.getByRole('tab', { name: lt.tabs.settings }).click(); await btn(p, lt.exset.open).click(); } },
    { code: '42883', title: shared.states.dbOutdatedTitle, pattern: /\/train_exercise_settings/, open: async (p) => { await p.getByRole('tab', { name: lt.tabs.settings }).click(); await btn(p, lt.exset.open).click(); } },
    { code: 'PGRST100', title: shared.states.errorTitle, pattern: /\/train_exercise_settings/, open: async (p) => { await p.getByRole('tab', { name: lt.tabs.settings }).click(); await btn(p, lt.exset.open).click(); } },
  ];
  for (const c of cases) {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    try {
      await page.route(c.pattern, (route) => (route.request().method() === 'GET' ? route.fulfill({ ...reply(c.code), status: c.code === 'PGRST100' ? 400 : 404 }) : route.continue()));
      await signIn(page);
      await c.open(page);
      await expect(page.getByText(c.title, { exact: true }).last()).toBeVisible({ timeout: 20_000 });
      await expectNotice(page.getByText(c.title, { exact: true }).last(), 'error', tokens.light); // the error icon and colour, not only the words
      await expect(page.getByText(shared.states.errorCode(c.code)).last()).toBeVisible();
      await expect(page.getByText('sb_secret_hidden')).toHaveCount(0); // the message never reaches the screen
      if (c.code === 'PGRST205') await shot(page, 'baze-neatnaujinta');
      await assertFits(page, 44);
    } finally {
      await context.close();
    }
  }
});

const field = (page: Page, label: string) => page.getByRole('textbox', { name: label, exact: true });
const settingsEditor = async (page: Page, name: string, search: string) => {
  await openSettingsList(page);
  await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill(search);
  await btn(page, name).click();
};
const heldRoute = async (page: Page, pattern: RegExp) => {
  // the server writes the change, but the answer is held back until released (then it is lost)
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  let calls = 0;
  await page.route(pattern, async (route) => {
    calls++;
    if (calls === 1) {
      await route.fetch();
      await gate;
      await route.abort('connectionreset').catch(() => undefined);
    } else await route.continue();
  });
  return release;
};

test('exercise settings: after a lost answer the next change goes after it; each is written once', async ({ page }) => {
  await signIn(page);
  await settingsEditor(page, BENCH_NAME, 'stangos spaudimas');
  let calls = 0;
  await page.route(/\/rpc\/train_save_exercise_settings/, async (route) => {
    calls++;
    if (calls === 1) {
      await route.fetch();
      await route.abort('connectionreset');
    } else await route.continue();
  });
  await field(page, lt.exset.restLabel).fill('120');
  await btn(page, lt.exset.save).click();
  await expect(page.getByText(lt.queue.savedSending)).toBeVisible();
  await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible(); // the answer did not come
  await expect.poll(async () => (await admin.from('train_exercise_settings').select('rest_s').eq('user_id', userId).eq('exercise_id', BENCH).single()).data?.rest_s).toBe(120);
  await expect(page.getByText(lt.exset.conflictTitle)).toHaveCount(0);

  // editing is not locked
  await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('stangos spaudimas');
  await btn(page, BENCH_NAME).click();
  await expect(field(page, lt.exset.restLabel)).toHaveValue('120'); // the phone shows what was typed
  await field(page, lt.exset.restLabel).fill('150');
  await btn(page, lt.exset.save).click();
  await expect(page.getByText(lt.queue.savedSending)).toBeVisible();
  await sentAll(page);
  const row = (await admin.from('train_exercise_settings').select('rest_s,revision').eq('user_id', userId).eq('exercise_id', BENCH).single()).data;
  expect(row).toMatchObject({ rest_s: 150, revision: 2 }); // the 120 was written once, the 150 once
});

test('saving is at once on the phone even when the server is slow; the server gets it afterwards, exactly what was typed', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  await btn(page, lt.rout.create).click();
  await field(page, lt.rout.nameLabel).fill('Lėtas serveris');
  await btn(page, lt.rout.addExercise).click();
  await field(page, lt.rout.pickSearch).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  await page.route(/\/rpc\/train_save_routine/, async (route) => {
    const r = await route.fetch();
    await new Promise((x) => setTimeout(x, 2500));
    await route.fulfill({ response: r });
  });
  await btn(page, lt.rout.save).click();
  // the editor is closed and the owner can go on, while the server is still answering
  await expect(page.getByText(lt.queue.savedSending)).toBeVisible({ timeout: 2000 });
  await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();
  await expect(btn(page, lt.rout.create)).toBeEnabled();
  await sentAll(page);
  await page.unroute(/\/rpc\/train_save_routine/);
  const mine = (await serverRoutines()).filter((r) => r.name === 'Lėtas serveris');
  expect(mine).toHaveLength(1);
  expect(mine[0].exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[SQUAT, null]]); // never 0

  // the same for the exercise settings
  await settingsEditor(page, SQUAT_NAME, 'pritupimai su stanga');
  await page.route(/\/rpc\/train_save_exercise_settings/, async (route) => {
    const r = await route.fetch();
    await new Promise((x) => setTimeout(x, 2500));
    await route.fulfill({ response: r });
  });
  await field(page, lt.exset.restLabel).fill('100');
  await btn(page, lt.exset.save).click();
  await expect(page.getByText(lt.queue.savedSending).last()).toBeVisible({ timeout: 2000 });
  await expect.poll(async () => (await admin.from('train_exercise_settings').select('rest_s').eq('user_id', userId).eq('exercise_id', SQUAT).maybeSingle()).data?.rest_s, { timeout: 20_000 }).toBe(100);
  await sentAll(page);
});

test('no answer within 15 seconds: the change stays on the phone as sent, and is sent again later without a second write', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await openRoutines(page);
  await btn(page, lt.rout.create).click();
  await field(page, lt.rout.nameLabel).fill('Riba');
  await btn(page, lt.rout.addExercise).click();
  await field(page, lt.rout.pickSearch).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  const release = await heldRoute(page, /\/rpc\/train_save_routine/);
  await btn(page, lt.rout.save).click();
  await expect(page.getByText(lt.queue.savedSending)).toBeVisible();
  await expect(page.getByText(lt.queue.sending)).toBeVisible();
  // no answer: after 15 s the send is given up for now, the change keeps waiting (the server did write it), and it is sent
  // again by itself; the server says "duplicate", so there is still one routine
  await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();
  await expect.poll(async () => (await serverRoutines()).filter((r) => r.name === 'Riba').length).toBe(1);
  await expect(page.getByText(/Laukia išsiuntimo/)).toHaveCount(0, { timeout: 50_000 });
  release();
  const mine = (await serverRoutines()).filter((r) => r.name === 'Riba');
  expect(mine).toHaveLength(1);
  expect(mine[0].revision).toBe(1);
});

test('an archive or a restore with no answer within 15 seconds waits on the phone and is sent again once', async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page);
  await openRoutines(page);
  const rev = async () => (await serverRoutines()).find((r) => r.name === 'Riba')!;
  const before = await rev();
  let release = await heldRoute(page, /\/rpc\/train_set_routine_archived/);
  await btn(page, `${lt.rout.archive}: Riba`).click();
  await expect(btn(page, `${lt.rout.restore}: Riba`)).toBeVisible(); // the phone shows it as done at once
  await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();
  await expect.poll(async () => (await rev()).archived_at).not.toBeNull(); // written
  await expect(page.getByText(/Laukia išsiuntimo/)).toHaveCount(0, { timeout: 50_000 }); // sent again by itself
  release();
  expect((await rev()).revision).toBe(before.revision + 1); // one step, not two

  await page.unroute(/\/rpc\/train_set_routine_archived/);
  release = await heldRoute(page, /\/rpc\/train_set_routine_archived/);
  await btn(page, `${lt.rout.restore}: Riba`).click();
  await expect(btn(page, `${lt.rout.archive}: Riba`)).toBeVisible();
  await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible();
  await expect(page.getByText(/Laukia išsiuntimo/)).toHaveCount(0, { timeout: 50_000 });
  release();
  const after = await rev();
  expect(after.archived_at).toBeNull();
  expect(after.revision).toBe(before.revision + 2);
});

test('Šiandien follows the routines screen without a reload: create, archive, restore', async ({ page }) => {
  await signIn(page);
  // Šiandien is read first (it stays mounted behind the other tabs)
  await expect(page.getByText(lt.trial.realTitle, { exact: true }).first()).toBeVisible();
  await openRoutines(page);
  const groups = (name: string) => page.getByRole('group', { name, exact: true });
  await btn(page, lt.rout.create).click();
  await field(page, lt.rout.nameLabel).fill('Sinchronas');
  await btn(page, lt.rout.save).click();
  await savedAndSent(page);
  await expect(groups('Sinchronas')).toHaveCount(2); // the list and Šiandien
  await page.getByRole('tab', { name: lt.tabs.today }).click();
  await expect(groups('Sinchronas').first()).toBeVisible();
  await openRoutines(page);

  await btn(page, `${lt.rout.archive}: Sinchronas`).click();
  await expect(btn(page, `${lt.rout.restore}: Sinchronas`)).toBeVisible();
  await expect(groups('Sinchronas')).toHaveCount(1); // only in the archived list; Šiandien dropped it
  await btn(page, `${lt.rout.restore}: Sinchronas`).click();
  await expect(btn(page, `${lt.rout.archive}: Sinchronas`)).toBeVisible();
  await expect(groups('Sinchronas')).toHaveCount(2);
});

test('a routine made from a workout goes to the end of the list, not to the top', async ({ page }) => {
  await signIn(page);
  const before = (await admin.from('train_routines').select('position').eq('user_id', userId)).data as { position: number }[];
  const max = Math.max(...before.map((r) => r.position));
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await btn(page, '2025').click();
  await btn(page, /^birželis/).click();
  await btn(page, `${lt.history.open}: 2025-06-14 Kojų diena`).click();
  await btn(page, lt.rout.fromWorkout).click();
  await field(page, lt.rout.nameLabel).fill('Paskutinė');
  await btn(page, lt.rout.save).click();
  await savedAndSent(page);
  const made = (await admin.from('train_routines').select('position').eq('user_id', userId).eq('name', 'Paskutinė').single()).data as { position: number };
  expect(made.position).toBe(max + 1);
});

async function routineFromWorkoutClick(page: Page) {
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  if (!(await btn(page, lt.rout.fromWorkout).isVisible())) {
    // the workout is not open yet (the history screen keeps what was open the last time)
    await btn(page, '2025').click();
    await btn(page, /^birželis/).click();
    await btn(page, `${lt.history.open}: 2025-06-14 Kojų diena`).click();
  }
  await btn(page, lt.rout.fromWorkout).click();
}
const READS = /\/rest\/v1\/train_routines\?/;
const goOnline = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

test('an open routine from a workout keeps its draft when the list can no longer be read', async ({ page }) => {
  await signIn(page);
  await routineFromWorkoutClick(page);
  const name = field(page, lt.rout.nameLabel);
  await expect(name).toBeVisible();
  await name.fill('Juodraštis išlieka');

  // the connection drops: the refresh fails
  await page.route(READS, (route) => route.fulfill({ status: 400, json: { message: 'down' } }));
  const failed = page.waitForResponse((r) => READS.test(r.url()));
  await goOnline(page);
  await failed;
  await page.waitForTimeout(500);
  await expect(name).toHaveValue('Juodraštis išlieka');
  await expect(btn(page, lt.rout.cancel)).toBeVisible();

  // it comes back: still the same draft, not the workout's name
  await page.unroute(READS);
  const read = page.waitForResponse((r) => READS.test(r.url()));
  await goOnline(page);
  await read;
  await page.waitForTimeout(500);
  await expect(name).toHaveValue('Juodraštis išlieka');
  await btn(page, lt.rout.save).click();
  await savedAndSent(page);
  expect((await serverRoutines()).filter((r) => r.name === 'Juodraštis išlieka')).toHaveLength(1);
});

test('a routine from a workout while the list cannot be read: it says why, can be cancelled, and opens by itself when the connection returns', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  const before = (await serverRoutines()).length;
  await page.route(READS, (route) => route.fulfill({ status: 400, json: { message: 'down' } }));
  const failed = page.waitForResponse((r) => READS.test(r.url()));
  await goOnline(page);
  await failed;
  await expectNotice(page.getByText(lt.hist.refreshFailed), 'unclear', tokens.light);

  await routineFromWorkoutClick(page);
  await expectNotice(page.getByText(lt.rout.seedWaitTitle, { exact: true }), 'unclear', tokens.light);
  await expect(field(page, lt.rout.nameLabel)).toHaveCount(0);
  await assertFits(page, 44);
  await btn(page, lt.rout.seedCancel).click();
  await expect(page.getByText(lt.rout.seedWaitTitle, { exact: true })).toHaveCount(0);
  await expect(field(page, lt.rout.nameLabel)).toHaveCount(0);

  // again, and this time the connection returns
  await routineFromWorkoutClick(page);
  await expectNotice(page.getByText(lt.rout.seedWaitTitle, { exact: true }), 'unclear', tokens.light);
  await page.unroute(READS);
  await goOnline(page);
  await expect(field(page, lt.rout.nameLabel)).toHaveValue('Kojų diena', { timeout: 15_000 });
  await btn(page, lt.rout.cancel).click();
  expect((await serverRoutines()).length).toBe(before); // nothing was saved by any of this
});

test('a change whose answer was lost is already on the phone: leaving the editor needs no question and nothing is lost', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  await btn(page, lt.rout.create).click();
  await field(page, lt.rout.nameLabel).fill('Išėjimas');
  await btn(page, lt.rout.addExercise).click();
  await field(page, lt.rout.pickSearch).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  let calls = 0;
  await page.route(/\/rpc\/train_save_routine/, async (route) => {
    calls++;
    if (calls === 1) {
      await route.fetch(); // written...
      await route.abort('connectionreset'); // ...and the answer is lost
    } else await route.continue();
  });
  await btn(page, lt.rout.save).click();
  await expect(page.getByText(lt.queue.savedSending)).toBeVisible();
  await expect(page.getByText(lt.leave.title)).toHaveCount(0); // the editor closed by itself
  await expect(page.getByRole('group', { name: 'Išėjimas', exact: true }).last()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Laukia išsiuntimo/)).toHaveCount(0, { timeout: 40_000 }); // sent again by itself
  expect((await serverRoutines()).filter((r) => r.name === 'Išėjimas')).toHaveLength(1);
});

test('cardio in a routine: the "Kardio" filter, no set count, saved on the server with sets null; the line after saving is "sent", not "will be sent"', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  await btn(page, lt.rout.create).click();
  await field(page, lt.rout.nameLabel).fill('Su kardio');
  await btn(page, lt.rout.addExercise).click();
  // strength first, then cardio through the filter
  await field(page, lt.rout.pickSearch).fill('stangos spaudimas gulint');
  await btn(page, BENCH_NAME).click();
  await btn(page, lt.rout.addExercise).click();
  await field(page, lt.rout.pickSearch).fill('begimas');
  await expect(page.getByText(lt.rout.pickNone)).toBeVisible(); // cardio is hidden until it is asked for
  await btn(page, lt.rout.cardioFilter).click();
  await expect(btn(page, lt.rout.cardioFilter)).toHaveAttribute('aria-pressed', 'true');
  await assertFits(page, 44);
  await shot(page, 'kardio-pasirinkimas');
  await btn(page, 'Bėgimas').first().click();
  // the cardio row has the tag and no set buttons
  await expect(page.getByText(`2. Bėgimas`)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Bėgimas', exact: true }).getByText(lt.rout.cardioTag, { exact: true })).toBeVisible();
  await expect(btn(page, `${lt.rout.plus}: Bėgimas`)).toHaveCount(0);
  await expect(btn(page, `${lt.rout.plus}: ${BENCH_NAME}`)).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'kardio-rutina');
  await btn(page, lt.rout.save).click();

  // online: once it has been sent the line says so, and the offline wording is gone
  await expect(page.getByText(lt.queue.savedSent)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(lt.queue.savedOnPhone)).toHaveCount(0);
  await sentAll(page);
  const row = (await serverRoutines()).find((r) => r.name === 'Su kardio')!;
  expect(row.exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[BENCH, null], [RUNNING, null]]);
  await expect(page.getByText('Bėgimas · ' + lt.rout.cardioTag).first()).toBeVisible();
});
