import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Notice } from '@/components/notice';
import { SegmentedControl } from '@/components/segmented-control';
import { Text } from '@/components/text';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';

import { useProgress } from '../data/use-progress';
import { useStalls } from '../data/use-stalls';
import { CARD_RANGES, chartKindsOf, exerciseStats, inCardRange, type CardRange, type ChartKind, type ExerciseStats, type Rec } from '../domain/exercise-stats';
import { formatDecimal } from '../domain/numbers';
import { formatValue, setText } from '../domain/progress-view';
import { localDateOf } from '../domain/vilnius-time';
import { trainLt as lt } from '../i18n/lt';
import { ProgressChart } from './progress-chart';
import { StallNotice } from './stall-notice';
import { Btn, Card, Chip, Muted, SectionTitle } from './ui';

const L = lt.card.stats;
const rangeLabel: Record<CardRange, string> = { '3m': L.range3m, '1y': L.range1y, all: L.rangeAll };
const kindLabel: Record<ChartKind, string> = { heaviest: L.kindHeaviest, e1rm: L.kindE1rm, bestSet: L.kindBestSet, native: L.kindNative };

const kg = (v: number): string => `${formatDecimal(v)} kg`;
const line = (main: string, rec: Rec, extra?: string | null): string => [main, rec.localDate, extra].filter(Boolean).join(' · ');

function RecordRow({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={styles.rec}>
      <Text variant="bodyStrong">{label}</Text>
      <Text variant="h2">{value}</Text>
      <Muted>{note}</Muted>
    </View>
  );
}

/** The chart, the records and the "reps → best weight" table of one exercise, from the phone's copy of the workouts when there is no connection. */
export function ExerciseOverviewStats({ exerciseId, equipment, name }: { exerciseId: string; equipment: string | null; name: string }) {
  const res = useProgress();
  const stall = useStalls(localDateOf(new Date().toISOString()), { recentOnly: true }).get(exerciseId);
  const stats = useMemo(() => (res.workouts ? exerciseStats(res.workouts, exerciseId) : null), [res.workouts, exerciseId]);
  if (res.phase === 'loading' && !res.workouts) return <ScreenState kind="loading" />;
  if (!res.workouts) {
    return (
      <View style={styles.gap} testID="exercise-stats-error">
        <Notice tone="unclear" variant="bodyStrong" role="alert">{L.noConnection}</Notice>
        <Btn label={L.retry} onPress={res.refresh} />
      </View>
    );
  }
  const stale = res.fromPhone || res.refreshFailed;
  return (
    <View style={styles.gap} testID="exercise-stats">
      <SectionTitle>{L.title}</SectionTitle>
      {stale ? <Muted>{L.fromPhone}</Muted> : null}
      {stall ? <StallNotice stall={stall} name={name} /> : null}
      {stats ? <StatsBody stats={stats} equipment={equipment} /> : <Muted>{L.neverDone}</Muted>}
    </View>
  );
}

