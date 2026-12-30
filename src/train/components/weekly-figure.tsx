import { Notice } from '@/components/notice';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTokens } from '@/theme/theme-override';
import { weekFigureFor, weekLevel, type WeekLevel } from '../domain/muscle-figure';
import type { MuscleRow } from '../domain/progress';
import { trainLt as lt } from '../i18n/lt';
import { RegionFigure, type RegionStyle } from './muscle-figure';
import { Chip, Muted } from './ui';
import { figureColors, weekColors } from '@/train/theme/figure-colors';
import { Text } from '@/components/text';

const muscleName = (code: string): string => (lt.muscles as Record<string, string>)[code] ?? code;
const LEVELS: WeekLevel[] = ['none', 'low', 'mid', 'high'];
const levelName: Record<WeekLevel, string> = { none: lt.progress.levelNone, low: lt.progress.levelLow, mid: lt.progress.levelMid, high: lt.progress.levelHigh };
const levelRange: Record<WeekLevel, string> = { none: lt.progress.rangeNone, low: lt.progress.rangeLow, mid: lt.progress.rangeMid, high: lt.progress.rangeHigh };

function Swatch({ fill, width, dashed, color }: { fill: string; width: number; dashed?: boolean; color: string }) {
  return <View aria-hidden style={[styles.swatch, { backgroundColor: fill, borderColor: color, borderWidth: dashed ? 2 : width, borderStyle: dashed ? 'dashed' : 'solid' }]} />;
}

/**
 * The week's sets as a picture: the body from the front and from the back, each region in one of four levels (none, little, medium,
 * a lot; the bands are named in words), and a dashed outline where a muscle is "lagging". Every fact on the picture is also in words:
 * the legend names the bands, a line names the lagging muscles, a line names the muscles that have no region on the drawing.
 */
export function WeeklyFigure({ rows }: { rows: MuscleRow[] }) {
  const tok = useTokens();
  const [pick, setPick] = useState<'last' | 'now'>('last');
  const w = weekColors(tok);
  const f = figureColors(tok);
  const lastFull = (rows[0]?.weeks.length ?? 2) - 2;
  const idx = pick === 'last' ? lastFull : lastFull + 1;

  const fig = useMemo(
    () => weekFigureFor(rows.map((r) => ({ muscle: r.muscle, sets: r.weeks[idx] ?? 0, lagging: pick === 'last' && r.status === 'lagging' }))),
    [rows, idx, pick],
  );
  const lagging = useMemo(() => rows.filter((r) => pick === 'last' && r.status === 'lagging').map((r) => muscleName(r.muscle)), [rows, pick]);
  const colorOf = (l: WeekLevel) => (l === 'low' ? w.low : l === 'mid' ? w.mid : l === 'high' ? w.high : f.empty);
  const widthOf = (l: WeekLevel) => (l === 'low' ? w.lowWidth : l === 'mid' ? w.midWidth : l === 'high' ? w.highWidth : 0);
  const style = (side: 'front' | 'back'): RegionStyle[] => fig[side].filter((p) => p.level !== 'none' || p.lagging).map((p) => ({
    slug: p.slug,
    fill: colorOf(p.level),
    ...(p.level !== 'none' ? { stroke: colorOf(p.level), strokeWidth: widthOf(p.level) } : {}),
    ...(p.lagging ? { dashed: w.lagging } : {}),
  }));
  const anySets = rows.some((r) => (r.weeks[idx] ?? 0) > 0);
  const laggingLine = lagging.length > 0 ? lt.progress.figLagging(lagging.join(', ')) : lt.progress.figLaggingNone;

  const parts = (['high', 'mid', 'low'] as WeekLevel[])
    .map((l) => ({ l, names: rows.filter((r) => weekLevel(r.weeks[idx] ?? 0) === l).map((r) => muscleName(r.muscle)) }))
    .filter((x) => x.names.length > 0)
    .map((x) => `${levelName[x.l]}: ${x.names.join(', ')}.`);
  if (pick === 'last') parts.push(laggingLine);
  const label = lt.progress.figLabel((pick === 'last' ? lt.progress.figPickLast : lt.progress.figPickNow).toLowerCase(), parts.join(' '));
  const text = { color: tok.color.text };

  return (
    <View style={styles.gap} testID="weekly-figure">
      <View style={styles.chips} accessibilityRole="tablist" accessibilityLabel={lt.progress.figTitle}>
        <Chip label={lt.progress.figPickLast} selected={pick === 'last'} onPress={() => setPick('last')} minWidth={140} />
        <Chip label={lt.progress.figPickNow} selected={pick === 'now'} onPress={() => setPick('now')} minWidth={140} />
      </View>
      <RegionFigure front={style('front')} back={style('back')} label={label} empty={f.empty} outline={f.outline} />
      {!anySets ? <Text style={text}>{lt.progress.figEmptyWeek}</Text> : null}
      <View style={styles.gap}>
        {LEVELS.map((l) => (
          <View key={l} style={styles.legendRow}>
            <Swatch fill={colorOf(l)} width={l === 'none' ? 1 : widthOf(l)} color={l === 'none' ? f.outline : colorOf(l)} />
            <Text variant="small" style={[styles.legendText, text]}>{lt.progress.legendLine(levelName[l], levelRange[l])}</Text>
          </View>
        ))}
        <View style={styles.legendRow}>
          <Swatch fill="transparent" width={2} dashed color={w.lagging} />
          <Text variant="small" style={[styles.legendText, text]}>{lt.progress.figLaggingLegend}</Text>
        </View>
      </View>
      {pick === 'last' ? (lagging.length > 0 ? <Notice tone="error">{laggingLine}</Notice> : <Text style={text}>{laggingLine}</Text>) : <Muted>{lt.progress.figNowNotJudged}</Muted>}
      {fig.noRegion.length > 0 ? <Text style={text}>{lt.progress.figNoRegion(fig.noRegion.map((n) => lt.progress.figNoRegionItem(muscleName(n.muscle), levelName[n.level])).join(', '))}</Text> : null}
      {fig.hasDeltoid ? <Muted>{lt.progress.figDeltoid}</Muted> : null}
      <Muted>{lt.progress.figFraction}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  legendText: { flex: 1 },
  swatch: { width: 24, height: 24, borderRadius: 5 },
});
