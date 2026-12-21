import { useEffect, useState } from 'react';

import { localStore } from '@/platform/local-store';

import type { ExerciseOrder } from '../domain/exercise-names';
import { readCopy, writeCopy } from './history-cache';
import { currentUserId } from './use-history';

export const ORDER_LAST = 'order.last';
export const ORDER_ROUTINES = 'order.routines';

/** Two small copies kept next to the big ones, so that opening a list does not have to read the big ones. Best effort. */
export async function rememberOrder(userId: string, kind: 'last' | 'routines', data: Record<string, string> | string[]): Promise<void> {
  try {
    await writeCopy(localStore, userId, kind === 'last' ? ORDER_LAST : ORDER_ROUTINES, data, new Date().toISOString());
  } catch {
    // the lists are then in the plain order
  }
}

/**
 * The order the lists start with: exercises the owner has done (by the date of the last workout), then those of the owner's routines.
 * Read from two small copies the phone keeps (see rememberOrder): nothing is asked of the server here.
 */
export function useExerciseOrder(): ExerciseOrder | null {
  const [order, setOrder] = useState<ExerciseOrder | null>(null);
  useEffect(() => {
    let alive = true;
    const userId = currentUserId();
    if (!userId) return;
    (async () => {
      try {
        const last = await readCopy<Record<string, string>>(localStore, userId, ORDER_LAST);
        const routines = await readCopy<string[]>(localStore, userId, ORDER_ROUTINES);
        const lastDone = new Map(Object.entries(last?.data ?? {}));
        const inRoutine = new Set(routines?.data ?? []);
        if (alive) setOrder({ lastDone, inRoutine });
      } catch {
        // no copy: the plain alphabetical order
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return order;
}
