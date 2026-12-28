import type { ProgressWorkout } from '../domain/progress';
import { stallKey, stallsOf, STALL_RULES, windowHasBreak } from '../domain/stall';

// One rep per set, so the e1RM of a workout is simply its weight (Epley gives the weight itself for one rep).
const BENCH = 'bench';
let n = 0;
const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const w = (dayNo: number, weight: number | null, over: { pain?: boolean; exerciseId?: string; loadKind?: string } = {}): ProgressWorkout => ({
  id: `w${++n}`, localDate: day(dayNo), startedAt: `${day(dayNo)}T08:00:00Z`,
  exercises: weight === null ? [] : [{ exerciseId: over.exerciseId ?? BENCH, kind: 'strength', loadKind: over.loadKind ?? 'external', ...(over.pain ? { pain: true } : {}), sets: [{ type: 'normal', weight, reps: 1, durationS: null, rpe: null }] }],
});
const weekly = (values: number[], start = 0) => values.map((v, i) => w(start + i * 7, v));
const TODAY = day(60);

describe('stall warning (st-1)', () => {
  beforeEach(() => { n = 0; });

  it('hand case: 126 → 129 → 135 → 143 is progress, no warning (the older, higher record does not matter)', () => {
    const old = w(-400, 160); // a record from long ago must not count
    expect(stallsOf([old, ...weekly([126, 129, 135, 143], 20)], [], TODAY).size).toBe(0);
  });

  it('hand case: 80 → 78 → 79.5 → 80: the last three never beat the 80 before them; equal is not progress', () => {
    const s = stallsOf(weekly([80, 78, 79.5, 80]), [], TODAY).get(BENCH)!;
    expect(s).toMatchObject({ ruleVersion: 'st-1', before: { value: 80, localDate: day(0) }, lastDate: day(21), bestRecent: 80 });
    expect(stallKey(s)).toBe(`${BENCH}|${s.lastWorkoutId}|st-1`);
  });

  it('one workout that beats the one before it, even the first of the three, is progress', () => {
    expect(stallsOf(weekly([80, 80.5, 78, 78]), [], TODAY).size).toBe(0);
    expect(stallsOf(weekly([80, 78, 79, 81]), [], TODAY).size).toBe(0);
  });

  it('three workouts are not enough: it needs the three and the one before them', () => {
    expect(stallsOf(weekly([80, 78, 79]), [], TODAY).size).toBe(0);
    expect(STALL_RULES.window).toBe(4);
  });

  it('only the last four count: an older rise does not hide a stall, and an older stall does not show after progress', () => {
    expect(stallsOf(weekly([60, 70, 80, 78, 79, 80]), [], TODAY).has(BENCH)).toBe(true);
    expect(stallsOf(weekly([80, 78, 79, 80, 82]), [], TODAY).size).toBe(0);
  });

  it('a break inside the window: the exercise not done for more than 28 days', () => {
    expect(stallsOf([w(0, 80), w(7, 78), w(14, 79.5), w(49, 80)], [], TODAY).size).toBe(0); // 35 days between the last two
    expect(stallsOf([w(0, 80), w(7, 78), w(14, 79.5), w(42, 80)], [day(28)], TODAY).has(BENCH)).toBe(true); // 28 days is not more than 28 (a cardio day in the middle: no 14-day empty stretch)
    expect(stallsOf([w(0, 80), w(7, 78), w(14, 79.5), w(43, 80)], [day(28)], TODAY).size).toBe(0); // 29 days
  });

  it('a break inside the window: no workout of any kind for more than 14 days, and cardio or other lifts fill a gap', () => {
    // the bench was done on days 0, 7, 14 and 31; nothing else at all between 14 and 31 (17 days)
    const base = [w(0, 80), w(7, 78), w(14, 79.5), w(31, 80)];
    expect(stallsOf(base, [], TODAY).size).toBe(0);
    expect(stallsOf(base, [day(22)], TODAY).has(BENCH)).toBe(true); // a cardio day in the middle: no break
    expect(stallsOf([...base, w(22, 50, { exerciseId: 'squat' })], [], TODAY).has(BENCH)).toBe(true); // another exercise too
    // 14 days exactly is not more than 14
    expect(stallsOf([w(0, 80), w(7, 78), w(14, 79.5), w(28, 80)], [], TODAY).has(BENCH)).toBe(true);
  });

  it('a break BEFORE the window does not matter (it is the progress after the break that is compared)', () => {
    expect(stallsOf([w(0, 100), w(60, 80), w(67, 78), w(74, 79.5), w(81, 80)], [], day(90)).has(BENCH)).toBe(true);
  });

  it('pain marked in any of the four workouts: no warning', () => {
    const ws = weekly([80, 78, 79.5, 80]);
    ws[1].exercises[0].pain = true;
    expect(stallsOf(ws, [], TODAY).size).toBe(0);
    ws[1].exercises[0].pain = false;
    expect(stallsOf(ws, [], TODAY).size).toBe(1);
  });

  it('only exercises measured by e1RM: body weight, assisted and time exercises have none', () => {
    expect(stallsOf(weekly([80, 78, 79.5, 80]).map((x) => ({ ...x, exercises: x.exercises.map((e) => ({ ...e, loadKind: 'bodyweight' })) })), [], TODAY).size).toBe(0);
    expect(stallsOf(weekly([80, 78, 79.5, 80]).map((x) => ({ ...x, exercises: x.exercises.map((e) => ({ ...e, loadKind: 'assisted' })) })), [], TODAY).size).toBe(0);
  });

  it('exercises are told apart', () => {
    const a = weekly([80, 78, 79.5, 80]);
    const b = weekly([50, 52, 54, 56]).map((x) => ({ ...x, id: x.id + 'b', exercises: x.exercises.map((e) => ({ ...e, exerciseId: 'row' })) }));
    expect([...stallsOf([...a, ...b], [], TODAY).keys()]).toEqual([BENCH]);
  });

  it('the Progress screen marks only an exercise done within the last 8 weeks', () => {
    const ws = weekly([80, 78, 79.5, 80]); // the last one on day 21
    expect(stallsOf(ws, [], day(21 + 56), { recentOnly: true }).size).toBe(1); // 56 days: still within 8 weeks
    expect(stallsOf(ws, [], day(21 + 57), { recentOnly: true }).size).toBe(0);
    expect(stallsOf(ws, [], day(21 + 200)).size).toBe(1); // the workout screen has no such limit
  });

  it('a newer workout of the exercise gives a different key, so a dismissed warning can come back', () => {
    const first = stallsOf(weekly([80, 80, 78, 79]), [], TODAY).get(BENCH)!;
    const second = stallsOf(weekly([80, 80, 78, 79, 79.5]), [], TODAY).get(BENCH)!;
    expect(stallKey(first)).not.toBe(stallKey(second));
  });

  it('windowHasBreak: two points a day apart have none', () => {
    expect(windowHasBreak([], [])).toBe(false);
  });
});
