import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { lt as shared } from '../src/i18n/lt';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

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
  await expect(page.getByText(lt.rout.skippedCardio('Bėgimas'))).toBeVisible();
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
  await expect(page.getByText(lt.rout.saved, { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Kojų A', exact: true }).last()).toBeVisible();
  let rows = await serverRoutines();
  expect(rows).toHaveLength(1);
  expect(rows[0].exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[SQUAT, 3], [BENCH, null]]);
  await shot(page, 'sarasas');

  // order, set count, name
  await btn(page, `${lt.rout.edit}: Kojų A`).click();
  await btn(page, `${lt.rout.down}: ${SQUAT_NAME}`).click();
  await btn(page, `${lt.rout.plus}: ${SQUAT_NAME}`).click();
  await name.fill('Kojų B');
  await btn(page, lt.rout.save).click();
  await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).last()).toBeVisible();
  rows = await serverRoutines();
  expect(rows[0].name).toBe('Kojų B');
  expect(rows[0].revision).toBe(2);
  expect(rows[0].exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[BENCH, null], [SQUAT, 4]]);

  // archive and restore
  await btn(page, `${lt.rout.archive}: Kojų B`).click();
  await expect(page.getByText(lt.rout.archivedTitle)).toBeVisible();
  await expect(btn(page, `${lt.rout.restore}: Kojų B`)).toBeVisible();
  expect((await serverRoutines())[0].archived_at).not.toBeNull();
  await btn(page, `${lt.rout.restore}: Kojų B`).click();
  await expect(btn(page, `${lt.rout.archive}: Kojų B`)).toBeVisible();
  expect((await serverRoutines())[0].archived_at).toBeNull();

  // after a reload everything is still there, in the new order
  await page.reload();
  await openRoutines(page);
  await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).last()).toBeVisible();
  const lines = await page.getByText(/ · (\d+ serij(a|os|ų)|serijų skaičius nenurodytas)$/).allTextContents();
  expect(lines).toEqual([`${BENCH_NAME} · ${lt.rout.sets(null)}`, `${SQUAT_NAME} · ${lt.rout.sets(4)}`]);
  await expect(btn(page, `${lt.rout.edit}: Kojų B`)).toBeEnabled();
  // Šiandien shows the real routine, and starting from it is not offered
  await page.getByRole('tab', { name: lt.tabs.today }).click();
  await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).first()).toBeVisible();
  await expect(btn(page, lt.live.startRoutineLabel('Kojų B'))).toBeVisible(); // a routine starts a workout
});

