import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { acquireExclusive, onExclusiveLost, type Hold } from '@/platform/exclusive';
import { workoutStore } from '@/platform/local-store';
import type { LocalStore } from '@/platform/local-store-types';
import { getQueryParam } from '@/platform/query-param';
import { Screen } from '@/components/screen';
import { useSession } from '@/train/data/use-session-store';
import { WorkoutSession } from '@/train/data/workout-session';
import { createWorkoutRepo, restoreWorkout } from '@/train/data/workout-store';
import { useWorkouts } from '@/train/data/workouts';
import { newExercise, newWorkout, type StoredWorkout } from '@/train/domain/workout-record';
import { trainLt as lt } from '@/train/i18n/lt';
import { Btn, Muted } from '@/train/components/ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

/** Only in test builds (EXPO_PUBLIC_TEST_HARNESS=1): drives the phone storage from a real browser. Not in the app people use. */
export const HARNESS_ON = process.env.EXPO_PUBLIC_TEST_HARNESS === '1';

const tickOf = (w: StoredWorkout, ei: number, si: number): StoredWorkout => ({
  ...w,
  exercises: w.exercises.map((e, i) => (i !== ei ? e : {
    ...e,
    sets: e.sets.map((s, j) => (j !== si ? s : { ...s, weight: e.kind === 'time' ? null : 60, reps: e.kind === 'time' ? null : 8, durationS: e.kind === 'time' ? 45 : null, done: true, completedAt: new Date().toISOString() })),
  })),
});

/** What the test asks of the storage: ?lete=2000 delays every operation, ?klaida=1 makes it fail until "Taisyti saugyklą". */
const flaky = { delayMs: Number(getQueryParam('lete') ?? 0) || 0, failing: getQueryParam('klaida') === '1' };

function Harness() {
  const ws = useWorkouts();
  const [, redraw] = useState(0);
  const ids = (getQueryParam('pratimai') ?? '00000000-0000-4000-8000-0000000000a1,00000000-0000-4000-8000-0000000000a2').split(',');
  const repo = useMemo(() => {
    if (!ws.userId) return null;
    const f = flaky;
    const gate = async () => {
      if (f.delayMs) await new Promise((r) => setTimeout(r, f.delayMs));
      if (f.failing) throw new Error('storage failed');
    };
    const store: LocalStore = {
      get: async (k) => (await gate(), workoutStore.get(k)),
      set: async (k, v) => (await gate(), workoutStore.set(k, v)),
      remove: async (k) => (await gate(), workoutStore.remove(k)),
      keys: async (p) => (await gate(), workoutStore.keys(p)),
      update: async (k, n) => (await gate(), workoutStore.update(k, n)),
    } as LocalStore;
    return createWorkoutRepo(store, ws.userId);
  }, [ws.userId]);
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [mine, setMine] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [lost, setLost] = useState(false);
  const hold = useRef<Hold | null>(null);
  const view = useSession(session);

  const attach = useCallback(async (rec: StoredWorkout, steal = false) => {
    if (!repo) return;
    const h = await acquireExclusive('train-workout-' + rec.id, { steal });
    if (!h) {
      setBlocked(true);
      return;
    }
    hold.current = h;
    setBlocked(false);
    setLost(false);
    setSession(new WorkoutSession(repo, rec));
    setMine(true);
  }, [repo]);

  useEffect(() => {
    if (!session) return;
    return onExclusiveLost('train-workout-' + session.stored.id, () => {
      session.close();
      setLost(true);
      setMine(false);
    });
  }, [session]);

  // Opening the app: the workout in progress is taken from the storage.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !ws.ready || !ws.active) return;
    started.current = true;
    void attach(ws.active);
  }, [ws.ready, ws.active, attach]);

  async function start() {
    if (!repo || !ws.userId) return;
    const w = newWorkout({
      userId: ws.userId, name: 'Bandymo treniruotė', now: new Date(),
      exercises: [
        newExercise({ exerciseId: ids[0], kind: 'strength', loadKind: 'external', sets: 3, name: 'Fiktyvus spaudimas' }),
        newExercise({ exerciseId: ids[1] ?? ids[0], kind: 'time', loadKind: 'none', sets: 1, name: 'Fiktyvus planka' }),
      ],
    });
    started.current = true;
    const r = await repo.start(w);
    if (r.ok) await attach(r.record);
  }

  const rec = view.stored;
  return (
    <View style={{ gap: 8 }}>
      <Text>{`Vartotojas: ${ws.userId ? 'yra' : 'nėra'}`}</Text>
      {!session && !blocked ? <Btn label={lt.harness.start} onPress={() => void start()} disabled={!ws.ready || !repo} /> : null}
      {blocked ? (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="alert">{lt.harness.otherWindow}</Text>
          <Btn label={lt.harness.takeOver} onPress={() => ws.active && void attach(ws.active, true)} />
        </View>
      ) : null}
      {lost ? <Text accessibilityRole="alert">{lt.harness.lost}</Text> : null}
      {session && rec ? (
        <View style={{ gap: 6 }}>
          <Text>{`Būsena: ${view.status}`}</Text>
          {view.status === 'failed' || view.status === 'slow' ? <Notice tone="unclear" role="alert">{lt.harness.notStored}</Notice> : null}
          {view.status === 'taken' ? <Text accessibilityRole="alert">{lt.harness.lost}</Text> : null}
          {rec.exercises.map((e, ei) => e.sets.map((s, si) => (
            <View key={s.id} style={{ gap: 4 }}>
              <Text>{`Serija ${ei + 1}.${si + 1}: ${s.done ? '✓' : '–'}`}</Text>
              <Btn label={`Pažymėti ${ei + 1}.${si + 1}`} disabled={!mine} onPress={() => void session.apply((w) => tickOf(w, ei, si))} />
            </View>
          )))}
          <Btn label={lt.harness.tickAll} disabled={!mine} onPress={() => { rec.exercises.forEach((e, ei) => e.sets.forEach((_, si) => void session.apply((w) => tickOf(w, ei, si)))); }} />
          <Btn label={lt.harness.fix} onPress={() => { flaky.failing = false; flaky.delayMs = 0; session.retry(); redraw((n) => n + 1); }} />
          <Btn label={lt.harness.finish} disabled={!mine} onPress={() => session && void session.finish(new Date()).then((r) => { if (r.ok) { hold.current?.release(); setSession(null); } })} />
          <Btn label={lt.harness.cancel} disabled={!mine} onPress={() => session && void session.cancel(new Date()).then((r) => { if (r.ok) { hold.current?.release(); setSession(null); } })} />
          <Text selectable>{`JSON: ${JSON.stringify(rec)}`}</Text>
        </View>
      ) : null}
      {ws.cancelled.map((c) => (
        <Btn key={c.id} label={`Atkurti ${c.name}`} onPress={() => repo && void restoreWorkout(repo, c).then((r) => r.ok && void attach(r.record))} />
      ))}
      <Muted>{`Neišsiųsta: ${ws.unsent.length} · atšaukta: ${ws.cancelled.length} · neskaitomų: ${ws.unreadable}`}</Muted>
    </View>
  );
}

export default function StorageHarnessRoute() {
  return <Screen title={lt.harness.title}>{HARNESS_ON ? <Harness /> : null}</Screen>;
}
