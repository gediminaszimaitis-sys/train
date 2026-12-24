import type { ExerciseProgress, SessionPoint } from '../domain/progress';
import { formatValue, heaviestOf, inRange, layoutChart, niceStep, setText, unitOf } from '../domain/progress-view';

const pt = (localDate: string, value: number, extra: Partial<SessionPoint> = {}): SessionPoint => ({
  workoutId: localDate, localDate, startedAt: `${localDate}T08:00:00Z`, value, best: { weight: value, reps: 1, rpe: null }, lowAccuracy: false, heaviest: null, isRecord: false, ...extra,
});

describe('ranges', () => {
  const points = [pt('2026-06-01', 70), pt('2026-09-20', 75), pt('2026-10-01', 76), pt('2026-12-20', 80)];
  it('3 months and 6 months count back from today; "all" is everything', () => {
    expect(inRange(points, 'all', '2026-12-24')).toHaveLength(4);
    expect(inRange(points, '3m', '2026-12-24').map((p) => p.localDate)).toEqual(['2026-10-01', '2026-12-20']);
    expect(inRange(points, '6m', '2026-12-24').map((p) => p.localDate)).toEqual(['2026-09-20', '2026-10-01', '2026-12-20']);
  });
  it('a range without workouts is empty', () => {
    expect(inRange([pt('2026-01-01', 70)], '3m', '2026-12-24')).toEqual([]);
  });
});

describe('numbers as shown', () => {
  it('uses a comma, and m:ss for times', () => {
    expect(formatValue('e1rm', 81.7)).toBe('81,7');
    expect(formatValue('e1rm', 78)).toBe('78');
    expect(formatValue('duration', 90)).toBe('1:30');
    expect(formatValue('duration', 65)).toBe('1:05');
    expect(formatValue('reps', 18)).toBe('18');
  });
  it('writes the unit; dumbbells say one hand', () => {
    expect(unitOf('e1rm', 'per_hand')).toBe('kg, viena ranka');
    expect(unitOf('e1rm', 'external')).toBe('kg');
    expect(unitOf('assist', 'assisted')).toBe('kg');
    expect(unitOf('reps', 'bodyweight')).toBe('pak.');
  });
  it('shows an unknown as a dash, never 0', () => {
    expect(setText({ weight: 65, reps: 6, rpe: null })).toBe('65 kg × 6');
    expect(setText({ weight: null, reps: 6, rpe: null })).toBe('– × 6');
    expect(setText({ weight: 22.5, reps: null, rpe: 8 })).toBe('22,5 kg × –');
  });
});

describe('the heaviest set', () => {
  const p = {
    points: [pt('2026-11-02', 78, { heaviest: { weight: 65, reps: 6, rpe: null } }), pt('2026-11-09', 81.7, { heaviest: { weight: 70, reps: 5, rpe: 9 } }), pt('2026-11-16', 70, { heaviest: { weight: 55, reps: 12, rpe: null } })],
  } as ExerciseProgress;
  it('is the set with the most weight of all, with its workout', () => {
    const h = heaviestOf(p)!;
    expect(h.ref.weight).toBe(70);
    expect(h.point.localDate).toBe('2026-11-09');
  });
  it('is nothing when no workout has one', () => {
    expect(heaviestOf({ points: [pt('2026-11-02', 40)] } as ExerciseProgress)).toBeNull();
  });
});

describe('axis steps', () => {
  it('are 1, 2 or 5 times a power of ten, and round times for durations', () => {
    expect(niceStep('e1rm', 6.67)).toBe(10);
    expect(niceStep('e1rm', 3.2)).toBe(5);
    expect(niceStep('e1rm', 1.4)).toBe(2);
    expect(niceStep('reps', 0.4)).toBe(0.5);
    expect(niceStep('duration', 12)).toBe(15);
    expect(niceStep('duration', 70)).toBe(120);
  });
  it('the axis ends are round and the dots stay inside the box', () => {
    const c = layoutChart([pt('2026-11-01', 58.7), pt('2026-11-08', 106.7)], 'e1rm', 300, 150, { l: 40, r: 10, t: 10, b: 20 });
    expect(c.yTicks.map((t) => t.label)).toEqual(['40', '60', '80', '100', '120']);
    expect(c.dots.every((d) => d.y >= 10 && d.y <= 130)).toBe(true);
  });
});

describe('chart layout', () => {
  const pad = { l: 40, r: 10, t: 10, b: 20 };
  it('puts time left to right by day and higher values higher up', () => {
    const c = layoutChart([pt('2026-11-01', 70), pt('2026-11-11', 80), pt('2026-11-21', 90)], 'e1rm', 300, 150, pad);
    expect(c.dots.map((d) => Math.round(d.x))).toEqual([40, 165, 290]);
    expect(c.dots[2].y).toBeLessThan(c.dots[0].y);
    expect(c.dots.every((d) => d.y >= pad.t && d.y <= 150 - pad.b)).toBe(true);
    expect(c.line.startsWith('M40.0')).toBe(true);
    expect(c.xLabels.map((x) => x.label)).toEqual(['2026-11-01', '2026-11-21']);
    expect(c.yTicks.map((t) => t.label)).toEqual(['70', '80', '90']);
    expect(c.yTicks.every((t) => Number(t.label.replace(',', '.')) % 5 === 0)).toBe(true); // round numbers
    expect(c.yTicks.length).toBeGreaterThanOrEqual(2);
  });
  it('a long break is a long gap', () => {
    const c = layoutChart([pt('2026-01-01', 70), pt('2026-01-02', 71), pt('2026-03-01', 72)], 'e1rm', 300, 150, pad);
    expect(c.dots[1].x - c.dots[0].x).toBeLessThan(10);
    expect(c.dots[2].x - c.dots[1].x).toBeGreaterThan(200);
  });
  it('one point sits in the middle, equal values do not divide by zero', () => {
    const c = layoutChart([pt('2026-11-01', 70)], 'e1rm', 300, 150, pad);
    expect(c.dots[0].x).toBe(165);
    expect(Number.isFinite(c.dots[0].y)).toBe(true);
    expect(c.xLabels).toHaveLength(1);
    const flat = layoutChart([pt('2026-11-01', 70), pt('2026-11-08', 70)], 'e1rm', 300, 150, pad);
    expect(flat.dots.every((d) => Number.isFinite(d.y))).toBe(true);
  });
  it('no points, no chart', () => {
    expect(layoutChart([], 'e1rm', 300, 150, pad)).toEqual({ dots: [], line: '', yTicks: [], xLabels: [] });
  });
});
