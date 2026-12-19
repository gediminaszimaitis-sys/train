import type { LocalStore } from './local-store-types';

/** How long one operation of the phone's storage may take. The storage can hang (a blocked database, a full disk). */
export const STORE_LIMIT_MS = 3000;

export class StoreTimeout extends Error {
  constructor() {
    super('local store did not answer');
    this.name = 'StoreTimeout';
  }
}

function limited<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StoreTimeout()), ms);
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Every operation either finishes or fails within `ms`: a storage that does not answer must never hold up the screen. */
export function withStoreLimit(store: LocalStore, ms: number = STORE_LIMIT_MS): LocalStore {
  return {
    get: <T,>(key: string) => limited(store.get<T>(key), ms),
    set: (key, value) => limited(store.set(key, value), ms),
    remove: (key) => limited(store.remove(key), ms),
    keys: (prefix) => limited(store.keys(prefix), ms),
    update: <T,>(key: string, next: (current: T | null) => T | null | undefined) => limited(store.update<T>(key, next), ms),
  };
}

/** For a whole group of storage steps (read both copies, say) with one limit. */
export const withinStoreLimit = <T,>(work: Promise<T>, ms: number = STORE_LIMIT_MS): Promise<T> => limited(work, ms);
