import type { LocalStore } from './local-store-types';

/** A store that lives only as long as the app is open: native builds until SQLite is added, tests, and browsers without IndexedDB. */
export function createMemoryStore(): LocalStore {
  const map = new Map<string, string>();
  return {
    get: async <T>(key: string) => {
      const v = map.get(key);
      return v === undefined ? null : (JSON.parse(v) as T); // a copy, like a real store gives
    },
    set: async (key, value) => void map.set(key, JSON.stringify(value)),
    remove: async (key) => void map.delete(key),
    keys: async (prefix) => [...map.keys()].filter((k) => k.startsWith(prefix)),
    update: async <T>(key: string, next: (current: T | null) => T | null | undefined) => {
      const raw = map.get(key);
      const cur = raw === undefined ? null : (JSON.parse(raw) as T);
      const value = next(cur);
      if (value === undefined) return { written: false, value: cur };
      if (value === null) {
        map.delete(key);
        return { written: true, value: null };
      }
      map.set(key, JSON.stringify(value));
      return { written: true, value: JSON.parse(JSON.stringify(value)) as T };
    },
  };
}
