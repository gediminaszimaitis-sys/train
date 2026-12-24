import { useMemo } from 'react';

import { overlayProgress, type ProgressWorkout } from '../domain/progress';
import { useChangeQueueOptional } from './change-queue';
import { loadProgressInput } from './progress-client';
import { useCachedResource, type Resource } from './use-cached-resource';
import { useWorkoutsOptional } from './workouts';

/**
 * The workouts the progress is made from: the server's (kept on the phone as a copy, so the screen opens without a
 * connection) with what only the phone knows added - finished workouts that wait to be sent, and deletes that wait.
 */
export function useProgress(): Omit<Resource<ProgressWorkout[]>, 'data'> & { workouts: ProgressWorkout[] | null } {
  const { data, ...rest } = useCachedResource<ProgressWorkout[]>('progress', loadProgressInput);
  const unsent = useWorkoutsOptional()?.unsent;
  const doc = useChangeQueueOptional()?.doc ?? null;
  const workouts = useMemo(() => (data ? overlayProgress(data, unsent ?? [], doc) : null), [data, unsent, doc]);
  return { ...rest, workouts };
}
