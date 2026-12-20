import type { PersistResult } from './persist';

export type { PersistResult } from './persist';

const ASKED = 'train.persist.asked';

/**
 * `navigator.storage.persist()`: asked when the first workout is started (and again until the browser has said yes).
 * Without it the browser may remove the workout in progress when the phone runs short of space. The answer is
 * shown on the workout screen; what iPhone does with the question is not known until it is tried on one.
 */
export async function requestPersist(): Promise<PersistResult> {
  try {
    const s = navigator.storage;
    if (!s?.persist || !s.persisted) return 'unsupported';
    if (await s.persisted()) return 'granted';
    const ok = await s.persist();
    try {
      localStorage.setItem(ASKED, ok ? 'granted' : 'denied');
    } catch {
      // not being able to remember the answer is not a problem
    }
    return ok ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}
