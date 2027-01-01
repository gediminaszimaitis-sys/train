import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTokens } from '@/theme/theme-override';

import { loadExerciseNames } from '../data/history-client';
import { useCachedResource } from '../data/use-cached-resource';
import { useProgress } from '../data/use-progress';
import { useStalls } from '../data/use-stalls';
import { formatVilniusDateTime, type ExerciseName } from '../domain/history';
import { exerciseProgress, type ExerciseProgress } from '../domain/progress';
import { formatValue } from '../domain/progress-view';
import { localDateOf } from '../domain/vilnius-time';
import { trainLt as lt } from '../i18n/lt';
import { useExerciseCard } from './exercise-card-host';
import { ExerciseSearch } from './exercise-search';
import { WeeklyMusclesView } from './weekly-muscles-view';
import { ReadError } from './read-error';
import { Chip, Muted } from './ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

function rowLine(p: ExerciseProgress): string {
  const v = formatValue(p.metric, p.best.value);
  const date = p.best.localDate;
  return p.metric === 'e1rm' ? lt.progress.rowE1rm(v, date) : p.metric === 'reps' ? lt.progress.rowReps(v, date) : p.metric === 'assist' ? lt.progress.rowAssist(v, date) : lt.progress.rowDuration(v, date);
}

/** The exercises that have progress (search, best number, stall mark); a tap opens the exercise card (TR-1.10). Works from the copy on the phone without a connection. */
export function ProgressView() {
  const tok = useTokens();
  const res = useProgress();
  const exercises = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const { openCard } = useExerciseCard();
  const [tab, setTab] = useState<'exercises' | 'weeks'>('exercises');
  const progress = useMemo(() => (res.workouts ? exerciseProgress(res.workouts) : null), [res.workouts]);
  const stalls = useStalls(localDateOf(new Date().toISOString()), { recentOnly: true });
  const items = useMemo(() => (exercises.data ?? []).filter((e) => progress?.has(e.id)), [exercises.data, progress]);

  if (res.phase === 'loading' && !res.workouts) return <ScreenState kind="loading" />;
  if (!res.workouts || !progress) {
    return res.phase === 'error' ? <ReadError onRetry={res.refresh} info={res.errorInfo ?? undefined} /> : <ScreenState kind="offline" hint={lt.progress.noConnHint} onRetry={res.refresh} />;
  }

  const when = res.savedAt ? formatVilniusDateTime(res.savedAt) : '';
  const stale = res.fromPhone || res.refreshFailed;
  const status = res.refreshing && !res.fromPhone ? lt.progress.refreshing : lt.progress.fresh(when);

  return (
    <View style={styles.gap}>
      {stale && !(res.refreshing && !res.fromPhone) ? <Notice tone="unclear" variant="small">{lt.progress.fromPhone(when)}</Notice> : <Muted>{status}</Muted>}
      {res.saveFailed ? <Notice tone="error" variant="bodyStrong" role="alert">{lt.progress.saveFailed}</Notice> : null}
      {(
        <View style={styles.chips} accessibilityRole="tablist">
          <Chip label={lt.progress.tabExercises} selected={tab === 'exercises'} onPress={() => setTab('exercises')} minWidth={110} />
          <Chip label={lt.progress.tabWeeks} selected={tab === 'weeks'} onPress={() => setTab('weeks')} minWidth={110} />
        </View>
      )}
      {tab === 'weeks' ? (
        <WeeklyMusclesView workouts={res.workouts} />
      ) : progress.size === 0 ? (
        <ScreenState kind="empty" title={lt.progress.emptyTitle} hint={lt.progress.emptyHint} />
      ) : (
        <ExerciseSearch
          items={items}
          label={lt.progress.listLabel}
          hint={lt.progress.listHint}
          noneText={lt.progress.listNone}
          render={(e, n) => {
            const p = progress.get(e.id)!;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={lt.progress.openLabel(n.main)}
                onPress={() => openCard(e.id)}
                style={({ pressed }) => [styles.row, { borderColor: tok.color.lineStrong, backgroundColor: pressed ? tok.color.lineStrong : tok.color.surface }]}
              >
                <Text variant="bodyStrong">{n.main}</Text>
                {n.sub ? <Muted>{n.sub}</Muted> : null}
                <Text>{rowLine(p)}</Text>
                <Muted>{lt.progress.rowCount(p.points.length)}</Muted>
                {stalls.has(e.id) ? <Notice tone="unclear" variant="bodyStrong">{lt.stall.rowMark}</Notice> : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  row: { minHeight: 56, borderWidth: 1, borderRadius: 10, padding: 12, gap: 2 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
