/**
 * The phone's own storage for copies of server data (history, exercises, opened workouts). Values are plain JSON.
 * In the browser it is IndexedDB; a native build will use SQLite behind the same interface (ARCHITEKTURA).
 */
export type LocalStore = {
  get: <T>(key: string) => Promise<T | null>;
  set: (key: string, value: unknown) => Promise<void>;
  remove: (key: string) => Promise<void>;
  /** Keys that start with the prefix. */
  keys: (prefix: string) => Promise<string[]>;
  /**
   * Reads the value and writes the next one in ONE step (one transaction), so two windows cannot overwrite each other
   * between the read and the write. `next` returns the new value, `null` to remove the key, or `undefined` to leave the stored value as it is.
   * Answers whether it wrote, and what is stored now.
   */
  update: <T>(key: string, next: (current: T | null) => T | null | undefined) => Promise<{ written: boolean; value: T | null }>;
};