test('the answer is lost after saving: trying again leaves one routine with the latest changes', async ({ page }) => {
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
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle)).toBeVisible();
  expect((await serverRoutines()).filter((r) => r.name === 'Nauja')).toHaveLength(1); // it was written
  await assertFits(page, 44);
  await shot(page, 'neaisku-ar-issaugota');

  // more changes before trying again
  await page.getByRole('textbox', { name: lt.rout.nameLabel, exact: true }).fill('Nauja 2');
  await btn(page, lt.rout.unsureRetry).click();
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle)).toHaveCount(0); // answered; the notice itself may contain the word "saved"
  await expect.poll(async () => (await serverRoutines()).filter((r) => r.name.startsWith('Nauja')).map((r) => r.name)).toEqual(['Nauja 2']);
  const mine = (await serverRoutines()).filter((r) => r.name.startsWith('Nauja'));
  expect(mine).toHaveLength(1); // not two routines
  expect(mine[0].name).toBe('Nauja 2'); // the latest
  expect(mine[0].revision).toBe(2);
  expect(mine[0].exercises.map((e) => [e.exercise_id, e.sets])).toEqual([[SQUAT, 3]]);
  await expect(page.getByRole('group', { name: 'Nauja 2', exact: true }).last()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Nauja', exact: true })).toHaveCount(0);

  // and with no more changes: the lost answer is simply answered "duplicate"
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
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle)).toBeVisible();
  await btn(page, lt.rout.unsureRetry).click();
  await expect(page.getByText(lt.rout.saved, { exact: true })).toBeVisible();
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
      await expect(pb.getByText(lt.rout.saved, { exact: true })).toBeVisible();
      expect((await serverName()).name).toBe(`B ${keep}`);

      await btn(pa, lt.rout.save).click();
      await expect(pa.getByText('⚠ ' + lt.rout.conflictTitle)).toBeVisible();
      // both versions are on screen and the server still has the other device's
      await expect(pa.getByText(`A ${keep} · `)).toBeVisible();
      await expect(pa.getByText(`B ${keep} · `)).toBeVisible();
      expect((await serverName()).name).toBe(`B ${keep}`);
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
        expect((await serverName()).name).toBe(`A ${keep}`);
        // the other device is told the same way when it saves on top of this
        await pb.reload();
      }
      if (keep === 'theirs') await pb.reload().then(() => openRoutines(pb));
      else await openRoutines(pb);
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
  await expect(page.getByText('⚠ ' + lt.leave.title)).toHaveCount(0);

  // changed: the back button asks; "stay" keeps the draft; the tab bar asks too; "leave" drops it
  await btn(page, `${lt.rout.edit}: ${first.name}`).click();
  await name.fill('Neišsaugota');
  await btn(page, lt.rout.back).click();
  await expect(page.getByText('⚠ ' + lt.leave.title)).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'perspejimas');
  await btn(page, lt.leave.stay).click();
  await expect(name).toHaveValue('Neišsaugota');
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await expect(page.getByText('⚠ ' + lt.leave.title)).toBeVisible();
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
  await expect(page.getByText('⚠ ' + lt.leave.title)).toBeVisible();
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
  await expect(page.getByText('⚠ ' + lt.exset.invalid.repMax)).toBeVisible();
  await expect(btn(page, lt.exset.save)).toBeDisabled();
  await f(lt.exset.repMaxLabel).fill('10');
  await btn(page, lt.exset.save).click();
  await expect(page.getByText(lt.exset.saved, { exact: true })).toBeVisible();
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
  await expect(page.getByText(lt.exset.saved, { exact: true })).toBeVisible();
  expect(await row()).toMatchObject({ rest_s: null, target_rpe: null, rep_min: null, rep_max: null, step_kg: null, revision: 2 });
  await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai su stanga');
  await expect(btn(page, SQUAT_NAME)).toContainText(/poilsis 90 s \(numatytasis\) · žingsnis 1,25 kg \(numatytasis\)/);
});

async function installOffline(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);
  return { context, page };
}

