import type { Hold } from './exclusive';

export type { Hold } from './exclusive';

type Locks = { request: (name: string, opts: { ifAvailable?: boolean; steal?: boolean; signal?: AbortSignal }, cb: (lock: unknown) => Promise<void> | void) => Promise<unknown> };
const locks = (): Locks | null => (typeof navigator !== 'undefined' && (navigator as unknown as { locks?: Locks }).locks) || null;

const lostListeners = new Map<string, Set<() => void>>();

/** How long a new window waits for the old one to let go (a reload gives the lock back a moment after the new page starts). */
const WAIT_MS = 1500;

/**
 * One window at a time edits the workout in progress (Web Locks). `steal` takes it over from the other window, which then
 * only reads. Without Web Locks the answer is "ours": the stored version number still stops a stale window from writing.
 */
export function acquireExclusive(name: string, opts: { steal?: boolean } = {}): Promise<Hold | null> {
  const l = locks();
  if (!l) return Promise.resolve({ release: () => undefined });
  return new Promise<Hold | null>((resolve) => {
    let release: () => void = () => undefined;
    const gone = new Promise<void>((r) => (release = r));
    let granted = false;
    let released = false;
    const abort = typeof AbortController === 'undefined' ? null : new AbortController();
    const timer = !opts.steal && abort ? setTimeout(() => abort.abort(), WAIT_MS) : null;
    const finished = () => {
      // the lock ended: by release (fine) or because another window stole it
      if (granted && !released) lostListeners.get(name)?.forEach((f) => f());
    };
    l.request(name, opts.steal ? { steal: true } : { signal: abort?.signal } as never, () => {
      if (timer) clearTimeout(timer);
      granted = true;
      resolve({
        release: () => {
          released = true;
          release();
        },
      });
      return gone;
    }).then(finished, () => {
      // refused after waiting (the other window kept it), or stolen from us
      if (timer) clearTimeout(timer);
      if (!granted) resolve(null);
      else finished();
    });
  });
}

export function onExclusiveLost(name: string, fn: () => void): () => void {
  const set = lostListeners.get(name) ?? new Set();
  set.add(fn);
  lostListeners.set(name, set);
  return () => set.delete(fn);
}
