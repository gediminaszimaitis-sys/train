import { createMemoryStore } from './memory-store';
import type { LocalStore } from './local-store-types';

export type { LocalStore } from './local-store-types';

const DB = 'train-local';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function request<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = run(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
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
export const localStore: LocalStore = typeof indexedDB === 'undefined' ? createMemoryStore() : idbStore();
