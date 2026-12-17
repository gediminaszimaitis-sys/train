import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { trainLt as lt } from "../src/train/i18n/lt";
import { serveCopyOfDist } from "./static-server";

test("manifest and icons are installable on a phone home screen", async ({
  page,
  request,
}) => {
  await page.goto("/train");
  await expect(page.locator("link[rel=manifest]")).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator("link[rel=apple-touch-icon]")).toHaveAttribute(
    "href",
    "/icons/apple-touch-icon.png",
  );
  await expect(
    page.locator("meta[name=apple-mobile-web-app-capable]"),
  ).toHaveAttribute("content", "yes");
  await expect(page.locator("html")).toHaveAttribute("lang", "lt");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    name: "TRAIN",
    start_url: "/train",
    display: "standalone",
    lang: "lt",
  });
  for (const icon of manifest.icons as { src: string; sizes: string }[]) {
    const res = await request.get(icon.src);
    expect(res.ok(), icon.src).toBe(true);
    expect(res.headers()["content-type"]).toContain("image/png");
  }
  expect((await request.get("/icons/apple-touch-icon.png")).ok()).toBe(true);
});

test("the build ships no secrets and the public page says it is a sketch", async ({
  page,
}) => {
  await page.goto("/train");
  await expect(page.getByText(lt.sketch.badge).first()).toBeVisible();
  const sw = readFileSync("dist/sw.js", "utf8");
  expect(sw).not.toMatch(/service_role|SUPABASE/i);
});

test("opens with no connection after the first visit", async ({ browser }) => {
  const site = await serveCopyOfDist();
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
  });
  const page = await context.newPage();
  try {
    await page.goto(`${site.url}/train`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() =>
        page.evaluate(async () => !!(await caches.match("/"))),
      )
      .toBe(true);
    // Nothing redirected may be kept: the browser refuses to open a page from a stored redirect.
    const redirected = await page.evaluate(async () => {
      const out: string[] = [];
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        for (const req of await cache.keys()) if ((await cache.match(req))?.redirected) out.push(req.url);
      }
      return out;
    });
    expect(redirected).toEqual([]);
    await page.reload(); // now controlled by the service worker
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
      .toBe(true);

    await context.setOffline(true);
    await page.goto(`${site.url}/train/istorija`);
    await expect(
      page
        .getByRole("heading", { name: lt.screens.history.title, exact: true })
        .first(),
    ).toBeVisible();
    await page.goto(`${site.url}/train`);
    await expect(
      page.getByRole("button", { name: "Stūmimas", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
    await site.close();
  }
});

test("a new version waits, is offered outside workouts only, and takes over when the owner agrees", async ({
  browser,
}) => {
  const site = await serveCopyOfDist();
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
  });
  const page = await context.newPage();
  const banner = page.getByRole("button", {
    name: lt.update.button,
    exact: true,
  });
  const running = page.getByText(new RegExp(`^${lt.phoneTest.versionLabel}: `));
  try {
    await page.goto(`${site.url}/train/nustatymai`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
      .toBe(true);
    const oldVersion = site.publishNewVersion("nauja-versija-123");
    await expect(running).toContainText(oldVersion);
    await expect(banner).toHaveCount(0);

    // The owner (or the program, periodically) looks for a new version: it installs but does not take over.
    await page
      .getByRole("button", { name: lt.phoneTest.checkUpdate, exact: true })
      .click();
    await expect(page.getByText(lt.phoneTest.updateAvailable)).toBeVisible();
    await expect(banner).toBeVisible();
    await expect(running).toContainText(oldVersion);

    // During a workout the prompt is hidden.
    await page.getByRole("tab", { name: lt.tabs.today }).click();
    await page
      .getByRole("button", { name: lt.today.startEmpty, exact: true })
      .click();
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    await expect(banner).toHaveCount(0);

    // After the workout is cancelled it appears again.
    await page
      .getByRole("button", { name: lt.workout.cancel, exact: true })
      .click();
    await page
      .getByRole("button", { name: lt.workout.cancelYes, exact: true })
      .click();
    await expect(banner).toBeVisible();

    // Updating reloads into the new version, and the old cache is gone.
    await page.getByRole("tab", { name: lt.tabs.settings }).click();
    await banner.click();
    await expect(running).toContainText("nauja-versija-123", {
      timeout: 15_000,
    });
    await expect(banner).toHaveCount(0);
    const caches = await page.evaluate(async () =>
      (await window.caches.keys()).filter((k) => k.startsWith("train-")),
    );
    expect(caches).toEqual(["train-nauja-versija-123"]);
  } finally {
    await context.close();
    await site.close();
  }
});

test('the 2-minute wake test reports a lock the phone took back, and can be restarted', async ({ page }) => {
  await page.addInitScript(() => {
    const listeners: (() => void)[] = [];
    (window as unknown as { __loseLock: () => void }).__loseLock = () => listeners.splice(0).forEach((l) => l());
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => ({
          release: async () => {},
          addEventListener: (_t: string, l: () => void) => listeners.push(l),
        }),
      },
    });
  });
  await page.goto('/train/nustatymai');
  const start = page.getByRole('button', { name: lt.phoneTest.wakeStart, exact: true });
  await start.scrollIntoViewIfNeeded();
  await start.click();
  await expect(page.getByText(/^Budėjimas įjungtas, liko 1:5\d|^Budėjimas įjungtas, liko 2:00/)).toBeVisible();
  await page.evaluate(() => (window as unknown as { __loseLock: () => void }).__loseLock());
  await expect(page.getByText(/Telefonas nutraukė budėjimą po \d+ s/)).toBeVisible();
  await expect(page.getByText(/Budėjimas įjungtas, liko/)).toHaveCount(0);
  await start.click();
  await expect(page.getByText(/Budėjimas įjungtas, liko/)).toBeVisible();
  await page.getByRole('button', { name: lt.phoneTest.wakeStop, exact: true }).click();
  await expect(start).toBeVisible();
});
