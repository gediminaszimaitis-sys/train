import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { replayExercise, sessionsFromExportCsv } from '../domain/suggestion-replay';

// The fixture is a made-up export in the app's CSV format (eksportas-pavyzdys.csv); no real workouts are in git.
const text = readFileSync(join(__dirname, 'fixtures', 'eksportas-pavyzdys.csv'), 'utf8');
const read = sessionsFromExportCsv(text);
if ('error' in read) throw new Error(read.error);
const bench = { name: 'Štangos spaudimas gulint', kind: 'strength', loadKind: 'external', stepKg: 2.5 };

describe('reading the CSV export', () => {
  test('sessions come oldest first, sets in order, cardio rows are skipped, the BOM is ignored, pain is per workout', () => {
    expect([...read.sessions.keys()].sort()).toEqual(['Hantelių spaudimas gulint', 'Kabėjimas ant skersinio', 'Prisitraukimai su pagalba', 'Štangos spaudimas gulint']);
    const b = read.sessions.get(bench.name)!;
    expect(b.map((s) => s.localDate)).toEqual(['2026-09-01', '2026-09-08', '2026-09-15', '2026-09-22', '2026-09-29', '2026-10-06', '2026-10-13', '2026-12-01']);
    expect(b[0].sets.map((s) => [s.type, s.weight, s.reps, s.rpe])).toEqual([['warmup', 40, 8, null], ['normal', 60, 12, 8.5], ['normal', 60, 12, 9], ['normal', 60, 12, 9]]);
    expect(b.map((s) => s.pain)).toEqual([false, false, false, false, false, false, true, false]);
    expect(b[7].sets[2].rpe).toBeNull(); // an empty cell is unknown, not 0
  });

  test('a file that is not the export, or has a broken quote, is refused with a reason', () => {
    expect(sessionsFromExportCsv('a,b\n1,2')).toEqual({ error: 'missing column data' });
    expect(sessionsFromExportCsv('data,"pradžia\n')).toHaveProperty('error');
  });
});

describe('replaying the rule over a made-up history (worked out by hand)', () => {
  const rows = replayExercise(bench, read.sessions.get(bench.name)!, '2026-12-02');

  test('the rule only sees the past of each workout, one row per workout', () => {
    expect(rows).toHaveLength(8);
    expect(rows.map((r) => r.suggestion.code)).toEqual(['step_up', 'more_reps', 'more_reps', 'more_reps', 'more_reps', 'step_up', 'pain', 'missing_rpe']);
  });

  test('09-01: 60 x 12/12/12 at RPE 8.5/9/9 -> 62.5 x 10/10/10; the next workout did that', () => {
    expect(rows[0].suggestion).toMatchObject({ weight: 62.5, reps: [10, 10, 10] });
    expect(rows[0].next).toEqual({ date: '2026-09-08', weight: 62.5, reps: [10, 10, 10] });
    expect(rows[0].followed).toBe(true);
  });

  test('09-08..09-29: one more rep in the weakest set each time; RPE 9.5 once stopped the step up and the owner did not add the rep', () => {
    expect(rows[1].suggestion.reps).toEqual([11, 10, 10]);
    expect(rows[2].suggestion.reps).toEqual([11, 11, 10]);
    expect(rows[3].suggestion.reps).toEqual([12, 12, 12]);
    expect(rows[4].suggestion.reps).toEqual([13, 12, 12]); // 12/12/12 with RPE 9.5 in the last set
    expect(rows.slice(1, 5).map((r) => r.followed)).toEqual([true, true, true, false]);
  });

  test('10-06: all 12 at RPE 9 -> 65; the next time (10, 10, 9) was not the suggestion', () => {
    expect(rows[5].suggestion).toMatchObject({ code: 'step_up', weight: 65, reps: [10, 10, 10] });
    expect(rows[5].followed).toBe(false);
  });

  test('10-13: pain was marked -> the same weight, a specialist is advised; the next workout (a long break later) repeated it', () => {
    expect(rows[6].suggestion).toMatchObject({ code: 'pain', weight: 65, adviseSpecialist: true });
    expect(rows[6].followed).toBe(true);
  });

  test('the last row is for "now"; a set without RPE asks for it', () => {
    expect(rows[7].next).toBeNull();
    expect(rows[7].followed).toBeNull();
    expect(rows[7].suggestion).toMatchObject({ code: 'missing_rpe', weight: 65, askForRpe: true });
  });

  test('a month later it is a break: 65 -> 58.5 -> 57.5 would be too deep, so 60', () => {
    const now = replayExercise(bench, read.sessions.get(bench.name)!, '2026-12-26');
    expect(now[7].suggestion).toMatchObject({ code: 'break', weight: 60 });
  });

  test('dumbbells, two workouts in a row below the range at the same weight: -5 % -> 22.5 per hand', () => {
    const d = replayExercise({ name: 'Hantelių spaudimas gulint', kind: 'strength', loadKind: 'per_hand', stepKg: 2.5 }, read.sessions.get('Hantelių spaudimas gulint')!, '2026-09-12');
    expect(d[0].suggestion.code).toBe('more_reps');
    expect(d[1].suggestion).toMatchObject({ code: 'below_range', weight: 22.5, reps: [9, 8, 8] });
  });

  test('assisted: reps only; a time exercise: nothing', () => {
    const a = replayExercise({ name: 'Prisitraukimai su pagalba', kind: 'strength', loadKind: 'assisted', stepKg: 7 }, read.sessions.get('Prisitraukimai su pagalba')!, '2026-09-05');
    expect(a[0].suggestion).toMatchObject({ code: 'more_reps', weight: null, reps: [8, 7, 7] });
    const k = replayExercise({ name: 'Kabėjimas ant skersinio', kind: 'time', loadKind: 'bodyweight', stepKg: null }, read.sessions.get('Kabėjimas ant skersinio')!, '2026-09-05');
    expect(k[0].suggestion.code).toBe('unsupported');
  });
});
