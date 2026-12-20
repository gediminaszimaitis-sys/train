import { createMemoryStore } from './memory-store';
import type { LocalStore } from './local-store-types';
import { STORE_LIMIT_MS, StoreTimeout, withStoreLimit } from './store-limit';

export type { LocalStore } from './local-store-types';

const STORE = 'kv';

function open(DB: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      reject(new StoreTimeout());
    }, STORE_LIMIT_MS);
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        clearTimeout(timer);
        if (late) req.result.close(); // answered after we gave up: nobody will use it
        else resolve(req.result);
      };
      req.onerror = () => {
        clearTimeout(timer);
        reject(req.error);
      };
      req.onblocked = () => undefined;
    } catch (e) {
      clearTimeout(timer);
      reject(e);
    }
  });
}

function request<T>(DB: string, strict: boolean, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open(DB).then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        try {
          const tx = transaction(db, mode, strict);
          const req = run(tx.objectStore(STORE));
          tx.oncomplete = () => {
            db.close();
            resolve(req.result);
          };
          tx.onerror = tx.onabort = () => {
            db.close();
            reject(tx.error ?? new Error('storage failed'));
          };
        } catch (e) {
          db.close();
          reject(e); // for example QuotaExceededError thrown by put()
        }
      }),
  );
}

/** `strict`: the answer comes only after the browser has flushed the write to disk (for the workout in progress). */
function transaction(db: IDBDatabase, mode: IDBTransactionMode, strict: boolean): IDBTransaction {
  if (!strict || mode === 'readonly') return db.transaction(STORE, mode);
  try {
    return db.transaction(STORE, mode, { durability: 'strict' });
  } catch {
    return db.transaction(STORE, mode); // a browser that does not know the option
  }
}

function updateIn<T>(DB: string, strict: boolean, key: string, next: (current: T | null) => T | null | undefined): Promise<{ written: boolean; value: T | null }> {
  return open(DB).then(
    (db) =>
      new Promise((resolve, reject) => {
        let out: { written: boolean; value: T | null } | null = null;
        try {
          const tx = transaction(db, 'readwrite', strict);
          const store = tx.objectStore(STORE);
          const get = store.get(key);
          get.onsuccess = () => {
            try {
              const cur = (get.result as T | undefined) ?? null;
              const value = next(cur);
              if (value === undefined) out = { written: false, value: cur };
              else if (value === null) {
                store.delete(key);
                out = { written: true, value: null };
              } else {
                store.put(value, key);
                out = { written: true, value };
              }
            } catch (e) {
              tx.abort();
              db.close();
              reject(e);
            }
          };
          tx.oncomplete = () => {
            db.close();
            if (out) resolve(out);
          };
          tx.onerror = tx.onabort = () => {
            db.close();
            reject(tx.error ?? new Error('storage failed'));
          };
        } catch (e) {
          db.close();
          reject(e);
        }
      }),
  );
}

export function createIdbStore(DB: string, strict = false): LocalStore {
  return {
    get: async <T,>(key: string) => ((await request(DB, strict, 'readonly', (s) => s.get(key))) as T | undefined) ?? null,
    set: async (key, value) => void (await request(DB, strict, 'readwrite', (s) => s.put(value, key))),
    remove: async (key) => void (await request(DB, strict, 'readwrite', (s) => s.delete(key))),
    keys: async (prefix) =>
      ((await request(DB, strict, 'readonly', (s) => s.getAllKeys())) as IDBValidKey[]).filter((k): k is string => typeof k === 'string' && k.startsWith(prefix)),
    update: <T,>(key: string, next: (current: T | null) => T | null | undefined) => updateIn<T>(DB, strict, key, next),
  };
}

/** IndexedDB; where it is not available (some private modes) the copies live in memory, so nothing crashes. */
export const localStore: LocalStore = typeof indexedDB === 'undefined' ? createMemoryStore() : withStoreLimit(createIdbStore('train-local'));

/**
 * The workout in progress and workouts not yet sent. A SEPARATE database from the copies above: signing out, changing the
 * copy format or deleting the copies never touches it. (Without IndexedDB it is memory only, and the app says so.)
 */
export const workoutStore: LocalStore = typeof indexedDB === 'undefined' ? createMemoryStore() : withStoreLimit(createIdbStore('train-workouts', true));
export const workoutStoreIsDurable = typeof indexedDB !== 'undefined';
