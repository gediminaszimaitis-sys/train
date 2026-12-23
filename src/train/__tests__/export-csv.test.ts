import { createHash } from 'node:crypto';

import { buildBackup, sharedExerciseIds, tablesChecksum, type Row } from '../domain/backup';
import { buildCsv, csvCell, CSV_COLUMNS, safeText } from '../domain/export-csv';

const row = (o: Row): Row => o;
const tables = (): Record<string, Row[]> => ({
  train_exercises: [row({ id: 'own1', name_lt: 'Mano pratimas', deleted_at: null })],
  train_workouts: [
    row({ id: 'w2', started_at: '2026-12-02T08:00:00Z', ended_at: '2026-12-02T09:00:00Z', local_date: '2026-12-02', name: 'Antra', note: null, source: 'train', deleted_at: null }),
    row({ id: 'w1', started_at: '2026-12-01T08:00:00Z', ended_at: '2026-12-01T09:00:00Z', local_date: '2026-12-01', name: 'Pirma, su kableliu', note: '=cmd', source: 'hevy', deleted_at: null }),
    row({ id: 'w3', started_at: '2026-12-03T08:00:00Z', ended_at: '2026-12-03T09:00:00Z', local_date: '2026-12-03', name: 'Ištrinta', note: null, source: 'train', deleted_at: '2026-12-04T00:00:00Z' }),
  ],
  train_workout_exercises: [
    row({ id: 'e1', workout_id: 'w1', exercise_id: 'cat1', position: 0, note: null, pain: false, deleted_at: null }),
    row({ id: 'e2', workout_id: 'w2', exercise_id: 'own1', position: 0, note: 'lėtai', pain: true, deleted_at: null }),
    row({ id: 'e3', workout_id: 'w3', exercise_id: 'cat1', position: 0, note: null, pain: false, deleted_at: null }),
  ],
  train_sets: [
    row({ id: 's2', workout_exercise_id: 'e1', position: 1, set_type: 'normal', weight_kg: '62.5', reps: 6, duration_s: null, rpe: null, deleted_at: null }),
    row({ id: 's1', workout_exercise_id: 'e1', position: 0, set_type: 'warmup', weight_kg: 40, reps: 10, duration_s: null, rpe: 7.5, deleted_at: null }),
    row({ id: 's9', workout_exercise_id: 'e1', position: 2, set_type: 'normal', weight_kg: 1, reps: 1, duration_s: null, rpe: null, deleted_at: '2026-12-02T00:00:00Z' }),
    row({ id: 's3', workout_exercise_id: 'e2', position: 0, set_type: 'normal', weight_kg: null, reps: null, duration_s: 45, rpe: null, deleted_at: null }),
    row({ id: 's4', workout_exercise_id: 'e3', position: 0, set_type: 'normal', weight_kg: 100, reps: 5, duration_s: null, rpe: 9, deleted_at: null }),
  ],
  train_cardio: [
    row({ id: 'c1', workout_id: null, exercise_id: 'cat2', type: 'easy', started_at: '2026-12-05T07:00:00Z', local_date: '2026-12-05', duration_s: 1560, distance_m: '5200.0', avg_hr: null, max_hr: null, rpe: null, source: 'train', deleted_at: null }),
    row({ id: 'c2', workout_id: null, exercise_id: 'cat2', type: null, started_at: '2026-12-06T07:00:00Z', local_date: '2026-12-06', duration_s: 900, distance_m: null, avg_hr: null, max_hr: null, rpe: null, source: 'train', deleted_at: '2026-12-07T00:00:00Z' }),
  ],
});
const shared = [row({ id: 'cat1', name_lt: 'Štangos spaudimas' }), row({ id: 'cat2', name_lt: 'Bėgimas' })];

describe('the CSV export', () => {
  const csv = buildCsv({ tables: tables(), shared_exercises: shared });
  const lines = csv.slice(1).trimEnd().split('\r\n');
  it('starts with a byte order mark and the header, uses CRLF', () => {
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(lines[0]).toBe(CSV_COLUMNS.join(','));
  });
  it('has one row per live set and cardio record, in time and position order, and none of the deleted', () => {
    expect(lines).toHaveLength(1 + 2 + 1 + 1); // w1: 2 sets, w2: 1 set, cardio c1
    expect(lines[1]).toContain(',serija,Štangos spaudimas,1,warmup,40,10,,7.5,');
    expect(lines[2]).toContain(',serija,Štangos spaudimas,2,normal,62.5,6,,,');
    expect(lines[3]).toContain(',Antra,serija,Mano pratimas,1,normal,,,45,,');
    expect(lines[4]).toBe('2026-12-05,09:00,09:26,,kardio,Bėgimas,,easy,,,1560,,5200,,,,,,train');
    expect(csv).not.toContain('Ištrinta');
  });
  it('unknown is an empty cell, never 0; numbers have a dot; pain is yes or no', () => {
    expect(csv).not.toMatch(/,0[,\r]/);
    expect(lines[3]).toMatch(/,lėtai,,taip,train$/);
    expect(lines[1]).toMatch(/,ne,hevy$/);
  });
  it('quotes commas and defuses formulas', () => {
    expect(lines[1]).toContain('"Pirma, su kableliu"');
    expect(lines[1]).toContain("'=cmd");
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell(null)).toBe('');
    expect(safeText('+1')).toBe("'+1");
    expect(safeText('@x')).toBe("'@x");
    expect(safeText('-x')).toBe("'-x");
    expect(safeText('-5 kg')).toBe('-5 kg');
    expect(safeText('Normalus')).toBe('Normalus');
  });
  it('an empty copy is just the header', () => {
    expect(buildCsv({ tables: {} }).slice(1).trimEnd().split('\r\n')).toEqual([CSV_COLUMNS.join(',')]);
  });
});

describe('the copy file', () => {
  it('the checksum is what the check command computes (sha-1 of the tables as written)', () => {
    const t = tables();
    expect(tablesChecksum(t)).toBe('sha1:' + createHash('sha1').update(JSON.stringify(t)).digest('hex'));
    const file = buildBackup({ now: new Date('2026-12-23T10:00:00Z'), schemaVersion: 'v', tables: t, profile: null, sharedExercises: shared });
    const again = JSON.parse(JSON.stringify(file));
    expect(tablesChecksum(again.tables)).toBe(again.checksum); // survives writing and reading the file
    t.train_sets[0].reps = 7;
    expect(tablesChecksum(t)).not.toBe(file.checksum);
  });
  it('names the catalogue exercises the rows point at, not the owner\'s own', () => {
    expect(sharedExerciseIds(tables())).toEqual(['cat1', 'cat2']); // 'own1' is in the owner's own exercises
    expect(sharedExerciseIds({ ...tables(), train_cardio: [] })).toEqual(['cat1']);
  });
});
