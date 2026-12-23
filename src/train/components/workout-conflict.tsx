import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { workoutStore } from '@/platform/local-store';
import { useTheme } from '@/theme/use-theme';
import { formatVilniusDateTime, type WorkoutDetail } from '../domain/history';
import { newId } from '../domain/ids';
import {
  detailText, keepBothRecord, keepMineRecord, sameDay, summaryOfDetail, summaryOfRecord, type RejectedVersion, type Summary,
} from '../domain/workout-conflict';
import { recordText, type StoredWorkout } from '../domain/workout-record';
import { loadDetail, loadExerciseNames, withTimeout } from '../data/history-client';
import { createRejectedRepo } from '../data/rejected-versions';
import { getSupabase } from '../data/supabase';
import { useWorkoutsOptional } from '../data/workouts';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted } from './ui';

type Load = { phase: 'loading' } | { phase: 'offline' } | { phase: 'gone' } | { phase: 'ready'; detail: WorkoutDetail };
type Step = 'choose' | 'confirmBoth' | 'working' | 'failed';

/**
 * The server said "conflict" to a finished workout: it already has a different version of it. Both versions are shown and
 * the owner chooses: keep mine, keep the server's, or keep both (then that day has two workouts, and says so first).
 */
export function WorkoutConflict({ w }: { w: StoredWorkout }) {
  const { colors } = useTheme();
  const ws = useWorkoutsOptional();
  const [load, setLoad] = useState<Load>({ phase: 'loading' });
  const [step, setStep] = useState<Step>('choose');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = getSupabase();
      if (!sb) return alive && setLoad({ phase: 'offline' });
      try {
        const d = await withTimeout(loadDetail(sb, { kind: 'workout', id: w.id }), 20_000);
        if (alive) setLoad(d && d.kind === 'workout' ? { phase: 'ready', detail: d } : { phase: 'gone' });
      } catch {
        if (alive) setLoad({ phase: 'offline' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [w.id, tick]);

  const mine = summaryOfRecord(w);
  const theirs = load.phase === 'ready' ? summaryOfDetail(load.detail) : null;

  const run = useCallback(async (work: () => Promise<void>) => {
    setStep('working');
    try {
      await work();
      ws?.reload();
      void ws?.sendNow();
    } catch {
      setStep('failed');
    }
  }, [ws]);

  if (!ws?.repo || !ws.userId) return null;
  const { repo, userId } = ws;
  const rejected = createRejectedRepo(workoutStore, userId);
  const keep = async (v: Omit<RejectedVersion, 'key' | 'keptAt'>) => rejected.add({ ...v, key: newId(), keptAt: new Date().toISOString() });

  async function keepMine() {
    if (load.phase !== 'ready') return;
    const d = load.detail;
    await run(async () => {
      const names = new Map<string, string>();
      try {
        const sb = getSupabase();
        if (sb) for (const n of await withTimeout(loadExerciseNames(sb), 10_000)) names.set(n.id, n.name);
      } catch {
        // without names the text shows the exercise ids: still readable, still kept
      }
      // the server's version is kept on the phone first; only then is mine sent over it
      await keep({ workoutId: w.id, side: 'server', summary: summaryOfDetail(d), text: detailText(d, (id) => names.get(id) ?? id), detail: d });
      const r = await repo.write(keepMineRecord(w, d.revision), w.version);
      if (!r.ok) throw new Error('stale');
    });
  }

  async function keepTheirs() {
    await run(async () => {
      await keep({ workoutId: w.id, side: 'mine', summary: mine, text: recordText(w), record: w });
      await repo.remove(w.id, w.version); // only after the phone has kept it for 30 days
    });
  }

  async function keepBoth() {
    await run(async () => {
      const copy = keepBothRecord(w, { nameSuffix: lt.conflict.nameSuffix, notePrefix: lt.conflict.notePrefix });
      const made = await repo.create(copy); // the copy exists before the original goes
      if (!made.ok) throw new Error('stale');
      await repo.remove(w.id, w.version);
    });
  }

  const line = (s: Summary) => lt.conflict.line(s.name, formatVilniusDateTime(s.startedAt));
  const busy = step === 'working';

  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 15, fontWeight: '700' }}>{'⚠ ' + lt.conflict.title}</Text>
      <Muted>{lt.conflict.body}</Muted>
      <Card label={lt.conflict.mine}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{lt.conflict.mine}</Text>
        <Text style={{ color: colors.text }}>{line(mine)}</Text>
        <Muted>{lt.work.rowSub(mine.sets, mine.exercises)}</Muted>
      </Card>
      {load.phase === 'loading' ? <Muted>{lt.conflict.loading}</Muted> : null}
      {load.phase === 'offline' || load.phase === 'gone' ? (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + (load.phase === 'gone' ? lt.conflict.gone : lt.conflict.offline)}</Text>
          <Btn label={lt.work.retry} onPress={() => { setLoad({ phase: 'loading' }); setTick((t) => t + 1); }} />
        </View>
      ) : null}
      {theirs ? (
        <Card label={lt.conflict.theirs}>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{lt.conflict.theirs}</Text>
          <Text style={{ color: colors.text }}>{line(theirs)}</Text>
          <Muted>{lt.work.rowSub(theirs.sets, theirs.exercises)}</Muted>
        </Card>
      ) : null}

      {theirs && step === 'confirmBoth' ? (
        <Card label={lt.conflict.bothTitle(mine.localDate)}>
          <Text accessibilityRole="alert" style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{'⚠ ' + lt.conflict.bothTitle(mine.localDate)}</Text>
          <Text style={{ color: colors.text }}>{`1. ${lt.conflict.theirs}: ${line(theirs)}`}</Text>
          <Text style={{ color: colors.text }}>{`2. ${lt.conflict.mine}: ${line({ ...mine, name: mine.name + lt.conflict.nameSuffix })}`}</Text>
          {!sameDay(mine, theirs) ? <Muted>{`(${lt.conflict.theirs}: ${theirs.localDate})`}</Muted> : null}
          <Muted>{lt.conflict.bothBody}</Muted>
          <Btn label={lt.conflict.bothYes} variant="primary" disabled={busy} onPress={() => void keepBoth()} />
          <Btn label={lt.conflict.bothNo} variant="plain" disabled={busy} onPress={() => setStep('choose')} />
        </Card>
      ) : null}

      {theirs && (step === 'choose' || step === 'working' || step === 'failed') ? (
        <View style={{ gap: 6 }}>
          <Btn label={lt.conflict.keepMine} variant="primary" disabled={busy} onPress={() => void keepMine()} />
          <Muted>{lt.conflict.keepMineHint}</Muted>
          <Btn label={lt.conflict.keepTheirs} disabled={busy} onPress={() => void keepTheirs()} />
          <Muted>{lt.conflict.keepTheirsHint}</Muted>
          <Btn label={lt.conflict.keepBoth} disabled={busy} onPress={() => setStep('confirmBoth')} />
          <Muted>{lt.conflict.keepBothHint}</Muted>
          {busy ? <Muted>{lt.conflict.working}</Muted> : null}
          {step === 'failed' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.conflict.failed}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
