import { useMemo } from 'react';

import { stallKey, stallsOf, type Stall } from '../domain/stall';
import { loadCardioDates } from './progress-client';
import { useDismissedStalls } from './stall-dismissed';
import { useCachedResource } from './use-cached-resource';
import { useProgress } from './use-progress';

/**
 * The stall warnings that are not dismissed, by exercise id. Read from the phone's copy of the history, so it works without a
 * connection; no copy and no connection means no warning (never a guess). Cardio days only widen what counts as "a workout was done".
 */
export function useStalls(today: string, opts: { recentOnly?: boolean } = {}): Map<string, Stall> {
  const res = useProgress();
  const cardio = useCachedResource<string[]>('cardio-dates', loadCardioDates);
  const dismissed = useDismissedStalls();
  const recentOnly = opts.recentOnly === true;
  return useMemo(() => {
    const out = new Map<string, Stall>();
    if (!res.workouts) return out;
    for (const [id, s] of stallsOf(res.workouts, cardio.data ?? [], today, { recentOnly })) if (!dismissed.has(stallKey(s))) out.set(id, s);
    return out;
  }, [res.workouts, cardio.data, today, recentOnly, dismissed]);
}
