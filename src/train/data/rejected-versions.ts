import { useCallback, useEffect, useState } from 'react';

import type { LocalStore } from '@/platform/local-store-types';
import { workoutStore } from '@/platform/local-store';

import { rejectedExpired, type RejectedVersion } from '../domain/workout-conflict';
import { onWorkouts, notifyWorkouts } from './workout-changes';

/**
 * The version the owner did not keep after a conflict (the phone's own, or the server's that was replaced): 30 days on
 * the phone, in the same durable database as the workouts, per user. Nothing removes one except the 30 days.
 */
const keyOf = (userId: string, key: string) => `v.${userId}.${key}`;

export function createRejectedRepo(store: LocalStore, userId: string, now: () => Date = () => new Date()) {
  const isVersion = (v: unknown): v is RejectedVersion => !!v && typeof (v as RejectedVersion).key === 'string' && typeof (v as RejectedVersion).keptAt === 'string';
  return {
    async add(v: RejectedVersion): Promise<void> {
      await store.set(keyOf(userId, v.key), v);
      notifyWorkouts();
    },
    async list(): Promise<RejectedVersion[]> {
      const out: RejectedVersion[] = [];
      for (const k of await store.keys(`v.${userId}.`)) {
        const v = await store.get<unknown>(k);
        if (!isVersion(v)) continue;
        if (rejectedExpired(v, now())) await store.remove(k);
        else out.push(v);
      }
      return out.sort((a, b) => b.keptAt.localeCompare(a.keptAt));
    },
  };
}

export function useRejectedVersions(userId: string | null): RejectedVersion[] {
  const [list, setList] = useState<RejectedVersion[]>([]);
  const read = useCallback(() => {
    if (!userId) return;
    createRejectedRepo(workoutStore, userId).list().then(setList, () => undefined);
  }, [userId]);
  useEffect(() => {
    const t = setTimeout(read, 0);
    const off = onWorkouts(read);
    return () => {
      clearTimeout(t);
      off();
    };
  }, [read]);
  return list;
}