test('offline: routines and settings come from the phone and cannot be changed, with an explanation', async ({ browser }) => {
  const { context, page } = await installOffline(browser);
  try {
    await openRoutines(page);
    await expect(btn(page, `${lt.rout.edit}: Kojų B`)).toBeEnabled();
    await openSettingsList(page);
    await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai');
    await expect(btn(page, SQUAT_NAME)).toBeEnabled();
    await page.waitForTimeout(500); // the copies are written just after the read

    await context.setOffline(true);
    await page.goto('/train');
    await expect(btn(page, lt.rout.open)).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).first()).toBeVisible({ timeout: 10_000 }); // Šiandien: from the copy
    await btn(page, lt.rout.open).first().click();
    await expect(page.getByRole('group', { name: 'Kojų B', exact: true }).last()).toBeVisible();
    await expect(page.getByText(/^⚠ Rodoma iš telefono, atnaujinta /)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('⚠ ' + lt.rout.offlineTitle)).toBeVisible();
    await expect(page.getByText(lt.rout.offlineBody)).toBeVisible();
    await expect(btn(page, lt.rout.create)).toBeDisabled();
    await expect(btn(page, `${lt.rout.edit}: Kojų B`)).toBeDisabled();
    await expect(btn(page, `${lt.rout.archive}: Kojų B`)).toBeDisabled();
    await assertFits(page, 44);
    await shot(page, 'be-rysio-rutinos');

    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await btn(page, lt.exset.open).click();
    await expect(page.getByText(/^⚠ Rodoma iš telefono, atnaujinta /)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('⚠ ' + lt.exset.offlineTitle)).toBeVisible();
    await page.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('pritupimai');
    await expect(btn(page, SQUAT_NAME)).toBeDisabled();
    await assertFits(page, 44);
    await shot(page, 'be-rysio-nustatymai');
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
      await expect(page.getByText(lt.rout.offlineTitle)).toHaveCount(0);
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
  // Pažanga shows no made-up charts
  await page.getByRole('tab', { name: lt.tabs.progress }).click();
  await expect(page.getByText(lt.trial.progressTitle)).toBeVisible();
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
      await expect(page.getByText('⚠ ' + c.title).last()).toBeVisible({ timeout: 20_000 });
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

test('exercise settings: what was typed after a lost answer survives a list refresh, and is saved on "try again"', async ({ page }) => {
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
  await expect(page.getByText('⚠ ' + lt.exset.unsureTitle)).toBeVisible();
  await field(page, lt.exset.restLabel).fill('150');

  // the connection returns: the list is read again, behind the open editor
  const read = page.waitForResponse((r) => /train_exercise_settings/.test(r.url()) && r.request().method() === 'GET');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await read;
  await page.waitForTimeout(500);
  await expect(field(page, lt.exset.restLabel)).toHaveValue('150');
  await expect(page.getByText('⚠ ' + lt.exset.unsureTitle)).toBeVisible();

  await btn(page, lt.exset.unsureRetry).click();
  await expect(page.getByText(lt.exset.saved, { exact: true })).toBeVisible();
  const row = (await admin.from('train_exercise_settings').select('rest_s,revision').eq('user_id', userId).eq('exercise_id', BENCH).single()).data;
  expect(row).toMatchObject({ rest_s: 150, revision: 2 }); // the 120 was written once, the 150 once
});

test('everything is locked while saving; the typed content is what is saved', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  await btn(page, lt.rout.create).click();
  await field(page, lt.rout.nameLabel).fill('Užrakinta');
  await btn(page, lt.rout.addExercise).click();
  await field(page, lt.rout.pickSearch).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  await page.route(/\/rpc\/train_save_routine/, async (route) => {
    const r = await route.fetch();
    await new Promise((x) => setTimeout(x, 2500));
    await route.fulfill({ response: r });
  });
  await btn(page, lt.rout.save).click();
  await expect(btn(page, lt.rout.saving)).toBeDisabled();
  await expect(field(page, lt.rout.nameLabel)).not.toBeEditable();
  for (const n of [`${lt.rout.plus}: ${SQUAT_NAME}`, `${lt.rout.minus}: ${SQUAT_NAME}`, `${lt.rout.remove}: ${SQUAT_NAME}`, `${lt.rout.up}: ${SQUAT_NAME}`, lt.rout.addExercise, lt.rout.back, lt.rout.cancel]) {
    await expect(btn(page, n)).toBeDisabled();
  }
  await expect(page.getByText(lt.rout.saved, { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.unroute(/\/rpc\/train_save_routine/);
  const mine = (await serverRoutines()).filter((r) => r.name === 'Užrakinta');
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
  await expect(btn(page, lt.exset.saving)).toBeDisabled();
  for (const l of [lt.exset.restLabel, lt.exset.repMinLabel, lt.exset.repMaxLabel, lt.exset.rpeLabel, lt.exset.buttonStepLabel, lt.exset.equipStepLabel]) {
    await expect(field(page, l)).not.toBeEditable();
  }
  for (const n of [lt.exset.reset, lt.exset.back, lt.rout.cancel]) await expect(btn(page, n)).toBeDisabled();
  await expect(page.getByText(lt.exset.saved, { exact: true })).toBeVisible({ timeout: 15_000 });
  const row = (await admin.from('train_exercise_settings').select('rest_s').eq('user_id', userId).eq('exercise_id', SQUAT).single()).data;
  expect(row).toMatchObject({ rest_s: 100 });
});

test('no answer within 15 seconds: "unsure whether saved" (routine), and trying again saves nothing twice', async ({ page }) => {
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
  await expect(btn(page, lt.rout.saving)).toBeVisible();
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle)).toBeVisible({ timeout: 25_000 });
  expect((await serverRoutines()).filter((r) => r.name === 'Riba')).toHaveLength(1); // it was written
  release();
  await btn(page, lt.rout.unsureRetry).click();
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle)).toHaveCount(0); // answered; the notice itself may contain the word "saved"
  const mine = (await serverRoutines()).filter((r) => r.name === 'Riba');
  expect(mine).toHaveLength(1);
  expect(mine[0].revision).toBe(1);
});

