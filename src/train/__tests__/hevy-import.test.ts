import fs from 'node:fs';
import path from 'node:path';
import { parseCsv } from '../domain/csv';
import { toUnits } from '../domain/decimal';
import {
  checkHeader, compareTotals, importIds, planImport, totalsOf, type CatalogueEntry, type SavePayload,
} from '../domain/hevy-import';
import { hevyKeyOf, localDateOf, parseHevyTime, vilniusToUtc } from '../domain/vilnius-time';
import { uuidV5 } from '../domain/uuid-v5';

const CSV = fs.readFileSync(path.join(__dirname, 'fixtures', 'hevy-pavyzdys.csv'), 'utf8');
const IMPORT_A = '11111111-1111-4111-8111-111111111111';
const IMPORT_B = '22222222-2222-4222-8222-222222222222';
const catalogue: CatalogueEntry[] = [
  { exerciseId: 'ex-chest', kind: 'strength', loadKind: 'machine', names: ['Chest Press (Machine)'] },
  { exerciseId: 'ex-crunch', kind: 'strength', loadKind: 'bodyweight', names: ['Decline Crunch'] },
  { exerciseId: 'ex-plank', kind: 'time', loadKind: 'bodyweight', names: ['Plank'] },
  { exerciseId: 'ex-run', kind: 'cardio', loadKind: 'none', names: ['Running'] },
  { exerciseId: 'ex-pull', kind: 'strength', loadKind: 'assisted', names: ['Pull Up (Assisted)'] },
  { exerciseId: 'ex-lunge', kind: 'strength', loadKind: 'dumbbell', names: ['Lunge (Dumbbell)'] },
];
const choices = { 'Išgalvotas pratimas': { type: 'exercise' as const, exerciseId: 'ex-new', kind: 'strength' as const, loadKind: 'machine' } };
const plan = (over = {}) => planImport({ csv: CSV, importId: IMPORT_A, catalogue, choices, ...over });

describe('csv', () => {
  it('handles quotes, doubled quotes, newlines, BOM and CRLF', () => {
    const r = parseCsv('\uFEFFa,b\r\n"x ""y""","l1\nl2"\r\n');
    expect(r).toEqual({ rows: [['a', 'b'], ['x "y"', 'l1\nl2']] });
  });
  it('reports an unterminated quote', () => {
    expect(parseCsv('a,b\n"x,1\n')).toMatchObject({ error: 'unterminated_quote' });
  });
});

