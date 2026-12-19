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
};
