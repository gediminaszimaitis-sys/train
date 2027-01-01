/** What the progress screen shows and where the chart's dots go. Pure: no React, no clock (the day is passed in). */
import { formatDecimal } from './numbers';
import type { ExerciseProgress, Metric, SessionPoint, SetRef } from './progress';

export type Range = '3m' | '6m' | 'all';
export const RANGES: Range[] = ['3m', '6m', 'all'];
const RANGE_DAYS: Record<Exclude<Range, 'all'>, number> = { '3m': 92, '6m': 183 };

export const dayNumber = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
};

/** The points from the last 3 or 6 months (counted back from `today`, a Vilnius day), or all of them. */
export function inRange(points: SessionPoint[], range: Range, today: string): SessionPoint[] {
  if (range === 'all') return points;
  const from = dayNumber(today) - RANGE_DAYS[range];
  return points.filter((p) => dayNumber(p.localDate) >= from);
}

/** The heaviest counted set of the whole history, and the workout it was in. `null` when the exercise has no such number (time, assisted). */
export function heaviestOf(p: ExerciseProgress): { ref: SetRef; point: SessionPoint } | null {
  let top: { ref: SetRef; point: SessionPoint } | null = null;
  for (const point of p.points) {
    const h = point.heaviest;
    if (h && h.weight !== null && (!top || h.weight > (top.ref.weight ?? 0))) top = { ref: h, point };
  }
  return top;
}

export const unitOf = (metric: Metric, loadKind: string): string =>
  metric === 'reps' ? 'pak.' : metric === 'duration' ? '' : loadKind === 'per_hand' ? 'kg, viena ranka' : 'kg';

/** 78 → "78", 81.7 → "81,7"; a time in seconds → "1:30". */
export function formatValue(metric: Metric, v: number): string {
  if (metric === 'duration') {
    const m = Math.floor(v / 60);
    const s = Math.round(v % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  return formatDecimal(v);
}

/** "65 kg × 6" (weight unknown: "– × 6"), for the exercises that have a weight. */
export const setText = (s: SetRef): string => `${s.weight === null ? '–' : formatDecimal(s.weight) + ' kg'} × ${s.reps === null ? '–' : s.reps}`;

export type ChartDot = { x: number; y: number; point: SessionPoint };
export type Chart = {
  dots: ChartDot[];
  /** The line is drawn through these points, in this order. */
  line: string;
  yTicks: { y: number; label: string }[];
  xLabels: { x: number; label: string; anchor: 'start' | 'end' | 'middle' }[];
};

const NICE_TIME = [10, 15, 30, 60, 120, 300, 600, 1200, 3600];
/** The smallest round step that is at least `rough`. */
export function niceStep(metric: Metric, rough: number): number {
  if (metric === 'duration') return NICE_TIME.find((t) => t >= rough) ?? 3600;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const f = rough / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}

/** Dots in a `width` × `height` box with `pad` space around; time runs left to right by day, so a long break is a long gap. */
export function layoutChart(points: SessionPoint[], metric: Metric, width: number, height: number, pad: { l: number; r: number; t: number; b: number }): Chart {
  if (points.length === 0) return { dots: [], line: '', yTicks: [], xLabels: [] };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const days = points.map((p) => dayNumber(p.localDate));
  const d0 = Math.min(...days);
  const d1 = Math.max(...days);
  const values = points.map((p) => p.value);
  // the axis runs between round numbers (a step of 1, 2 or 5 times a power of ten; for times 10, 15, 30 s and whole minutes)
  const vmin = Math.min(...values);
  const vmax = Math.max(...values);
  const step = niceStep(metric, Math.max(vmax - vmin, 1e-9) / 3);
  const lo = Math.floor(vmin / step) * step;
  let hi = Math.ceil(vmax / step) * step;
  if (hi - lo < step * 2) hi = lo + step * 2; // equal values still get a little room
  const xOf = (day: number): number => (d1 === d0 ? pad.l + innerW / 2 : pad.l + ((day - d0) / (d1 - d0)) * innerW);
  const yOf = (v: number): number => pad.t + (1 - (v - lo) / (hi - lo)) * innerH;
  const dots = points.map((point, i) => ({ x: xOf(days[i]), y: yOf(point.value), point }));
  const line = dots.map((d, i) => `${i === 0 ? 'M' : 'L'}${d.x.toFixed(1)} ${d.y.toFixed(1)}`).join(' ');
  const yTicks: Chart['yTicks'] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) yTicks.push({ y: yOf(v), label: formatValue(metric, Math.round(v * 100) / 100) });
  const first = points[0].localDate;
  const last = points[points.length - 1].localDate;
  const xLabels: Chart['xLabels'] = first === last ? [{ x: xOf(d0), label: first, anchor: 'middle' }] : [{ x: pad.l, label: first, anchor: 'start' }, { x: width - pad.r, label: last, anchor: 'end' }];
  return { dots, line, yTicks, xLabels };
}
