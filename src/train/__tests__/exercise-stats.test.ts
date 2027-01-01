import { chartKindsOf, exerciseStats, inCardRange, setLineOf, tonnageOf } from '../domain/exercise-stats';
import type { ProgressSet, ProgressWorkout } from '../domain/progress';
import { exerciseProgress } from '../domain/progress';
import type { SetType } from '../domain/metrics';

const s = (type: SetType, weight: number | null, reps: number | null, rpe: number | null = null): ProgressSet => ({ type, weight, reps, durationS: null, rpe });
let n = 0;
const w = (date: string, sets: ProgressSet[], loadKind = 'external', kind: 'strength' | 'time' = 'strength', exerciseId = 'x', name: string | null = 'Diena'): ProgressWorkout => ({
  id: `w${++n}`, localDate: date, startedAt: `${date}T10:00:00Z`, name, exercises: [{ exerciseId, kind, loadKind, sets }],
});

describe('records of a weights exercise (external / per hand)', () => {
  const ws = [
    w('2026-10-01', [s('warmup', 40, 10), s('normal', 80, 8), s('normal', 80, 6), s('drop', 100, 12)]),
    w('2026-11-01', [s('normal', 90, 5), s('failure', 85, 8), s('normal', 100, null), s('normal', null, 10)]),
    w('2026-12-01', [s('normal', 70, 12), s('drop', 50, 20)]),
  ];
  const st = exerciseStats(ws, 'x')!;
  it('the heaviest weight is from normal / to-failure sets with known weight and reps: not warm-ups, not drops, not an unknown number of reps', () => {
    expect(st.records.heaviest).toMatchObject({ value: 90, localDate: '2026-11-01' }); // 100 kg drop and the 100 kg set with unknown reps do not count
  });
  it('the best 1RM is the one progress.ts already finds (one calculation), drop sets are not in it', () => {
    const p = exerciseProgress(ws).get('x')!;
    expect(st.records.e1rm).toMatchObject({ value: p.best.value, localDate: p.best.localDate });
    expect(st.records.e1rm!.value).toBe(Math.round(85 * (1 + 8 / 30) * 10) / 10); // 107.7: the 85 x 8 set, not the 100 kg x 12 drop
  });
  it('the best set is the biggest weight x reps of a normal or to-failure set', () => {
    expect(st.records.bestSet).toMatchObject({ value: 840, set: { weight: 70, reps: 12 }, localDate: '2026-12-01' }); // 70 x 12 = 840 > 85 x 8 = 680 > 80 x 8 = 640 > 90 x 5 = 450; the 100 x 12 drop (1200) is not a record
  });
  it('the workout tonnage counts working sets including drops, not warm-ups, and not sets with an unknown number', () => {
    // 2026-10-01: 80x8 + 80x6 + 100x12 = 640 + 480 + 1200
    expect(tonnageOf(ws[0].exercises[0].sets)).toBe(2320);
    expect(st.records.tonnage).toMatchObject({ value: 2320, localDate: '2026-10-01', set: null });
  });
  it('"reps → best weight": exactly that many reps, normal and to-failure sets only, nothing known is "no row"', () => {
    expect(st.records.repTable).toHaveLength(15);
    expect(st.records.repTable[7]).toMatchObject({ reps: 8, weight: 85 });
    expect(st.records.repTable[11]).toMatchObject({ reps: 12, weight: 70 }); // the 100 x 12 drop is not a 12-rep best
    expect(st.records.repTable[4]).toMatchObject({ reps: 5, weight: 90 });
    expect(st.records.repTable[0]).toBeNull();
    expect(st.records.repTable[14]).toBeNull();
  });
  it('sessions are newest first with the sets as they were done and the workout name', () => {
    expect(st.sessions.map((x) => x.localDate)).toEqual(['2026-12-01', '2026-11-01', '2026-10-01']);
    expect(st.sessions[2].sets).toHaveLength(4);
    expect(st.sessions[2].name).toBe('Diena');
    expect(st.sessions[1].isRecord).toBe(true);
    expect(st.sessions[0].isRecord).toBe(false);
  });
  it('the chart can follow the heaviest weight, the 1RM or the best set, one point per workout, oldest first', () => {
    expect(chartKindsOf(st)).toEqual(['heaviest', 'e1rm', 'bestSet']);
    expect(st.series.heaviest!.map((p) => p.value)).toEqual([80, 90, 70]);
    expect(st.series.bestSet!.map((p) => p.value)).toEqual([640, 680, 840]);
    expect(st.series.e1rm).toEqual(exerciseProgress(ws).get('x')!.points); // the same points progress.ts makes, not a second calculation
  });
});

