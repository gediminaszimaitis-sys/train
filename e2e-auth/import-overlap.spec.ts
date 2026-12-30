import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR, expectNotice } from '../e2e/helpers';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-1.4 PR 3: a Hevy workout that overlaps a TRAIN workout (on the server, or finished on this phone and not sent)
// is left out unless the owner chooses it. Local Supabase, fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
let email = '';
let userId = '';
const made: string[] = [];
async function newUser() {
  email = `persidengia-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  made.push(userId);
}
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const HARNESS = `/train/saugyklos-bandymas?pratimai=${uuidV5('exercise:Squat (Barbell)', SEED)},${uuidV5('exercise:Bench Press (Barbell)', SEED)}`;

const HEADER = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"\n';
const row = (title: string, start: string, end: string) => `"${title}","${start}","${end}","","Plank",,"",0,"normal",,,,60,\n`;
const vilnius = (d: Date) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vilnius', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g('day')} ${g('month')} ${g('year')}, ${g('hour')}:${g('minute')}`;
};
const file = (text: string) => ({ name: 'hevy.csv', mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.afterAll(async () => {
  for (const id of made) await admin.auth.admin.deleteUser(id);
});

const hevyKeys = async () =>
  ((await admin.from('train_workouts_live').select('external_key').eq('user_id', userId).eq('source', 'hevy')).data ?? []).map((r) => r.external_key as string).sort();

async function signIn(page: Page) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startEmpty)).toBeVisible({ timeout: 15_000 });
}

test('a Hevy workout that overlaps a TRAIN one (server or still on the phone) is left out by default; the owner can choose it; the check table does not count it as an error', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const scheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    await newUser(); // a fresh user for each theme
    await signIn(page);

    // 1. a TRAIN workout on the server: 17:30–18:20 on 1 Apr 2026 (Vilnius)
    const client = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
    const plank = uuidV5('exercise:Plank', SEED);
    const trainOnServer = async (start: string, end: string) => {
      const { data, error } = await client.rpc('train_save_workout', {
        p: {
          change_id: randomUUID(), base_revision: null,
          workout: { id: randomUUID(), name: 'Mano treniruotė', status: 'done', started_at: start, ended_at: end, source: 'train' },
          exercises: [{ id: randomUUID(), exercise_id: plank, position: 0, sets: [{ id: randomUUID(), position: 0, set_type: 'normal', duration_s: 60, completed_at: start }] }],
          cardio: [],
        },
      });
      expect(error).toBeNull();
      expect(data.result).toBe('saved');
    };
    await trainOnServer('2026-04-01T14:30:00Z', '2026-04-01T15:20:00Z'); // 17:30–18:20 Vilnius (EEST, UTC+3)
    await trainOnServer('2026-04-04T14:30:00Z', '2026-04-04T15:20:00Z');

    // 2. a TRAIN workout that is only on this phone: finished while the save function cannot be reached
    await page.route('**/rest/v1/rpc/train_save_workout', (route) => (route.request().postData() ?? '').includes('"source":"hevy"') ? route.continue() : route.abort('connectionreset')); // only TRAIN's own workouts stay on the phone
    await page.goto(HARNESS);
    await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
    await btn(page, lt.harness.start).click();
    await expect(page.getByText('Būsena: saved')).toBeVisible();
    await btn(page, 'Pažymėti 1.1').click();
    await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();
    await btn(page, lt.harness.finish).click();
    await expect(btn(page, lt.harness.start)).toBeVisible();
    // proof that it really is only on the phone: the server has just the two it was given
    expect((await admin.from('train_workouts').select('id').eq('user_id', userId).eq('source', 'train')).data).toHaveLength(2);
    const now = new Date();
    const around = (m: number) => vilnius(new Date(now.getTime() + m * 60_000));

    // 3. the file: A overlaps the server one, B the one on the phone, C overlaps nothing, D overlaps the second server one
    const csv = HEADER
      + row('A sutampa su serverio', '1 Apr 2026, 18:00', '1 Apr 2026, 18:40')
      + row('B sutampa su telefono', around(-20), around(20))
      + row('C niekam nesutampa', '2 Apr 2026, 09:00', '2 Apr 2026, 09:40')
      + row('D sutampa, bet importuoti', '4 Apr 2026, 18:00', '4 Apr 2026, 18:40');
    await page.goto('/train/importas');
    await expect(page.getByText(lt.hevy.idleTitle, { exact: true })).toBeVisible({ timeout: 15_000 });
    const chooser = page.waitForEvent('filechooser');
    await btn(page, lt.hevy.pickFile).click();
    await (await chooser).setFiles(file(csv));

    await expect(page.getByText(lt.hevy.overlapTitle(3))).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(lt.hevy.summaryNew(1, 4))).toBeVisible(); // only C by default
    await expect(page.getByText(lt.hevy.summarySkipped(3))).toBeVisible();
    await expect(page.getByText(/\(telefone, dar neišsiųsta\)/)).toBeVisible();
    await expect(page.getByText(lt.hevy.overlapWillSkip, { exact: true })).toHaveCount(3);
    await assertFits(page, 44);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.4-hevy-persidengia-${scheme}.png`, fullPage: true });

    // D is chosen
    // the overlaps are in time order: A (1 Apr), D (4 Apr), B (now); D is the second
    await btn(page, lt.hevy.overlapImport).nth(1).click();
    await expect(page.getByText(lt.hevy.summaryNew(2, 4))).toBeVisible();
    await expect(page.getByText(lt.hevy.summarySkipped(2))).toBeVisible();
    await expect(page.getByText(lt.hevy.overlapWillImport, { exact: true })).toHaveCount(1);

    await btn(page, lt.hevy.importButton).click();
    await expectNotice(page.getByText(lt.hevy.doneTitle), 'ok', undefined, 30_000);
    await expect(page.getByText(lt.hevy.verifyOk)).toBeVisible(); // skipped ones are not a difference
    await expect(page.getByText(lt.hevy.verifyBad)).toHaveCount(0);
    await expect(page.getByText(lt.hevy.skippedNote(2))).toBeVisible();
    const keys = await hevyKeys();
    expect(keys).toHaveLength(2);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.4-hevy-baigta-${scheme}.png`, fullPage: true });

    // the same file again: the same two are still left out, nothing new
    await btn(page, lt.hevy.againButton).click();
    const chooser2 = page.waitForEvent('filechooser');
    await btn(page, lt.hevy.pickFile).click();
    await (await chooser2).setFiles(file(csv));
    await expect(page.getByText(lt.hevy.summaryNew(0, 4))).toBeVisible();
    expect(await hevyKeys()).toEqual(keys);
    await context.close();
  }
});
