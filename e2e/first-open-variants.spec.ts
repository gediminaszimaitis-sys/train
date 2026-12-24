import { expect, test, type Page } from "@playwright/test";

import { serveCopyOfDist } from "./static-server";

// TEMPORARY (diagnosis branch only): which way of opening the page shows the reload of the first visit in WebKit?
const loadsAfterControl = async (page: Page) => {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 15_000 });
  await page.waitForTimeout(2500);
  return page.evaluate(() => ({ loads: sessionStorage.getItem("loads"), log: JSON.parse(sessionStorage.getItem("__docs") ?? "[]").filter((x: string) => x.startsWith("APP")).map((x: string) => x.replace(/ @\d+$/, "")).slice(0, 12), reloaded: JSON.parse(sessionStorage.getItem("__docs") ?? "[]").some((x: string) => x.includes("reload() called")) }));
};
const count = (page: Page) => page.addInitScript(() => sessionStorage.setItem("loads", String(Number(sessionStorage.getItem("loads") ?? 0) + 1)));

test("A: one goto, own copy of dist (the committed test)", async ({ browser }, info) => {
  const site = await serveCopyOfDist();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await count(page);
    await page.goto(`${site.url}/train`);
    const r = await loadsAfterControl(page);
    info.annotations.push({ type: "diag", description: JSON.stringify({ ok: !r.reloaded, variant: "A", ...r }) });
    expect(r.reloaded, JSON.stringify(r)).toBe(false);
  } finally {
    await context.close();
    await site.close();
  }
});

test("B: one goto, the test server, the built page", async ({ page }, info) => {
  await count(page);
  await page.goto("/train/nustatymai");
  const r = await loadsAfterControl(page);
  info.annotations.push({ type: "diag", description: JSON.stringify({ ok: !r.reloaded, variant: "B", ...r }) });
  expect(r.reloaded, JSON.stringify(r)).toBe(false);
});

test("C: two gotos like the storage tests, the test server", async ({ page }, info) => {
  await count(page);
  await page.goto("/train");
  await page.goto("/train/nustatymai");
  const r = await loadsAfterControl(page);
  info.annotations.push({ type: "diag", description: JSON.stringify({ ok: !r.reloaded, variant: "C", ...r }) });
  expect(r.reloaded, JSON.stringify(r)).toBe(false);
});

test("D: own copy of dist, two gotos", async ({ browser }, info) => {
  const site = await serveCopyOfDist();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await count(page);
    await page.goto(`${site.url}/train`);
    await page.goto(`${site.url}/train/nustatymai`);
    const r = await loadsAfterControl(page);
    info.annotations.push({ type: "diag", description: JSON.stringify({ ok: !r.reloaded, variant: "D", ...r }) });
    expect(r.reloaded, JSON.stringify(r)).toBe(false);
  } finally {
    await context.close();
    await site.close();
  }
});