describe('other kinds', () => {
  it('dumbbells keep one hand\'s weight as is (the screen says so); the numbers are the same kind', () => {
    const st = exerciseStats([w('2026-12-01', [s('normal', 20, 10)], 'per_hand')], 'x')!;
    expect(st.loadKind).toBe('per_hand');
    expect(st.records.heaviest).toMatchObject({ value: 20 });
    expect(st.records.hidden).toBeNull();
  });
  it('assisted: the least help and the most reps; no 1RM, tonnage, heaviest weight or table, and it says why', () => {
    const st = exerciseStats([w('2026-11-01', [s('normal', 30, 6)], 'assisted'), w('2026-12-01', [s('normal', 20, 4), s('normal', 25, 9), s('normal', null, 12)], 'assisted')], 'x')!;
    expect(st.records.hidden).toBe('assisted');
    expect(st.records.leastAssist).toMatchObject({ value: 20, localDate: '2026-12-01' });
    expect(st.records.mostReps).toMatchObject({ value: 12, localDate: '2026-12-01' });
    expect(st.records).toMatchObject({ heaviest: null, e1rm: null, bestSet: null, tonnage: null });
    expect(st.records.repTable.every((r) => r === null)).toBe(true);
    expect(chartKindsOf(st)).toEqual(['native']);
    // the history must agree with the records: no "tonnage" of help (20x4 + 25x9 would be 305)
    expect(st.sessions.map((x) => x.tonnage)).toEqual([null, null]);
  });
  it('body weight: the most reps and the most added weight; no 1RM or tonnage', () => {
    const st = exerciseStats([w('2026-11-01', [s('normal', null, 12)], 'bodyweight'), w('2026-12-01', [s('normal', 10, 6), s('normal', 5, 8)], 'bodyweight')], 'x')!;
    expect(st.records.hidden).toBe('bodyweight');
    expect(st.records.mostReps).toMatchObject({ value: 12, localDate: '2026-11-01' });
    expect(st.records.mostAdded).toMatchObject({ value: 10, localDate: '2026-12-01' });
    expect(st.records.e1rm).toBeNull();
    expect(st.records.tonnage).toBeNull();
    expect(st.sessions.map((x) => x.tonnage)).toEqual([null, null]); // the added weight is not the whole load
  });
  it('time exercises: the longest time', () => {
    const t = (date: string, secs: number): ProgressWorkout => ({ id: `t${++n}`, localDate: date, startedAt: `${date}T10:00:00Z`, exercises: [{ exerciseId: 'p', kind: 'time', loadKind: 'none', sets: [{ type: 'normal', weight: null, reps: null, durationS: secs, rpe: null }] }] });
    const st = exerciseStats([t('2026-11-01', 60), t('2026-12-01', 90)], 'p')!;
    expect(st.records.longest).toMatchObject({ value: 90, localDate: '2026-12-01' });
    expect(st.records.heaviest).toBeNull();
  });
  it('an exercise that was never done has no stats (the card still opens: "not done yet")', () => {
    expect(exerciseStats([w('2026-12-01', [s('normal', 50, 5)])], 'other')).toBeNull();
    expect(exerciseStats([], 'x')).toBeNull();
  });
  it('sets with unknown numbers are history but count for nothing: no 0 is made up', () => {
    const st = exerciseStats([w('2026-12-01', [s('normal', 50, null), s('normal', null, 8)])], 'x');
    expect(st).not.toBeNull();
    expect(st!.sessions[0].sets).toHaveLength(2);
    expect(st!.progress).toBeNull(); // nothing counted
    expect(st!.records.heaviest).toBeNull();
    expect(st!.sessions[0].tonnage).toBeNull();
  });
  it('another exercise in the same workout does not leak in', () => {
    const mixed: ProgressWorkout = { id: 'm', localDate: '2026-12-01', startedAt: '2026-12-01T10:00:00Z', exercises: [
      { exerciseId: 'x', kind: 'strength', loadKind: 'external', sets: [s('normal', 60, 5)] },
      { exerciseId: 'y', kind: 'strength', loadKind: 'external', sets: [s('normal', 200, 5)] },
    ] };
    expect(exerciseStats([mixed], 'x')!.records.heaviest!.value).toBe(60);
  });
});

describe('range', () => {
  it('3 months / year / all, counted back from the given day', () => {
    const pts = ['2025-11-01', '2026-02-01', '2026-10-15', '2026-12-20'].map((d, i) => ({ workoutId: `${i}`, localDate: d, startedAt: d, value: 1, best: null, lowAccuracy: false, heaviest: null, isRecord: false }));
    expect(inCardRange(pts, '3m', '2026-12-30').map((p) => p.localDate)).toEqual(['2026-10-15', '2026-12-20']);
    expect(inCardRange(pts, '1y', '2026-12-30').map((p) => p.localDate)).toEqual(['2026-02-01', '2026-10-15', '2026-12-20']);
    expect(inCardRange(pts, 'all', '2026-12-30')).toHaveLength(4);
  });
});

describe('a set as a line of the history', () => {
  it('weights, time, body weight and assisted; an unknown number is a dash, never 0', () => {
    expect(setLineOf(s('normal', 80, 8), 'strength', 'external')).toBe('80 kg × 8');
    expect(setLineOf(s('normal', 22.5, 10), 'strength', 'per_hand')).toBe('22,5 kg × 10');
    expect(setLineOf(s('normal', null, 8), 'strength', 'external')).toBe('– × 8');
    expect(setLineOf(s('normal', 80, null), 'strength', 'external')).toBe('80 kg × –');
    expect(setLineOf(s('normal', null, 12), 'strength', 'bodyweight')).toBe('12 pak.');
    expect(setLineOf(s('normal', 10, 6), 'strength', 'bodyweight')).toBe('6 pak. (+10 kg)');
    expect(setLineOf(s('normal', 30, 6), 'strength', 'assisted')).toBe('6 pak. (pagalba 30 kg)');
    expect(setLineOf({ type: 'normal', weight: null, reps: null, durationS: 90, rpe: null }, 'time', 'bodyweight')).toBe('1:30');
    expect(setLineOf({ type: 'normal', weight: null, reps: null, durationS: null, rpe: null }, 'time', 'bodyweight')).toBe('–');
  });
});
