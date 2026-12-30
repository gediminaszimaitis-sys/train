import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';

import { loadExerciseNames } from '../data/history-client';
import { useCachedResource } from '../data/use-cached-resource';
import { useProgress } from '../data/use-progress';
import { useStalls } from '../data/use-stalls';
import { StallNotice } from './stall-notice';
import { formatVilniusDateTime, type ExerciseName } from '../domain/history';
import { formatDecimal } from '../domain/numbers';
import { exerciseProgress, type ExerciseProgress, type Metric, type SessionPoint } from '../domain/progress';
import { formatValue, heaviestOf, inRange, RANGES, setText, unitOf, type Range } from '../domain/progress-view';
import type { Stall } from '../domain/stall';
import { localDateOf } from '../domain/vilnius-time';
import { trainLt as lt } from '../i18n/lt';
import { ExerciseSearch } from './exercise-search';
import { ProgressChart } from './progress-chart';
import { WeeklyMusclesView } from './weekly-muscles-view';
import { ReadError } from './read-error';
import { Btn, Card, Chip, Muted, SectionTitle } from './ui';

const rangeLabel: Record<Range, string> = { '3m': lt.progress.range3, '6m': lt.progress.range6, all: lt.progress.rangeAll };

function rowLine(p: ExerciseProgress): string {
  const v = formatValue(p.metric, p.best.value);
  const date = p.best.localDate;
  return p.metric === 'e1rm' ? lt.progress.rowE1rm(v, date) : p.metric === 'reps' ? lt.progress.rowReps(v, date) : p.metric === 'assist' ? lt.progress.rowAssist(v, date) : lt.progress.rowDuration(v, date);
}

const chartTitle = (m: Metric): string => (m === 'e1rm' ? lt.progress.chartTitleE1rm : m === 'reps' ? lt.progress.chartTitleReps : m === 'assist' ? lt.progress.chartTitleAssist : lt.progress.chartTitleDuration);

