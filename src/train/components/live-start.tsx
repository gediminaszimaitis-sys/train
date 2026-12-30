import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { formatVilniusDateTime } from '../domain/history';
import { countDone } from '../domain/workout-record';
import { useLive, type StartOutcome, type StartSpec } from '../data/live-workout';
import { useWorkouts } from '../data/workouts';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

/** True when `active` has lasted longer than `ms` (the phone's storage is taking suspiciously long to answer). */
export function useSlow(active: boolean, ms: number): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setSlow(true), ms);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [active, ms]);
  return active && slow;
}

/** Starting a workout: from "Šiandien" it opens the workout screen at once. A refusal is explained, never silent. */
export function useStarter() {
  const live = useLive();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<StartOutcome | null>(null);
  const go = async (spec: StartSpec) => {
    if (busy) return;
    setBusy(true);
    const o = await live.start(spec);
    setBusy(false);
    setOutcome(o === 'ok' || o === 'active_exists' ? null : o);
    if (o === 'ok' || o === 'active_exists') router.navigate('/train/treniruote');
  };
  return { go, busy, outcome };
}

export function StartProblem({ outcome }: { outcome: StartOutcome | null }) {
  const ws = useWorkouts();
  const o: StartOutcome | null = outcome ?? (ws.ready && ws.storageFailed ? 'blocked_broken' : ws.ready && !ws.durable ? 'blocked_not_durable' : null);
  if (!o) return null;
  const text = o === 'blocked_not_durable' ? lt.live.blockedNotDurable : o === 'blocked_broken' ? lt.live.blockedBroken : lt.live.startFailed;
  return (
    <Card label={lt.live.startBlockedTitle}>
      <Notice tone="error" variant="bodyStrong" role="alert">{lt.live.startBlockedTitle}</Notice>
      <Text variant="small">{text}</Text>
    </Card>
  );
}

/** Cancelled workouts with ticked sets, kept on the phone for 7 days: each can be brought back. */
export function CancelledList() {
  const ws = useWorkouts();
  const live = useLive();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const list = ws.cancelled.filter((c) => countDone(c) > 0).sort((a, b) => (b.cancelledAt ?? '').localeCompare(a.cancelledAt ?? ''));
  if (list.length === 0 || ws.active) return null;
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>{lt.live.cancelledTitle}</SectionTitle>
      <Muted>{lt.live.cancelledHint}</Muted>
      {list.map((c) => {
        const name = c.name || lt.live.unnamed;
        const when = formatVilniusDateTime(c.cancelledAt ?? c.startedAt);
        return (
          <Card key={c.id} label={name}>
            <Text variant="bodyStrong">{`${name} · ${when}`}</Text>
            <Muted>{lt.work.rowSub(countDone(c), c.exercises.filter((e) => e.sets.some((s) => s.done)).length)}</Muted>
            <Btn
              label={lt.live.restore}
              accessibilityLabel={lt.live.restoreLabel(name, when)}
              onPress={() => void live.restore(c).then((ok) => { setFailed(!ok); if (ok) router.navigate('/train/treniruote'); })}
            />
          </Card>
        );
      })}
      {failed ? <Notice tone="error" role="alert">{lt.live.restoreFailed}</Notice> : null}
    </View>
  );
}

/** The top of "Šiandien" when signed in: carry on with the running workout, or start an empty one. */
export function LiveToday() {
  const ws = useWorkouts();
  const starter = useStarter();
  const router = useRouter();
  const slow = useSlow(!ws.ready, 6000);
  if (!ws.ready) return slow ? <StartProblem outcome="blocked_broken" /> : <Muted>{lt.live.loading}</Muted>;
  const running = ws.active;
  return (
    <View style={{ gap: 8 }}>
      {running ? (
        <Card label={lt.live.running}>
          <Text variant="bodyStrong">{`${lt.live.running}: ${running.name || lt.live.unnamed}`}</Text>
          <Btn label={lt.live.resume} variant="primary" size={56} onPress={() => router.navigate('/train/treniruote')} />
          <Muted>{lt.live.runningHint}</Muted>
        </Card>
      ) : (
        <Btn label={lt.live.startEmpty} variant="primary" size={56} disabled={starter.busy} onPress={() => void starter.go({ name: '', routineId: null, exercises: [] })} />
      )}
      <StartProblem outcome={starter.outcome} />
      <CancelledList />
    </View>
  );
}
