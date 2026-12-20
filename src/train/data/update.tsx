import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { registerServiceWorker, subscribeUpdate } from '@/platform/pwa';
import { useSketch } from './sketch-store';
import { useWorkoutsOptional } from './workouts';
import { isWorkoutActive } from '../domain/update-policy';

type UpdateState = { available: boolean; workoutActive: boolean; setWorkoutActive: (active: boolean) => void };

const UpdateContext = createContext<UpdateState | null>(null);

/**
 * Lives above the sign-in gate, so the service worker is registered and a new version is offered on every screen,
 * the sign-in screen included. The screens below only report whether a workout is being recorded.
 */
export function UpdateProvider({ children }: { children: ReactNode }) {
  const [available, setAvailable] = useState(false);
  const [workoutActive, setWorkoutActive] = useState(false);

  useEffect(() => {
    registerServiceWorker();
    return subscribeUpdate(setAvailable);
  }, []);

  const value = useMemo(() => ({ available, workoutActive, setWorkoutActive }), [available, workoutActive]);
  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

export function useUpdate(): UpdateState {
  const value = useContext(UpdateContext);
  if (!value) throw new Error('useUpdate must be used inside UpdateProvider');
  return value;
}

/** Renders nothing. Tells the update prompt while a workout is being recorded, and stops telling when it is gone. */
export function ActiveWorkoutReporter() {
  const { setWorkoutActive } = useUpdate();
  const { state } = useSketch();
  // The workout in progress is taken from the phone's storage (so it is right after a reload too). Until the storage has
  // answered it is not known, and the prompt is not shown.
  const stored = useWorkoutsOptional();
  const storedActive = stored ? !stored.ready || stored.active !== null : false;
  const active = isWorkoutActive(state.draft) || storedActive;
  useEffect(() => {
    setWorkoutActive(active);
    return () => setWorkoutActive(false);
  }, [active, setWorkoutActive]);
  return null;
}