describe('uuid v5', () => {
  it('matches the RFC vector', () => {
    expect(uuidV5('www.example.com', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
  });
});

describe('Vilnius time', () => {
  it('winter is UTC+2, summer UTC+3', () => {
    expect(vilniusToUtc(2026, 1, 15, 10, 0)).toEqual({ utc: '2026-01-15T08:00:00Z', note: 'ok' });
    expect(vilniusToUtc(2026, 7, 15, 10, 0)).toEqual({ utc: '2026-07-15T07:00:00Z', note: 'ok' });
  });
  it('spring gap and autumn ambiguity are flagged', () => {
    expect(vilniusToUtc(2026, 3, 29, 3, 30).note).toBe('gap');
    expect(vilniusToUtc(2026, 10, 25, 3, 30)).toEqual({ utc: '2026-10-25T00:30:00Z', note: 'ambiguous' });
    expect(vilniusToUtc(2026, 3, 29, 4, 0)).toEqual({ utc: '2026-03-29T01:00:00Z', note: 'ok' });
  });
  it('parses the Hevy format and gives the local day', () => {
    expect(parseHevyTime('30 Mar 2026, 06:30')?.utc).toBe('2026-03-30T03:30:00Z');
    expect(hevyKeyOf('30 Mar 2026, 06:30')).toBe('2026-03-30T06:30');
    expect(parseHevyTime('2026-03-30 06:30')).toBeNull();
    expect(localDateOf('2026-03-29T22:30:00Z')).toBe('2026-03-30');
  });
});

describe('decimal', () => {
  it('is exact and rejects too many decimals', () => {
    expect(toUnits('0.1', 3)).toEqual({ ok: true, units: 100n });
    expect(toUnits('1.2345', 3)).toEqual({ ok: false, reason: 'precision' });
    expect(toUnits('abc', 3)).toEqual({ ok: false, reason: 'format' });
  });
});

describe('header', () => {
  it('refuses pounds and miles, converting nothing', () => {
    const h = CSV.split('\n')[0].replace(/"/g, '').split(',');
    expect(checkHeader(h).ok).toBe(true);
    expect(checkHeader(h.map((c) => (c === 'weight_kg' ? 'weight_lbs' : c)))).toMatchObject({ ok: false, code: 'header_units', columns: ['weight_lbs'] });
    expect(checkHeader(h.map((c) => (c === 'distance_km' ? 'distance_miles' : c)))).toMatchObject({ ok: false, code: 'header_units' });
    expect(checkHeader(h.filter((c) => c !== 'rpe'))).toMatchObject({ ok: false, code: 'header_missing', columns: ['rpe'] });
  });
  it('planImport stops at a bad header and prepares nothing', () => {
    const p = plan({ csv: CSV.replace('weight_kg', 'weight_lbs') });
    expect(p.canImport).toBe(false);
    expect(p.workouts).toHaveLength(0);
  });
});

describe('planImport on the fictional file', () => {
  it('finds two workouts, oldest first, and one unmatched exercise', () => {
    const p = planImport({ csv: CSV, importId: IMPORT_A, catalogue });
    expect(p.workouts.map((w) => w.key)).toEqual(['hevy:2026-03-28T08:00', 'hevy:2026-03-30T06:30']);
    expect(p.unmatched).toEqual([expect.objectContaining({ name: 'Išgalvotas pratimas', rows: 1, workouts: 1 })]);
    expect(p.canImport).toBe(false); // unmatched exercise needs a choice first
  });
  it('is importable once the unmatched exercise is mapped', () => {
    const p = plan();
    expect(p.canImport).toBe(true);
    expect(p.counts).toMatchObject({ workouts: 2, ready: 2, blocked: 0 });
    expect(p.period).toEqual({ from: '2026-03-28', to: '2026-03-30' });
  });
  it('builds payloads for train_save_workout', () => {
    const w = plan().workouts.find((x) => x.key === 'hevy:2026-03-30T06:30')!;
    const p = w.payload as SavePayload;
    expect(p.base_revision).toBeNull();
    expect(p.workout.external_key).toBe('hevy:2026-03-30T06:30');
    expect(p.workout.source).toBe('hevy');
    expect(p.workout.import_id).toBe(IMPORT_A);
    expect(p.workout.started_at).toBe('2026-03-30T03:30:00Z');
    expect(p.workout.ended_at).toBe('2026-03-30T04:20:00Z');
    const chest = p.exercises[0];
    expect(chest.sets.map((s) => s.weight_kg)).toEqual(['20', '30', '30']);
    expect(chest.sets.map((s) => s.rpe)).toEqual(['6.0', '8.5', '9.0']);
    expect(chest.sets.every((s) => s.completed_at === '2026-03-30T04:20:00Z')).toBe(true);
    expect(chest.note).toBe('Lėtai, be "šokinėjimo"');
    const crunch = p.exercises[1];
    expect(crunch.sets[0].rpe).toBeNull(); // empty RPE is unknown, not 0
    expect(crunch.sets[0].weight_kg).toBeNull();
    const plank = p.exercises[2];
    expect(plank.sets[0].duration_s).toBe(45);
    expect(crunch.superset_group).toBe(1);
    expect(plank.superset_group).toBe(1);
    expect(p.cardio).toHaveLength(1);
    expect(p.cardio[0]).toMatchObject({ exercise_id: 'ex-run', duration_s: 720, distance_m: '2000.0', external_key: 'hevy:2026-03-30T06:30#c0' });
  });
  it('keeps zero weight, set types and assisted weight as in the file', () => {
    const w = plan().workouts.find((x) => x.key === 'hevy:2026-03-28T08:00')!;
    const p = w.payload as SavePayload;
    const pull = p.exercises[0];
    expect(pull.sets.map((s) => s.set_type)).toEqual(['warmup', 'normal']);
    expect(pull.sets.map((s) => s.weight_kg)).toEqual(['28', '21']);
    const lunge = p.exercises[1];
    expect(lunge.sets[0].weight_kg).toBe('0');
    expect(lunge.sets.map((s) => s.set_type)).toEqual(['normal', 'failure']);
    expect(p.exercises[2].sets[0].set_type).toBe('drop');
    expect(w.warnings.map((x) => x.code)).toContain('long_workout');
  });
  it('warns about a very short plank', () => {
    const csv = CSV.replace(',45,\n', ',3,\n');
    const w = plan({ csv }).workouts.find((x) => x.key === 'hevy:2026-03-30T06:30')!;
    expect(w.warnings.map((x) => x.code)).toContain('short_plank');
  });
  it('ids are stable for one import and differ for another', () => {
    const a1 = plan().workouts[0].payload!;
    const a2 = plan().workouts[0].payload!;
    const b = plan({ importId: IMPORT_B }).workouts[0].payload!;
    expect(a1).toEqual(a2);
    expect(a1.workout.id).not.toBe(b.workout.id);
    expect(a1.change_id).not.toBe(b.change_id);
    expect(a1.exercises[0].id).not.toBe(b.exercises[0].id);
    expect(a1.exercises[0].sets[0].id).not.toBe(b.exercises[0].sets[0].id);
    expect(a1.workout.external_key).toBe(b.workout.external_key);
    expect(importIds(IMPORT_A).workout('k')).toBe(importIds(IMPORT_A).workout('k'));
  });
  it('statuses of workouts already in the database', () => {
    const p = plan({ existing: { 'hevy:2026-03-28T08:00': 'present', 'hevy:2026-03-30T06:30': 'owner_deleted' } });
    expect(p.workouts.map((w) => w.status)).toEqual(['present', 'owner_deleted']);
    expect(p.counts).toMatchObject({ ready: 0, present: 1, ownerDeleted: 1 });
    expect(p.workouts.every((w) => w.payload === null)).toBe(true);
  });
  it('a skipped exercise is left out', () => {
    const p = plan({ choices: { 'Išgalvotas pratimas': { type: 'skip' } } });
    const w = p.workouts.find((x) => x.key === 'hevy:2026-03-28T08:00')!;
    expect(w.payload!.exercises).toHaveLength(2);
    expect(p.counts.skippedRows).toBe(1);
  });
});

describe('values the database would refuse are problems, never changed', () => {
  const cases: [string, string, string, string][] = [
    ['RPE step', ',,6\n', ',,8.25\n', 'rpe'],
    ['weight precision', ',20,12,', ',20.1234,12,', 'weight_precision'],
    ['reps fraction', ',20,12,', ',20,12.5,', 'reps'],
    ['bad set type', '"normal",20,12', '"strange",20,12', 'set_type'],
    ['bad time', '"30 Mar 2026, 06:30","30 Mar 2026, 07:20"', '"2026-03-30","30 Mar 2026, 07:20"', 'time_format'],
  ];
  it.each(cases)('%s', (_n, from, to, code) => {
    const csv = CSV.replace(from, to);
    expect(csv).not.toBe(CSV);
    const p = plan({ csv });
    const all = [...p.problems, ...p.workouts.flatMap((w) => w.problems)];
    expect(all.map((x) => x.code)).toContain(code);
    expect(p.canImport).toBe(false);
  });
  it('end before start', () => {
    const csv = CSV.replaceAll('"30 Mar 2026, 07:20"', '"30 Mar 2026, 06:00"');
    const p = plan({ csv });
    expect(p.workouts.flatMap((w) => w.problems).map((x) => x.code)).toContain('end_before_start');
  });
});

describe('totals', () => {
  it('expected totals match the payloads and are compared field by field', () => {
    const p = plan();
    const t = p.totalsReady;
    expect(t).toMatchObject({ workouts: 2, exercises: 6, sets: 10, cardio: 1, sum_reps: 101n });
    expect(t.sum_weight_milli).toBe(145000n);
    expect(totalsOf(p.workouts.map((w) => w.payload!))).toEqual(t);
    const server = {
      workouts: 2, exercises: 6, sets: 10, cardio: 1, sum_reps: '101', sum_weight_kg: '145',
      sum_set_duration_s: '45', sum_cardio_duration_s: '720', sum_cardio_distance_m: '2000.0',
    };
    expect(compareTotals(t, server).every((l) => l.ok)).toBe(true);
    const bad = compareTotals(t, { ...server, sets: 9 });
    expect(bad.filter((l) => !l.ok).map((l) => l.field)).toEqual(['sets']);
  });
});
