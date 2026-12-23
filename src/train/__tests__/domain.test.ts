import { cardioMetricKind, paceSecPerKm, speedKmh } from '../domain/cardio';
import { bestE1rm, e1rm, formatLastTime, sessionLoad, weekStartOf, weeklyMuscleSets, type SetResult } from '../domain/metrics';
import { formatDecimal, normalizeSearch, parseDecimal } from '../domain/numbers';
import { DEFAULT_WEIGHT_STEP_KG, isAllowedWeightStep, shiftWeightStep, WEIGHT_STEP_OPTIONS } from '../domain/weight-step';
import { clampRest, DEFAULT_REST_S, formatClock, remainingSeconds } from '../domain/rest-timer';

describe('numbers', () => {
  it('accepts comma and dot', () => {
    expect(parseDecimal('62,5')).toBe(62.5);
    expect(parseDecimal('62.5')).toBe(62.5);
    expect(parseDecimal(' 60 ')).toBe(60);
  });
  it('treats empty and invalid text as unknown (null), never 0', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('-5')).toBeNull();
    expect(parseDecimal('1,2,3')).toBeNull();
    expect(parseDecimal('0')).toBe(0);
  });
  it('formats with a comma', () => {
    expect(formatDecimal(62.5)).toBe('62,5');
    expect(formatDecimal(60)).toBe('60');
    expect(formatDecimal(null)).toBe('');
  });
  it('searches without Lithuanian letters', () => {
    expect(normalizeSearch('Krūtinės spaudimas')).toBe('krutines spaudimas');
    expect(normalizeSearch('Ąžuolas Šiaurė')).toBe('azuolas siaure');
  });
});

describe('rest timer', () => {
  it('default rest is 1:30', () => {
    expect(DEFAULT_REST_S).toBe(90);
    expect(formatClock(DEFAULT_REST_S)).toBe('1:30');
  });
  it('counts to a fixed end time, so a locked phone does not matter', () => {
    const endsAt = 1_000_000 + 90_000;
    expect(remainingSeconds(endsAt, 1_000_000)).toBe(90);
    expect(remainingSeconds(endsAt, 1_000_000 + 60_500)).toBe(30);
    expect(remainingSeconds(endsAt, 1_000_000 + 200_000)).toBe(0);
  });
  it('limits the per-exercise rest to 15 s – 10 min', () => {
    expect(clampRest(5)).toBe(15);
    expect(clampRest(9999)).toBe(600);
    expect(clampRest(105)).toBe(105);
  });
  it('formats clock values', () => {
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});

describe('cardio', () => {
  it('computes pace and speed, null when unknown', () => {
    expect(paceSecPerKm(1800, 5000)).toBe(360);
    expect(speedKmh(3600, 25000)).toBe(25);
    expect(paceSecPerKm(null, 5000)).toBeNull();
    expect(speedKmh(1800, null)).toBeNull();
    expect(speedKmh(1800, 0)).toBeNull();
  });
  it('shows speed for cycling and pace otherwise', () => {
    expect(cardioMetricKind('cycling')).toBe('speed');
    expect(cardioMetricKind('running')).toBe('pace');
    expect(cardioMetricKind('walking')).toBe('pace');
  });
});

describe('metrics', () => {
  const set = (weight: number | null, reps: number | null, rpe: number | null = null, type: SetResult['type'] = 'normal'): SetResult => ({ type, weight, reps, rpe });

  it('e1RM uses Epley and only 1-15 reps with a weight', () => {
    expect(e1rm(60, 10)).toBe(80);
    expect(e1rm(60, 16)).toBeNull();
    expect(e1rm(null, 10)).toBeNull();
    expect(e1rm(0, 10)).toBeNull();
  });
  it('best e1RM ignores warm-up sets', () => {
    expect(bestE1rm([set(100, 10, null, 'warmup'), set(60, 10)])).toBe(80);
    expect(bestE1rm([set(100, 10, null, 'warmup')])).toBeNull();
  });
  it('week starts on Monday', () => {
    expect(weekStartOf('2026-12-16')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21');
  });
  it('weekly sets: primary 1, secondary 0.5, warm-ups excluded, other weeks excluded', () => {
    const workouts = [
      { date: '2026-12-14', exercises: [{ exerciseId: 'a', sets: [set(50, 10, null, 'warmup'), set(60, 10), set(60, 10)] }] },
      { date: '2026-12-07', exercises: [{ exerciseId: 'a', sets: [set(60, 10)] }] },
    ];
    const out = weeklyMuscleSets(workouts, '2026-12-14', () => ({ primary: 'chest', secondary: ['triceps'] }));
    expect(out).toEqual({ chest: 2, triceps: 1 });
  });
  it('load is RPE × minutes and unknown (null) without RPE', () => {
    expect(sessionLoad(8, 50)).toBe(400);
    expect(sessionLoad(null, 50)).toBeNull();
    expect(sessionLoad(8, 0)).toBeNull();
  });
  it('formats the last time like the SPEC example', () => {
    const sets = [set(60, 12, 8), set(60, 12, 8), set(60, 12, 8.5)];
    expect(formatLastTime(sets, formatDecimal)).toBe('60 × 12, 12, 12 · RPE 8,5');
    expect(formatLastTime([set(60, 12), set(62.5, 10)], formatDecimal)).toBe('60 × 12 · 62,5 × 10 · RPE –');
    expect(formatLastTime([set(30, 10, 7, 'warmup')], formatDecimal)).toBe('');
  });
});

describe('weight button step', () => {
  it('defaults to 1.25 kg and offers 0.5, 1, 1.25, 2, 2.5, 5, 10', () => {
    expect(DEFAULT_WEIGHT_STEP_KG).toBe(1.25);
    expect([...WEIGHT_STEP_OPTIONS]).toEqual([0.5, 1, 1.25, 2, 2.5, 5, 10]);
  });
  it('moves through the options and stops at the ends', () => {
    expect(shiftWeightStep(1.25, 1)).toBe(2);
    expect(shiftWeightStep(1.25, -1)).toBe(1);
    expect(shiftWeightStep(0.5, -1)).toBe(0.5);
    expect(shiftWeightStep(10, 1)).toBe(10);
    expect(shiftWeightStep(3, 1)).toBe(2); // unknown value snaps to the default first
  });
  it('accepts only the listed steps', () => {
    expect(isAllowedWeightStep(2.5)).toBe(true);
    expect(isAllowedWeightStep(3)).toBe(false);
  });
});
