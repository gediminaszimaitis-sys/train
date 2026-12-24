/**
 * Service worker registration and update flow (browser only).
 * A new version installs in the background and waits; the screen decides when to switch (never during a workout).
 */

export type UpdateCheck = 'available' | 'none' | 'unsupported' | 'error';

type Listener = (available: boolean) => void;

const listeners = new Set<Listener>();
let registration: ServiceWorkerRegistration | null = null;
let available = false;
let reloading = false;

function setAvailable(value: boolean) {
  if (available === value) return;
  dlog(`setAvailable(${value})`);
  available = value;
  listeners.forEach((l) => l(value));
}

function watch(reg: ServiceWorkerRegistration) {
  // A waiting worker only counts as an update when an older version is already running the page.
  if (reg.waiting && navigator.serviceWorker.controller) {
    dlog("watch: waiting worker and a controller, available=true");
    setAvailable(true);
  }
  reg.addEventListener("updatefound", () => {
    const next = reg.installing;
    if (!next) return;
    dlog(`updatefound, controller=${navigator.serviceWorker.controller ? "yes" : "no"}`);
    next.addEventListener("statechange", () => {
      dlog(`statechange ${next.state}, controller=${navigator.serviceWorker.controller ? "yes" : "no"}`);
      if (next.state === "installed" && navigator.serviceWorker.controller)
        setAvailable(true);
    });
  });
}

// DIAGNOSIS ONLY (branch claude/flaky-diagnosis, never merged): a line in sessionStorage for everything that decides on a reload.
function dlog(what: string) {
  try {
    const a = JSON.parse(sessionStorage.getItem("__docs") ?? "[]");
    a.push(`APP ${what} @${Date.now()}`);
    sessionStorage.setItem("__docs", JSON.stringify(a));
  } catch {
    /* no storage */
  }
}

export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  // Only the built site registers it: the dev server must never serve an old copy.
  if (process.env.NODE_ENV !== "production") return;
  dlog(`register called, controller=${navigator.serviceWorker.controller ? "yes" : "no"}`);
  navigator.serviceWorker
    .register("/sw.js")
    .then((reg) => {
      dlog(`registered, controller=${navigator.serviceWorker.controller ? "yes" : "no"} waiting=${!!reg.waiting} installing=${!!reg.installing} active=${!!reg.active}`);
      registration = reg;
      watch(reg);
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    dlog(`controllerchange: available=${available} reloading=${reloading} controller=${navigator.serviceWorker.controller ? "yes" : "no"}`);
    if (reloading || !available) return;
    dlog("reload() called by controllerchange");
    reloading = true;
    window.location.reload();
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
  dlog("applyUpdate called");
  const waiting = registration?.waiting;
  if (!waiting) {
    window.location.reload();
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
