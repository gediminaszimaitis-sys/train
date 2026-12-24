/**
 * Service worker registration and update flow (browser only).
 * A new version installs in the background and waits; the screen decides when to switch (never during a workout).
 */

export type UpdateCheck = 'available' | 'none' | 'unsupported' | 'error';

type Listener = (available: boolean) => void;

/** The one place that reloads the page (a test replaces it). */
export const pageReload = { run: () => window.location.reload() };

const listeners = new Set<Listener>();
let registration: ServiceWorkerRegistration | null = null;
let available = false;
/**
 * Whether an older version already runs this page. The FIRST worker of a first visit taking control is not an update: WebKit
 * already shows a controller when that worker reaches "installed", so the controller alone cannot tell the two apart.
 */
let controlled = false;
let reloading = false;

function setAvailable(value: boolean) {
  if (available === value) return;
  available = value;
  listeners.forEach((l) => l(value));
}

function watch(reg: ServiceWorkerRegistration) {
  // A waiting worker only counts as an update when an older version is already running the page.
  if (reg.waiting && controlled) setAvailable(true);
  reg.addEventListener("updatefound", () => {
    const next = reg.installing;
    if (!next) return;
    next.addEventListener("statechange", () => {
      if (next.state === "installed" && controlled) setAvailable(true);
    });
  });
}

export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  // Only the built site registers it: the dev server must never serve an old copy.
  if (process.env.NODE_ENV !== "production") return;
  controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register("/sw.js")
    .then((reg) => {
      registration = reg;
      watch(reg);
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!controlled) {
      // the first worker of a first visit took control: the page stays as it is, and later versions are updates
      controlled = true;
      return;
    }
    if (reloading || !available) return;
    reloading = true;
    pageReload.run();
  });
  // A phone app can stay open for days: look for a new version when it returns to the screen and every 30 min.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkForUpdate();
  });
  setInterval(() => void checkForUpdate(), 30 * 60 * 1000);
}

export function subscribeUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(available);
  return () => {
    listeners.delete(listener);
  };
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator))
    return "unsupported";
  try {
    const reg =
      registration ?? (await navigator.serviceWorker.getRegistration());
    if (!reg) return "unsupported";
    await reg.update();
    // update() returns once the new worker is found; wait until it has finished installing (or failed).
    const installing = reg.installing;
    if (installing) {
      await new Promise<void>((resolve) => {
        const done = () => {
          if (installing.state === 'installed' || installing.state === 'redundant' || installing.state === 'activated') resolve();
        };
        installing.addEventListener('statechange', done);
        done();
      });
    }
    if (reg.waiting && navigator.serviceWorker.controller) setAvailable(true);
    return available ? "available" : "none";
  } catch {
    return "error";
  }
}

export function applyUpdate(): void {
  const waiting = registration?.waiting;
  if (!waiting) {
    pageReload.run();
    return;
  }
  waiting.postMessage({ type: "SKIP_WAITING" });
}

export async function getRunningVersion(): Promise<string | null> {
  try {
    const res = await fetch("/version.json");
    if (!res.ok) return null;
    const body = (await res.json()) as { version?: string };
    return body.version ?? null;
  } catch {
    return null;
  }
}
