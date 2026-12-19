import { createMemoryStore } from './memory-store';
import type { LocalStore } from './local-store-types';
import { STORE_LIMIT_MS, StoreTimeout, withStoreLimit } from './store-limit';

export type { LocalStore } from './local-store-types';

const DB = 'train-local';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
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

function request<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        try {
          const tx = db.transaction(STORE, mode);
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

function idbStore(): LocalStore {
  return {
    get: async <T>(key: string) => ((await request('readonly', (s) => s.get(key))) as T | undefined) ?? null,
    set: async (key, value) => void (await request('readwrite', (s) => s.put(value, key))),
    remove: async (key) => void (await request('readwrite', (s) => s.delete(key))),
    keys: async (prefix) =>
      ((await request('readonly', (s) => s.getAllKeys())) as IDBValidKey[]).filter((k): k is string => typeof k === 'string' && k.startsWith(prefix)),
  };
}

/** IndexedDB; where it is not available (some private modes) the copies live in memory, so nothing crashes. */
export const localStore: LocalStore = typeof indexedDB === 'undefined' ? createMemoryStore() : withStoreLimit(idbStore());