/** The exercises that have progress, and one exercise's best sets, chart and table. Works from the copy on the phone without a connection. */
export function ProgressView() {
  const { colors } = useTheme();
  const res = useProgress();
  const exercises = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<'exercises' | 'weeks'>('exercises');
  const progress = useMemo(() => (res.workouts ? exerciseProgress(res.workouts) : null), [res.workouts]);
  const names = useMemo(() => new Map((exercises.data ?? []).map((e) => [e.id, e])), [exercises.data]);
  const stalls = useStalls(localDateOf(new Date().toISOString()), { recentOnly: true });
  const items = useMemo(() => (exercises.data ?? []).filter((e) => progress?.has(e.id)), [exercises.data, progress]);

  if (res.phase === 'loading' && !res.workouts) return <ScreenState kind="loading" />;
  if (!res.workouts || !progress) {
    return res.phase === 'error' ? <ReadError onRetry={res.refresh} info={res.errorInfo ?? undefined} /> : <ScreenState kind="offline" hint={lt.progress.noConnHint} onRetry={res.refresh} />;
  }

  const when = res.savedAt ? formatVilniusDateTime(res.savedAt) : '';
  const stale = res.fromPhone || res.refreshFailed;
  const status = res.refreshing && !res.fromPhone ? lt.progress.refreshing : stale ? '⚠ ' + lt.progress.fromPhone(when) : lt.progress.fresh(when);
  const chosen = selected ? progress.get(selected) : undefined;

  return (
    <View style={styles.gap}>
      <Muted>{status}</Muted>
      {res.saveFailed ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + lt.progress.saveFailed}</Text> : null}
      {!chosen ? (
        <View style={styles.chips} accessibilityRole="tablist">
          <Chip label={lt.progress.tabExercises} selected={tab === 'exercises'} onPress={() => setTab('exercises')} minWidth={110} />
          <Chip label={lt.progress.tabWeeks} selected={tab === 'weeks'} onPress={() => setTab('weeks')} minWidth={110} />
        </View>
      ) : null}
      {tab === 'weeks' && !chosen ? (
        <WeeklyMusclesView workouts={res.workouts} />
      ) : progress.size === 0 ? (
        <ScreenState kind="empty" title={lt.progress.emptyTitle} hint={lt.progress.emptyHint} />
      ) : chosen ? (
        <Detail p={chosen} info={names.get(chosen.exerciseId)} stall={stalls.get(chosen.exerciseId)} onBack={() => setSelected(null)} />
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
                onPress={() => setSelected(e.id)}
                style={({ pressed }) => [styles.row, { borderColor: colors.border, backgroundColor: pressed ? colors.border : colors.surface }]}
              >
                <Text style={[styles.rowTitle, { color: colors.text }]}>{n.main}</Text>
                {n.sub ? <Muted>{n.sub}</Muted> : null}
                <Text style={{ color: colors.text }}>{rowLine(p)}</Text>
                <Muted>{lt.progress.rowCount(p.points.length)}</Muted>
                {stalls.has(e.id) ? <Text style={{ color: colors.text, fontWeight: '700' }}>{'⚠ ' + lt.stall.rowMark}</Text> : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

function Detail({ p, info, stall, onBack }: { p: ExerciseProgress; info: ExerciseName | undefined; stall: Stall | undefined; onBack: () => void }) {
  const { colors } = useTheme();
  const [range, setRange] = useState<Range>('all');
  const today = localDateOf(new Date().toISOString());
  const shown = useMemo(() => inRange(p.points, range, today), [p.points, range, today]);
  const heaviest = useMemo(() => heaviestOf(p), [p]);
  const unit = unitOf(p.metric, p.loadKind);
  const val = (v: number) => `${formatValue(p.metric, v)}${unit && p.metric !== 'duration' ? ' ' + unit : ''}`;
  const sets = (pt: SessionPoint) => (pt.best ? setText(pt.best) + (pt.best.rpe !== null ? ` · ${lt.progress.rpe(formatDecimal(pt.best.rpe))}` : '') : '');
  const machine = p.loadKind === 'external' && (info?.equipment === 'machine' || info?.equipment === 'cable');
  const name = info?.name ?? lt.hist.unknownExercise;

  return (
    <View style={styles.gap}>
      <Btn label={lt.progress.back} icon="chevron-back" onPress={onBack} style={styles.back} />
      <Text accessibilityRole="header" style={[styles.h1, { color: colors.text }]}>{name}</Text>

      {stall ? <StallNotice stall={stall} name={name} /> : null}

      <Card label={lt.progress.bestSet}>
        <SectionTitle>{p.metric === 'e1rm' ? lt.progress.bestSet : p.metric === 'reps' ? lt.progress.mostReps : p.metric === 'assist' ? lt.progress.leastAssist : lt.progress.longest}</SectionTitle>
        <Text style={[styles.big, { color: colors.text }]}>{p.best.best ? setText(p.best.best) : val(p.best.value)}</Text>
        {p.metric === 'e1rm' ? <Text style={{ color: colors.text }}>{`${lt.progress.e1rmWord} ${val(p.best.value)}${p.best.lowAccuracy ? ` (${lt.progress.lowAccuracy})` : ''}`}</Text> : null}
        <Muted>{[p.best.localDate, p.best.best?.rpe != null ? lt.progress.rpe(formatDecimal(p.best.best.rpe)) : null].filter(Boolean).join(' · ')}</Muted>
        {heaviest ? (
          <>
            <SectionTitle>{p.metric === 'e1rm' ? lt.progress.heaviestSet : lt.progress.mostAdded}</SectionTitle>
            <Text style={[styles.big, { color: colors.text }]}>{p.metric === 'e1rm' ? setText(heaviest.ref) : `${lt.progress.added(formatDecimal(heaviest.ref.weight ?? 0))} × ${heaviest.ref.reps ?? '–'}`}</Text>
            <Muted>{[heaviest.point.localDate, heaviest.ref.rpe !== null ? lt.progress.rpe(formatDecimal(heaviest.ref.rpe)) : null].filter(Boolean).join(' · ')}</Muted>
          </>
        ) : null}
        <SectionTitle>{lt.progress.latest}</SectionTitle>
        <Muted>{`${p.latest.localDate} · ${val(p.latest.value)}${p.latest.best ? ' · ' + setText(p.latest.best) : ''}`}</Muted>
        {p.loadKind === 'per_hand' ? <Muted>{lt.progress.handNote}</Muted> : null}
        {p.loadKind === 'assisted' ? <Muted>{lt.progress.assistNote}</Muted> : null}
        {machine ? <Muted>{lt.progress.machineNote}</Muted> : null}
      </Card>

      <View style={styles.chips} accessibilityLabel={lt.progress.rangeLabel}>
        {RANGES.map((r) => <Chip key={r} label={rangeLabel[r]} selected={range === r} onPress={() => setRange(r)} minWidth={72} />)}
      </View>
      {shown.length === 0 ? (
        <Muted>{lt.progress.rangeEmpty}</Muted>
      ) : (
        <>
          <ProgressChart points={shown} metric={p.metric} title={chartTitle(p.metric)} />
          <SectionTitle>{lt.progress.tableTitle}</SectionTitle>
          {[...shown].reverse().map((pt) => (
            <View key={pt.workoutId} testID={`progress-row-${pt.localDate}`} style={[styles.tr, { borderColor: colors.border }]}>
              <Text style={[styles.td, { color: colors.text, fontWeight: '700' }]}>{pt.localDate}</Text>
              <Text style={{ color: colors.text, flex: 1 }}>
                {[val(pt.value), sets(pt), pt.isRecord ? lt.progress.record : null, pt.lowAccuracy ? lt.progress.lowAccuracy : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  back: { alignSelf: 'flex-start' },
  row: { minHeight: 56, borderWidth: 1, borderRadius: 10, padding: 12, gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: '700' },
  h1: { fontSize: 20, fontWeight: '700' },
  big: { fontSize: 22, fontWeight: '700' },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  tr: { flexDirection: 'row', gap: 10, borderBottomWidth: 1, paddingVertical: 8 },
  td: { width: 92 },
});
