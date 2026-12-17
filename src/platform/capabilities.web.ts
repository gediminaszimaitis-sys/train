import type { CheckId, CheckResult } from './capability-types';

export { CHECK_IDS } from './capability-types';
export type { CheckId, CheckResult, CheckStatus } from './capability-types';

const STORAGE_KEY = "train.capabilities.v1";
const ok = (detail: string): CheckResult => ({ status: "ok", detail });
const fail = (detail: string): CheckResult => ({ status: "fail", detail });
const unsupported = (detail: string): CheckResult => ({
  status: "unsupported",
  detail,
});
const errName = (e: unknown) => (e instanceof Error ? e.name : "error");

type AudioCtor = typeof AudioContext;
let audioCtx: AudioContext | null = null;

function getAudio(): AudioContext | null {
  if (audioCtx) return audioCtx;
  const Ctor: AudioCtor | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioCtor })
      .webkitAudioContext;
  if (!Ctor) return null;
  audioCtx = new Ctor();
  return audioCtx;
}

function beepAt(ctx: AudioContext, when: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(0.4, when + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.4);
  osc.connect(gain).connect(ctx.destination);
  osc.start(when);
  osc.stop(when + 0.45);
}

function idbRoundTrip(): Promise<CheckResult> {
  return new Promise((resolve) => {
    if (!("indexedDB" in window)) return resolve(unsupported("missing"));
    const req = indexedDB.open("train-capability-test", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onerror = () => resolve(fail(req.error?.name ?? "error"));
    req.onsuccess = () => {
      const db = req.result;
      const stamp = String(Date.now());
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(stamp, "k");
      tx.oncomplete = () => {
        const read = db
          .transaction("kv", "readonly")
          .objectStore("kv")
          .get("k");
        read.onsuccess = () => {
          db.close();
          resolve(read.result === stamp ? ok("read-back") : fail("mismatch"));
        };
        read.onerror = () => {
          db.close();
          resolve(fail("read"));
        };
      };
      tx.onerror = () => {
        db.close();
        resolve(fail(tx.error?.name ?? "error"));
      };
    };
  });
}

export async function runCheck(id: CheckId): Promise<CheckResult> {
  try {
    switch (id) {
      case "secure":
        return window.isSecureContext ? ok("https") : fail("insecure");
      case "standalone": {
        const nav = navigator as Navigator & { standalone?: boolean };
        const standalone =
          window.matchMedia("(display-mode: standalone)").matches ||
          nav.standalone === true;
        return standalone ? ok("standalone") : fail("browser-tab");
      }
      case "serviceWorker": {
        if (!("serviceWorker" in navigator)) return unsupported("missing");
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg) return fail("not-registered");
        const names = (await caches.keys()).filter((n) =>
          n.startsWith("train-"),
        );
        if (names.length === 0) return fail("no-cache");
        const shell = await caches.match("/");
        if (!shell) return fail("shell-missing");
        return navigator.serviceWorker.controller
          ? ok("controlling")
          : fail("not-controlling");
      }
      case "localStorage": {
        const key = "train.capability.test";
        const stamp = String(Date.now());
        localStorage.setItem(key, stamp);
        const same = localStorage.getItem(key) === stamp;
        localStorage.removeItem(key);
        return same ? ok("read-back") : fail("mismatch");
      }
      case "indexedDb":
        return await idbRoundTrip();
      case "persist": {
        if (!navigator.storage?.persist) return unsupported("missing");
        const granted =
          (await navigator.storage.persisted()) ||
          (await navigator.storage.persist());
        return granted ? ok("persistent") : fail("not-persistent");
      }
      case "wakeLock": {
        const wl = (
          navigator as Navigator & {
            wakeLock?: {
              request: (
                t: "screen",
              ) => Promise<{ release: () => Promise<void> }>;
            };
          }
        ).wakeLock;
        if (!wl) return unsupported("missing");
        const lock = await wl.request("screen");
        await lock.release();
        return ok("acquired");
      }
      case "audio": {
        const ctx = getAudio();
        if (!ctx) return unsupported("missing");
        await ctx.resume();
        if (ctx.state !== "running") return fail(ctx.state);
        beepAt(ctx, ctx.currentTime + 0.05);
        return ok("running");
      }
      case "online":
        return navigator.onLine ? ok("online") : fail("offline");
    }
  } catch (e) {
    return fail(errName(e));
  }
}

export function scheduleBeep(afterS: number): void {
  const ctx = getAudio();
  if (!ctx) return;
  // Scheduled on the audio clock, so it does not depend on JavaScript timers that the phone may pause.
  void ctx.resume().then(() => beepAt(ctx, ctx.currentTime + afterS));
}

export function onVisibility(listener: (hidden: boolean) => void): () => void {
  const handler = () => listener(document.visibilityState === "hidden");
  document.addEventListener("visibilitychange", handler);
  return () => document.removeEventListener("visibilitychange", handler);
}

export function loadStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveStored(value: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Storage may be blocked; the screen still shows the answers.
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

type Sentinel = { release: () => Promise<void>; addEventListener: (t: 'release', l: () => void) => void };

export async function acquireWakeLock(onLost: () => void): Promise<{ status: CheckResult['status']; detail: string; release: () => void }> {
  const none = () => {};
  const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } }).wakeLock;
  if (!wl) return { status: 'unsupported', detail: 'missing', release: none };
  try {
    const lock = await wl.request('screen');
    let released = false;
    // The phone fires "release" when it takes the lock back; our own release() must not count as lost.
    lock.addEventListener('release', () => {
      if (!released) onLost();
    });
    return {
      status: 'ok',
      detail: 'acquired',
      release: () => {
        released = true;
        void lock.release().catch(none);
      },
    };
  } catch (e) {
    return { status: 'fail', detail: errName(e), release: none };
  }
}
