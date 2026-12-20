import { useSyncExternalStore } from 'react';

import type { WorkoutSession, SessionStatus } from './workout-session';
import type { StoredWorkout } from '../domain/workout-record';

type View = { stored: StoredWorkout | null; intended: StoredWorkout | null; status: SessionStatus; unconfirmed: boolean };
const NONE: View = { stored: null, intended: null, status: 'saved', unconfirmed: false };
const cache = new WeakMap<WorkoutSession, { key: string; view: View }>();

function snapshot(s: WorkoutSession | null): View {
  if (!s) return NONE;
  const key = `${s.revision}|${s.stored.version}|${s.status}`; // revision moves with every change, also several during one write
  const hit = cache.get(s);
  if (hit && hit.key === key) return hit.view;
  const view: View = { stored: s.stored, intended: s.intended, status: s.status, unconfirmed: s.unconfirmed };
  cache.set(s, { key, view });
  return view;
}

/** A screen's view of a session: re-rendered whenever the stored state or the status changes. A set is drawn as done only from `stored`. */
export function useSession(session: WorkoutSession | null): View {
  return useSyncExternalStore(
    (fn) => (session ? session.subscribe(fn) : () => undefined),
    () => snapshot(session),
    () => NONE,
  );
}
