import { createMemoryStore } from './memory-store';

export type { LocalStore } from './local-store-types';

/** Native builds keep copies in memory until a SQLite store is added. */
export const localStore = createMemoryStore();
export const workoutStore = createMemoryStore();
export const workoutStoreIsDurable = false;
