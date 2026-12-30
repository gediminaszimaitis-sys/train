import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import { indexNames } from '../domain/history';
import { activeRoutines } from '../domain/routines';
import { overlayRoutines } from '../domain/change-queue';
import { useChangeQueue } from '../data/change-queue';
import { loadRoutinesData, type RoutinesData } from '../data/routines-client';
import { useCachedResource } from '../data/use-cached-resource';
import { useLocalizedNames } from '../data/use-localized-names';
import { trainLt as lt } from '../i18n/lt';
import { ReadError } from './read-error';
import { exerciseFromInfo, isSetExercise } from '../domain/workout-edit';
import type { Routine } from '../domain/routines';
import { useWorkouts } from '../data/workouts';
import { StartProblem, useStarter } from './live-start';
import { Btn, Card, Muted, SectionTitle } from './ui';

/** Sets of a routine exercise that has no set count of its own. */
const DEFAULT_SETS = 3;

/** The workout a routine starts: its exercises in order, with their kind and name. Cardio becomes cardio cards (after the sets). */
export function specFromRoutine(r: Routine, names: Map<string, { id: string; name: string; kind: string; loadKind: string }>) {
  const cardio = r.exercises.flatMap((e) => {
    const info = names.get(e.exercise_id);
    return info?.kind === 'cardio' ? [{ exerciseId: e.exercise_id, name: info.name }] : [];
  });
  const exercises = r.exercises.flatMap((e) => {
    const info = names.get(e.exercise_id) ?? { id: e.exercise_id, name: lt.hist.unknownExercise, kind: 'strength', loadKind: 'external' };
    if (!isSetExercise(info.kind)) return [];
    const ex = exerciseFromInfo(info, e.sets && e.sets > 0 ? e.sets : DEFAULT_SETS);
    return [{ ...ex, supersetGroup: e.superset_group, note: e.note ?? '' }];
  });
  return { name: r.name, routineId: r.id, exercises, cardio };
}

/** The owner's real routines on the "Šiandien" screen; each starts a workout. */
export function TodayRoutines() {
  const { colors } = useTheme();
  const router = useRouter();
  const res = useCachedResource<RoutinesData>('routines', loadRoutinesData);
  const names = useMemo(() => indexNames(res.data?.names ?? []), [res.data]);
  const shownNames = useLocalizedNames(names);
  const queue = useChangeQueue();
  const server = useMemo(() => res.data?.routines ?? [], [res.data]);
  const list = useMemo(() => activeRoutines(overlayRoutines(server, queue.doc, res.savedAt ?? '').routines), [server, queue.doc, res.savedAt]);
  const ws = useWorkouts();
  const starter = useStarter();
  const canStart = ws.ready && !ws.active;
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>{lt.trial.realTitle}</SectionTitle>
      {res.phase === 'loading' ? <ScreenState kind="loading" /> : null}
      {res.phase === 'error' ? <ReadError onRetry={res.refresh} info={res.errorInfo ?? undefined} /> : null}
      {res.phase === 'noConnection' ? <ScreenState kind="offline" onRetry={res.refresh} /> : null}
      {res.phase === 'ready' && list.length === 0 ? <ScreenState kind="empty" title={lt.rout.emptyTitle} hint={lt.rout.emptyHint} /> : null}
      {list.map((r) => (
        <Card key={r.id} label={r.name}>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{r.name}</Text>
          <Muted>{r.exercises.map((e) => shownNames.get(e.exercise_id)?.name ?? lt.hist.unknownExercise).join(', ') || lt.rout.noneExercises}</Muted>
          {canStart ? (
            <Btn label={lt.live.startRoutine} accessibilityLabel={lt.live.startRoutineLabel(r.name)} variant="primary" size={56} disabled={starter.busy} onPress={() => void starter.go(specFromRoutine(r, names))} />
          ) : null}
        </Card>
      ))}
      <StartProblem outcome={starter.outcome} />
      <Btn label={lt.rout.open} icon="list" onPress={() => router.navigate('/train/rutinos')} />
    </View>
  );
}
