import { useMemo } from 'react';

import { overlayProgress } from '../domain/progress';
import type { SuggestPayload } from '../domain/change-queue';
import { decidedKeys, offerFor, type SuggestionOffer, type SuggestionRow, type SuggestionSettings } from '../domain/suggestion-flow';
import type { StoredExercise } from '../domain/workout-record';
import { useChangeQueueOptional } from './change-queue';
import { loadSuggestionHistory, loadSuggestionRows, type SuggestionHistory } from './suggestion-client';
import { useCachedResource } from './use-cached-resource';
import { useWorkoutsOptional } from './workouts';

export type SuggestionOffers = {
  /** loading: the phone's copy and the server are still being read. unavailable: nothing to base a suggestion on (no copy and no connection, or an error). */
  phase: 'loading' | 'ready' | 'unavailable';
  /** The suggestion for each exercise of the workout that has one and has not been decided yet (by exercise record id). */
  offers: Map<string, SuggestionOffer>;
  /** What the server has for suggestions: a suggestion that was written but not decided is reused. */
  rows: SuggestionRow[];
  /** The history has been read from the phone's copy, not from the server a moment ago. */
  fromPhone: boolean;
};

type Ex = Pick<StoredExercise, 'id' | 'exerciseId' | 'kind' | 'loadKind'>;

/**
 * The suggestions for the exercises of the running workout. Works without a connection: it reads the phone's copy of the
 * history, adds the workouts that wait to be sent, and hides a suggestion that was decided (also one whose decision waits to be sent).
 * Without a copy and without a connection there is no suggestion (an unknown is better than a made-up one).
 */
export function useSuggestions(exercises: Ex[], today: string, settings: Map<string, SuggestionSettings>, defaultStep: Map<string, number | null>): SuggestionOffers {
  const hist = useCachedResource<SuggestionHistory>('suggest-history', loadSuggestionHistory);
  const rowsRes = useCachedResource<SuggestionRow[]>('suggestions', loadSuggestionRows);
  const unsent = useWorkoutsOptional()?.unsent;
  const doc = useChangeQueueOptional()?.doc ?? null;
  const waiting = useMemo(
    () => (doc?.entries ?? []).filter((e) => e.kind === 'suggest').map((e) => (e.payload as SuggestPayload).suggestion),
    [doc],
  );
  const decidedWaiting = useMemo(() => new Set((doc?.entries ?? []).filter((e) => e.kind === 'decide').map((e) => e.target)), [doc]);
  const workouts = useMemo(() => (hist.data ? overlayProgress(hist.data.workouts, unsent ?? [], doc) : null), [hist.data, unsent, doc]);
  const rows = useMemo(() => rowsRes.data ?? [], [rowsRes.data]);

  const offers = useMemo(() => {
    const out = new Map<string, SuggestionOffer>();
    if (!workouts || !hist.data) return out;
    // The rows of the server may be missing (never read): then only what waits on this phone is known to be decided.
    const decided = decidedKeys(rows, waiting);
    for (const e of exercises) {
      const o = offerFor({ exercise: e, workouts, cardioDates: hist.data.cardioDates, today, settings: settings.get(e.exerciseId) ?? null, defaultStepKg: defaultStep.get(e.exerciseId) ?? null });
      if (!o || decided.has(o.key)) continue;
      // a decision of a suggestion that is already on the server waits in the queue under its id
      const row = rows.find((r) => r.status === 'proposed' && r.exercise_id === e.exerciseId && r.based_on_workout_id === o.basedOnWorkoutId && r.rule_version === o.suggestion.ruleVersion);
      if (row && decidedWaiting.has(row.id)) continue;
      out.set(e.id, o);
    }
    return out;
  }, [workouts, hist.data, rows, waiting, decidedWaiting, exercises, today, settings, defaultStep]);

  const phase = hist.phase === 'ready' || workouts ? 'ready' : hist.phase === 'loading' ? 'loading' : 'unavailable';
  return { phase, offers, rows, fromPhone: hist.fromPhone };
}
