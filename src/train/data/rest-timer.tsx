import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { acquireWakeLock } from '@/platform/capabilities';
import { playBeep, prepareSound, readPref, writePref } from '@/platform/rest-signal';

import { adjustRest as adjust, isDone, parseRest, settleRest, shouldBeep, startRest, type Rest } from '../domain/rest-state';
import { getPrefs, usePrefs } from './prefs';
import { useWorkouts } from './workouts';

export type RestState = {
  /** The running (or just finished) rest of the workout in progress, or null. */
  rest: Rest | null;
  /** After a ticked set. `totalS` comes from the exercise's settings. */
  start: (workoutId: string, exerciseId: string, setId: string, totalS: number, provisional?: boolean) => void;
  /** The exercise settings have been read: a rest started with the default takes the owner's time. */
  settle: (totalS: number) => void;
  adjust: (deltaS: number) => void;
  skip: () => void;
  /** The set that started the rest lost its tick: the rest stops. Any other set is left alone. */
  stopFor: (setId: string) => void;
  /** The screen is meant to stay on, but the phone did not allow it. */
  awakeFailed: boolean;
};

const Ctx = createContext<RestState | null>(null);
const keyOf = (userId: string) => `train.rest.v1.${userId}`;

/**
 * The rest timer and the screen wake lock of the workout in progress. Neither can ever stop a set from being recorded:
 * every call into the phone is guarded, and a failure only means no sound or a screen that may go dark.
 */
export function RestTimerProvider({ children }: { children: ReactNode }) {
  const ws = useWorkouts();
  const prefs = usePrefs();
  const userId = ws.userId;
  const [rest, setRest] = useState<Rest | null>(null);
  const loadedFor = useRef<string | null>(null);

  const save = useCallback((r: Rest | null) => {
    if (!userId) return;
    writePref(keyOf(userId), r ? JSON.stringify(r) : '');
  }, [userId]);

  // After the app was closed and opened again the rest is read back: it still counts to the same end time.
  useEffect(() => {
    if (!userId || loadedFor.current === userId) return;
    loadedFor.current = userId;
    const raw = readPref(keyOf(userId));
    const t = setTimeout(() => setRest(parseRest(raw)), 0);
    return () => clearTimeout(t);
  }, [userId]);

  // Only the workout in progress has a rest.
  const activeId = ws.active?.id ?? null;
  useEffect(() => {
    if (!ws.ready || !rest) return;
    if (activeId !== rest.workoutId) {
      const t = setTimeout(() => {
        setRest(null);
        save(null);
      }, 0);
      return () => clearTimeout(t);
    }
  }, [ws.ready, activeId, rest, save]);

  const start = useCallback((workoutId: string, exerciseId: string, setId: string, totalS: number, provisional = false) => {
    try {
      prepareSound();
    } catch {
      // never blocks the set
    }
    const r = startRest(workoutId, exerciseId, setId, totalS, Date.now(), provisional);
    setRest(r);
    save(r);
  }, [save]);
  const adjustFn = useCallback((deltaS: number) => {
    setRest((cur) => {
      if (!cur) return cur;
      const next = adjust(cur, deltaS, Date.now());
      save(next);
      return next;
    });
  }, [save]);
  const settle = useCallback((totalS: number) => {
    setRest((cur) => {
      if (!cur?.provisional) return cur;
      const next = settleRest(cur, totalS, Date.now());
      save(next);
      return next;
    });
  }, [save]);
  const skip = useCallback(() => {
    setRest(null);
    save(null);
  }, [save]);
  const stopFor = useCallback((setId: string) => {
    setRest((cur) => {
      if (!cur || cur.setId !== setId) return cur;
      save(null);
      return null;
    });
  }, [save]);

  // The sound: when the end passes (checked a few times a second), once per end time, and not when it is already late.
  const beeped = useRef<number | null>(null);
  const endsAt = rest?.endsAt ?? null;
  const soundOn = prefs.sound;
  useEffect(() => {
    if (endsAt === null || rest === null) return;
    const check = () => {
      const now = Date.now();
      if (beeped.current === endsAt || !isDone(rest, now)) return;
      beeped.current = endsAt;
      if (soundOn && shouldBeep(rest, now) && getPrefs().sound) playBeep();
    };
    check();
    const id = setInterval(check, 250);
    document?.addEventListener?.('visibilitychange', check);
    return () => {
      clearInterval(id);
      document?.removeEventListener?.('visibilitychange', check);
    };
  }, [endsAt, rest, soundOn]);

  // The screen stays on only while a workout is in progress (and the owner has not turned it off).
  const wantAwake = ws.ready && ws.active !== null && prefs.keepAwake;
  const [awakeFailed, setAwakeFailed] = useState(false);
  useEffect(() => {
    if (!wantAwake) return;
    let cancelled = false;
    let release = () => {};
    const acquire = async () => {
      try {
        const r = await acquireWakeLock(() => undefined);
        if (cancelled) {
          r.release();
          return;
        }
        release = r.release;
        setAwakeFailed(r.status !== 'ok');
      } catch {
        if (!cancelled) setAwakeFailed(true);
      }
    };
    void acquire();
    // The phone ends the lock when the app is hidden: take it again when the app is back in front.
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        release();
        void acquire();
      }
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      release();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, [wantAwake]);

  const value = useMemo<RestState>(
    () => ({ rest, start, settle, adjust: adjustFn, skip, stopFor, awakeFailed: wantAwake && awakeFailed }),
    [rest, start, settle, adjustFn, skip, stopFor, wantAwake, awakeFailed],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRest(): RestState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRest must be used inside RestTimerProvider');
  return v;
}
