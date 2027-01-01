import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Notice } from '@/components/notice';
import { SegmentedControl } from '@/components/segmented-control';
import { Text } from '@/components/text';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTokens } from '@/theme/theme-override';

import { useCardioRecords } from '../data/use-cardio-records';
import { cardioChartPoints, cardioInRange, cardioStats, formatPace, type CardioChartKind, type CardioStats } from '../domain/cardio-stats';
import { CARD_RANGES, type CardRange } from '../domain/exercise-stats';
import { formatDecimal } from '../domain/numbers';
import { localDateOf } from '../domain/vilnius-time';
import { trainLt as lt } from '../i18n/lt';
import { ProgressChart } from './progress-chart';
import { Btn, Chip, Card, Muted, SectionTitle } from './ui';

const L = lt.card.stats;
const kmText = (m: number): string => L.km(formatDecimal(Math.round(m / 10) / 100));
const KINDS: CardioChartKind[] = ['distance', 'pace', 'duration'];
const kindLabel: Record<CardioChartKind, string> = { distance: L.cardioKindDistance, pace: L.cardioKindPace, duration: L.cardioKindDuration };
const rangeLabel: Record<CardRange, string> = { '3m': L.range3m, '1y': L.range1y, all: L.rangeAll };

function useCardioStats(exerciseId: string) {
  const res = useCardioRecords();
  const stats = useMemo(() => (res.records ? cardioStats(res.records, exerciseId) : null), [res.records, exerciseId]);
  return { res, stats };
}

function Gate({ res, children }: { res: ReturnType<typeof useCardioRecords>; children: React.ReactNode }) {
  if (res.phase === 'loading' && !res.records) return <ScreenState kind="loading" />;
  if (!res.records) {
    return (
      <View style={styles.gap} testID="exercise-cardio-error">
        <Notice tone="unclear" variant="bodyStrong" role="alert">{L.noConnection}</Notice>
        <Btn label={L.retry} onPress={res.refresh} />
      </View>
    );
  }
  return <>{children}</>;
}

function Rec({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={styles.rec}>
      <Text variant="bodyStrong">{label}</Text>
      <Text variant="h2">{value}</Text>
      <Muted>{note}</Muted>
    </View>
  );
}

/** The chart and the records of a cardio exercise: distance, pace and time. An unknown number is left out, never 0. */
export function CardioOverview({ exerciseId }: { exerciseId: string }) {
  const { res, stats } = useCardioStats(exerciseId);
  return (
    <Gate res={res}>
      <View style={styles.gap} testID="exercise-stats">
        <SectionTitle>{L.title}</SectionTitle>
        {res.fromPhone || res.refreshFailed ? <Muted>{L.fromPhone}</Muted> : null}
        {stats ? <CardioBody stats={stats} /> : <Muted>{L.cardioNever}</Muted>}
      </View>
    </Gate>
  );
}

function CardioBody({ stats }: { stats: CardioStats }) {
  const [kind, setKind] = useState<CardioChartKind>('distance');
  const [range, setRange] = useState<CardRange>('all');
  const today = localDateOf(new Date().toISOString());
  const series = stats.series[kind];
  const shown = useMemo(() => cardioChartPoints(cardioInRange(series, range, today), kind), [series, range, today, kind]);
  const r = stats.records;
  const title = kind === 'distance' ? L.cardioChartDistance : kind === 'pace' ? L.cardioChartPace : L.cardioChartDuration;
  return (
    <View style={styles.gap}>
      <View style={styles.chips} accessibilityLabel={L.chartLabel}>
        {KINDS.filter((k) => stats.series[k].length > 0).map((k) => <Chip key={k} label={kindLabel[k]} selected={kind === k} onPress={() => setKind(k)} minWidth={72} />)}
      </View>
      <SegmentedControl<CardRange> label={L.rangeLabel} value={range} onChange={setRange} options={CARD_RANGES.map((x) => ({ value: x, label: rangeLabel[x] }))} />
      {shown.length === 0 ? <Muted>{stats.series[kind].length === 0 ? L.cardioNever : L.rangeEmpty}</Muted> : <ProgressChart points={shown} metric={kind === 'distance' ? 'e1rm' : 'duration'} title={title} strengthHints={false} />}
      <Card label={L.recordsTitle}>
        <SectionTitle>{L.recordsTitle}</SectionTitle>
        {r.longestDuration ? <Rec label={L.recLongestDuration} value={L.minutes(r.longestDuration.value)} note={r.longestDuration.localDate} /> : null}
        {r.longestDistance ? <Rec label={L.recLongestDistance} value={kmText(r.longestDistance.value)} note={r.longestDistance.localDate} /> : null}
        {r.bestPace ? <Rec label={L.recBestPace} value={L.pace(formatPace(r.bestPace.value))} note={r.bestPace.localDate} /> : null}
        {r.bestPace || stats.series.pace.length > 0 ? <Muted>{L.paceRuleNote}</Muted> : null}
      </Card>
    </View>
  );
}

/** The cardio records of an exercise, newest first; a tap opens the record. */
export function CardioHistory({ exerciseId, onOpenCardio }: { exerciseId: string; onOpenCardio: (id: string) => void }) {
  const tok = useTokens();
  const { res, stats } = useCardioStats(exerciseId);
  return (
    <Gate res={res}>
      <View style={styles.gap} testID="exercise-history">
        <SectionTitle>{L.historyTitle}</SectionTitle>
        {res.fromPhone || res.refreshFailed ? <Muted>{L.fromPhone}</Muted> : null}
        {stats ? (
          <>
            <Muted>{L.historyHint}</Muted>
            {stats.sessions.map((s) => {
              const parts = [
                s.type ? lt.cardioTypes[s.type as keyof typeof lt.cardioTypes] ?? s.type : null,
                s.durationS !== null ? L.minutes(s.durationS) : null,
                s.distanceM !== null ? kmText(s.distanceM) : null,
                s.paceSPerKm !== null ? L.pace(formatPace(s.paceSPerKm)) : null,
                s.avgHr !== null ? L.hr(s.avgHr) : null,
                s.rpe !== null ? lt.progress.rpe(formatDecimal(s.rpe)) : null,
              ].filter(Boolean) as string[];
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={L.historyOpenCardio(s.localDate)}
                  onPress={() => onOpenCardio(s.id)}
                  testID={`history-row-${s.localDate}`}
                  style={({ pressed }) => [styles.row, { borderColor: tok.color.lineStrong, backgroundColor: pressed ? tok.color.lineStrong : tok.color.surface }]}
                >
                  <Text variant="bodyStrong">{s.localDate}</Text>
                  <Text>{parts.length > 0 ? parts.join(' · ') : '–'}</Text>
                  {s.isLongest ? <Muted>{L.cardioLongest}</Muted> : null}
                </Pressable>
              );
            })}
          </>
        ) : (
          <Muted>{L.cardioNever}</Muted>
        )}
      </View>
    </Gate>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  rec: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { minHeight: 56, borderWidth: 1, borderRadius: 10, padding: 12, gap: 2 },
});