test('no answer within 15 seconds to an archive or a restore: unsure, with "try again"', async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page);
  await openRoutines(page);
  const rev = async () => (await serverRoutines()).find((r) => r.name === 'Riba')!;
  const before = await rev();
  let release = await heldRoute(page, /\/rpc\/train_set_routine_archived/);
  await btn(page, `${lt.rout.archive}: Riba`).click();
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle + ': Riba')).toBeVisible({ timeout: 25_000 });
  expect((await rev()).archived_at).not.toBeNull(); // written
  release();
  await btn(page, lt.rout.unsureRetry).click();
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle + ': Riba')).toHaveCount(0);
  await expect(btn(page, `${lt.rout.restore}: Riba`)).toBeVisible();
  expect((await rev()).revision).toBe(before.revision + 1); // one step, not two

  await page.unroute(/\/rpc\/train_set_routine_archived/);
  release = await heldRoute(page, /\/rpc\/train_set_routine_archived/);
  await btn(page, `${lt.rout.restore}: Riba`).click();
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle + ': Riba')).toBeVisible({ timeout: 25_000 });
  release();
  await btn(page, lt.rout.unsureRetry).click();
  await expect(btn(page, `${lt.rout.archive}: Riba`)).toBeVisible();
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
  await expect(page.getByText(lt.rout.saved, { exact: true })).toBeVisible();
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
  await expect(page.getByText(lt.rout.saved, { exact: true })).toBeVisible();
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
  await expect(page.getByText(lt.rout.saved, { exact: true })).toBeVisible();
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
  await expect(page.getByText('⚠ ' + lt.hist.refreshFailed)).toBeVisible();

  await routineFromWorkoutClick(page);
  await expect(page.getByText('⚠ ' + lt.rout.seedWaitTitle)).toBeVisible();
  await expect(field(page, lt.rout.nameLabel)).toHaveCount(0);
  await assertFits(page, 44);
  await btn(page, lt.rout.seedCancel).click();
  await expect(page.getByText('⚠ ' + lt.rout.seedWaitTitle)).toHaveCount(0);
  await expect(field(page, lt.rout.nameLabel)).toHaveCount(0);

  // again, and this time the connection returns
  await routineFromWorkoutClick(page);
  await expect(page.getByText('⚠ ' + lt.rout.seedWaitTitle)).toBeVisible();
  await page.unroute(READS);
  await goOnline(page);
  await expect(field(page, lt.rout.nameLabel)).toHaveValue('Kojų diena', { timeout: 15_000 });
  await btn(page, lt.rout.cancel).click();
  expect((await serverRoutines()).length).toBe(before); // nothing was saved by any of this
});

test('leaving an "unsure whether saved" routine asks first, and the list then shows what the server wrote', async ({ page }) => {
  await signIn(page);
  await openRoutines(page);
  await btn(page, lt.rout.create).click();
  await field(page, lt.rout.nameLabel).fill('Išėjimas');
  await btn(page, lt.rout.addExercise).click();
  await field(page, lt.rout.pickSearch).fill('pritupimai su stanga');
  await btn(page, SQUAT_NAME).click();
  await page.route(/\/rpc\/train_save_routine/, async (route) => {
    await route.fetch(); // written...
    await route.abort('connectionreset'); // ...and the answer is lost
  });
  await btn(page, lt.rout.save).click();
  await expect(page.getByText('⚠ ' + lt.rout.unsureTitle)).toBeVisible();
  await page.unroute(/\/rpc\/train_save_routine/);

  await btn(page, lt.rout.cancel).click();
  await expect(page.getByText(lt.leave.title)).toBeVisible(); // not closed silently
  await btn(page, lt.leave.go).click();
  await expect(page.getByRole('group', { name: 'Išėjimas', exact: true }).last()).toBeVisible({ timeout: 15_000 });
  expect((await serverRoutines()).filter((r) => r.name === 'Išėjimas')).toHaveLength(1);
});