function StatsBody({ stats, equipment }: { stats: ExerciseStats; equipment: string | null }) {
  const kinds = chartKindsOf(stats);
  const [kind, setKind] = useState<ChartKind>(kinds[0]);
  const [range, setRange] = useState<CardRange>('all');
  const today = localDateOf(new Date().toISOString());
  const active = kinds.includes(kind) ? kind : kinds[0];
  const series = active ? stats.series[active] : undefined;
  const shown = useMemo(() => inCardRange(series ?? [], range, today), [series, range, today]);
  const metric = stats.progress?.metric ?? 'e1rm';
  const r = stats.records;
  const machine = stats.loadKind === 'external' && (equipment === 'machine' || equipment === 'cable');
  const title = active === 'heaviest' ? L.chartHeaviest : active === 'bestSet' ? L.chartBestSet : metric === 'e1rm' ? lt.progress.chartTitleE1rm : metric === 'reps' ? lt.progress.chartTitleReps : metric === 'assist' ? lt.progress.chartTitleAssist : lt.progress.chartTitleDuration;
  const rpeOf = (rec: Rec): string | null => (rec.set && rec.set.rpe !== null ? lt.progress.rpe(formatDecimal(rec.set.rpe)) : null);
  const repRows = r.repTable.filter((x) => x !== null);
  return (
    <View style={styles.gap}>
      {kinds.length > 1 ? (
        <View style={styles.chips} accessibilityLabel={L.chartLabel}>
          {kinds.map((k) => <Chip key={k} label={kindLabel[k]} selected={active === k} onPress={() => setKind(k)} minWidth={72} />)}
        </View>
      ) : null}
      <SegmentedControl<CardRange> label={L.rangeLabel} value={range} onChange={setRange} options={CARD_RANGES.map((x) => ({ value: x, label: rangeLabel[x] }))} />
      {shown.length === 0 ? (
        <Muted>{L.rangeEmpty}</Muted>
      ) : (
        <ProgressChart points={shown} metric={metric} title={title} />
      )}

      <Card label={L.recordsTitle}>
        <SectionTitle>{L.recordsTitle}</SectionTitle>
        {r.heaviest ? <RecordRow label={L.recHeaviest} value={kg(r.heaviest.value)} note={line(r.heaviest.set ? `× ${r.heaviest.set.reps ?? '–'}` : '', r.heaviest, rpeOf(r.heaviest))} /> : null}
        {r.e1rm ? <RecordRow label={L.recE1rm} value={kg(r.e1rm.value)} note={line(r.e1rm.set ? setText(r.e1rm.set) : '', r.e1rm, r.e1rm.lowAccuracy ? L.lowAccuracy : null)} /> : null}
        {r.bestSet?.set ? <RecordRow label={L.recBestSet} value={setText(r.bestSet.set)} note={line(`= ${formatDecimal(r.bestSet.value)} kg`, r.bestSet, rpeOf(r.bestSet))} /> : null}
        {r.tonnage ? <RecordRow label={L.recTonnage} value={kg(r.tonnage.value)} note={r.tonnage.localDate} /> : null}
        {r.mostReps ? <RecordRow label={L.recMostReps} value={`${r.mostReps.value} pak.`} note={line('', r.mostReps, rpeOf(r.mostReps))} /> : null}
        {r.leastAssist ? <RecordRow label={L.recLeastAssist} value={kg(r.leastAssist.value)} note={r.leastAssist.localDate} /> : null}
        {r.mostAdded ? <RecordRow label={L.recMostAdded} value={lt.progress.added(formatDecimal(r.mostAdded.value))} note={r.mostAdded.localDate} /> : null}
        {r.longest ? <RecordRow label={L.recLongest} value={formatValue('duration', r.longest.value)} note={r.longest.localDate} /> : null}
        {r.tonnage ? <Muted>{L.tonnageNote}</Muted> : null}
        {stats.loadKind === 'per_hand' ? <Muted>{L.perHandNote}</Muted> : null}
        {r.hidden === 'assisted' ? <Notice tone="unclear" variant="small">{L.assistedHidden}</Notice> : null}
        {r.hidden === 'bodyweight' ? <Notice tone="unclear" variant="small">{L.bodyweightHidden}</Notice> : null}
        {machine ? <Muted>{L.machineNote}</Muted> : null}
      </Card>

      {repRows.length > 0 ? (
        <Card label={L.repTitle}>
          <SectionTitle>{L.repTitle}</SectionTitle>
          <Muted>{L.repHint}</Muted>
          {r.repTable.map((row, i) => (
            <Text key={i} testID={`rep-row-${i + 1}`}>{row ? L.repRow(row.reps, kg(row.weight), row.localDate) : `${i + 1} pak.: ${L.repNone}`}</Text>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ gap: { gap: 12 }, rec: { gap: 2 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } });
