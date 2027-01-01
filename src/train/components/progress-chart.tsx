import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { useTokens } from '@/theme/theme-override';

import type { Metric, SessionPoint } from '../domain/progress';
import { layoutChart } from '../domain/progress-view';
import { trainLt as lt } from '../i18n/lt';
import { Muted } from './ui';
import { Text } from '@/components/text';

const HEIGHT = 190;
const PAD = { l: 44, r: 12, t: 14, b: 26 };

/**
 * The line of the best number of every workout. A record is a big filled dot and a less exact estimate is an empty dot, so
 * neither depends on colour; every number is also in the table under the chart (this picture is not the only source).
 */
export function ProgressChart({ points, metric, title, strengthHints = true }: { points: SessionPoint[]; metric: Metric; title: string; /** The sentences about counted sets and less exact numbers belong to weights; cardio leaves them out. */ strengthHints?: boolean }) {
  const tok = useTokens();
  const [width, setWidth] = useState(320);
  const chart = layoutChart(points, metric, width, HEIGHT, PAD);
  const hasLow = points.some((p) => p.lowAccuracy);
  const hasRecord = points.some((p) => p.isRecord);
  const label = lt.progress.chartA11y(title, points.length, points[0]?.localDate ?? '', points[points.length - 1]?.localDate ?? '');
  return (
    <View style={styles.gap}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <View onLayout={(e) => setWidth(Math.max(240, Math.round(e.nativeEvent.layout.width)))} testID="progress-chart">
        <Svg width={width} height={HEIGHT} accessibilityLabel={label} accessible role="img">
          {chart.yTicks.map((t) => (
            <Line key={`g${t.y}`} x1={PAD.l} x2={width - PAD.r} y1={t.y} y2={t.y} stroke={tok.color.lineStrong} strokeWidth={1} />
          ))}
          {chart.yTicks.map((t) => (
            <SvgText key={`t${t.y}`} x={PAD.l - 6} y={t.y + 4} fontSize={11} fill={tok.color.textMuted} textAnchor="end">{t.label}</SvgText>
          ))}
          {chart.dots.length > 1 ? <Path d={chart.line} stroke={tok.color.primary} strokeWidth={2} fill="none" /> : null}
          {chart.dots.map((d) =>
            d.point.lowAccuracy ? (
              <Circle key={d.point.workoutId} cx={d.x} cy={d.y} r={d.point.isRecord ? 8 : 6} stroke={tok.color.primary} strokeWidth={2} fill={tok.color.surface} />
            ) : (
              <Circle key={d.point.workoutId} cx={d.x} cy={d.y} r={d.point.isRecord ? 7 : 4} fill={tok.color.primary} stroke={d.point.isRecord ? tok.color.text : tok.color.primary} strokeWidth={d.point.isRecord ? 2 : 1} />
            ),
          )}
          {chart.xLabels.map((x) => (
            <SvgText key={x.label} x={x.x} y={HEIGHT - 6} fontSize={11} fill={tok.color.textMuted} textAnchor={x.anchor}>{x.label}</SvgText>
          ))}
        </Svg>
      </View>
      {points.length === 1 ? <Muted>{lt.progress.chartOnlyOne}</Muted> : null}
      {strengthHints ? <Muted>{lt.progress.chartHint}</Muted> : null}
      {hasRecord ? <Muted>{lt.progress.legendRecord}</Muted> : null}
      {hasLow ? <Muted>{lt.progress.legendLow}</Muted> : null}
    </View>
  );
}

const styles = StyleSheet.create({ gap: { gap: 6 }, title: { fontSize: 15, fontWeight: '700' } });
