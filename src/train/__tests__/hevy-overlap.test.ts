import fs from 'node:fs';
import path from 'node:path';
import { findOverlaps, mergeSpans, phoneSpans, skipKeysFor, spansOverlap, type TrainSpan } from '../domain/hevy-overlap';
import { planImport, type CatalogueEntry } from '../domain/hevy-import';
import { expectedAfterImport, summarizePlan } from '../domain/import-flow';
import { newWorkout, type StoredWorkout } from '../domain/workout-record';

const CSV = fs.readFileSync(path.join(__dirname, 'fixtures', 'hevy-pavyzdys.csv'), 'utf8');
const catalogue: CatalogueEntry[] = [
  ['Chest Press (Machine)', 'strength'], ['Decline Crunch', 'strength'], ['Plank', 'time'], ['Running', 'cardio'], ['Pull Up (Assisted)', 'strength'], ['Lunge (Dumbbell)', 'strength'],
].map(([n, k]) => ({ exerciseId: n, kind: k as 'strength', loadKind: 'external', names: [n] }));
const choices = { 'Išgalvotas pratimas': { type: 'exercise' as const, exerciseId: 'new', kind: 'strength' as const, loadKind: 'external' } };
const input = { csv: CSV, importId: 'i', catalogue, choices };

const T = (hhmm: string) => `2026-04-01T${hhmm}:00Z`;
const span = (id: string, a: string, b: string | null, where: 'server' | 'phone' = 'server'): TrainSpan => ({ id, where, name: null, startedAt: T(a), endedAt: b ? T(b) : null });

describe('spansOverlap', () => {
  it('shared time overlaps, either order, contained or partial', () => {
    expect(spansOverlap(T('10:00'), T('11:00'), T('10:30'), T('11:30'))).toBe(true);
    expect(spansOverlap(T('10:30'), T('11:30'), T('10:00'), T('11:00'))).toBe(true);
    expect(spansOverlap(T('10:00'), T('12:00'), T('10:30'), T('11:00'))).toBe(true);
  });
  it('touching ends and separate spans do not overlap', () => {
    expect(spansOverlap(T('10:00'), T('11:00'), T('11:00'), T('12:00'))).toBe(false);
    expect(spansOverlap(T('10:00'), T('11:00'), T('12:00'), T('13:00'))).toBe(false);
  });
  it('a point (no end) overlaps only a span that contains it', () => {
    expect(spansOverlap(T('10:30'), null, T('10:00'), T('11:00'))).toBe(true);
    expect(spansOverlap(T('11:30'), null, T('10:00'), T('11:00'))).toBe(false);
  });
  it('a bad time never overlaps', () => {
    expect(spansOverlap('x', null, T('10:00'), T('11:00'))).toBe(false);
  });
});

describe('phone and server workouts', () => {
  const w = (id: string, phase: StoredWorkout['phase']): StoredWorkout => ({ ...newWorkout({ userId: 'u', now: new Date(T('10:00')) }), id, phase, endedAt: T('11:00') });
  it('only finished workouts on the phone count', () => {
    expect(phoneSpans([w('a', 'active'), w('b', 'finished')]).map((s) => s.id)).toEqual(['b']);
  });
  it('one that is on both counts once, as the server one', () => {
    const merged = mergeSpans([span('b', '10:00', '11:00')], [span('b', '10:00', '11:00', 'phone'), span('c', '12:00', '13:00', 'phone')]);
    expect(merged.map((s) => `${s.id}:${s.where}`)).toEqual(['b:server', 'c:phone']);
  });
});

describe('findOverlaps and the import plan', () => {
  const first = planImport(input);
  const [w1, w2] = first.workouts;
  it('finds overlaps against the server and the phone, only for workouts that would be imported', () => {
    const spans = [span('s', '00:00', '01:00')].map((s) => ({ ...s, startedAt: w1!.startedAt!, endedAt: w1!.endedAt }));
    const ph = { ...spans[0]!, id: 'p', where: 'phone' as const, startedAt: w2!.startedAt!, endedAt: w2!.endedAt };
    const o = findOverlaps(first.workouts, mergeSpans(spans, [ph]));
    expect(o.map((x) => x.key).sort()).toEqual([w1!.key, w2!.key].sort());
    const presentPlan = planImport({ ...input, existing: { [w1!.key]: 'present' } });
    expect(findOverlaps(presentPlan.workouts, spans).map((x) => x.key)).toEqual([]);
  });
  it('skipped keys are left out, are not errors and are not in the expected totals', () => {
    const skip = skipKeysFor([{ key: w1!.key, title: '', startedAt: '', endedAt: '', train: [] }], {});
    expect(skip).toEqual([w1!.key]);
    expect(skipKeysFor([{ key: w1!.key, title: '', startedAt: '', endedAt: '', train: [] }], { [w1!.key]: true })).toEqual([]);
    const plan = planImport({ ...input, skipKeys: skip });
    expect(plan.workouts.find((w) => w.key === w1!.key)).toMatchObject({ status: 'skipped', payload: null });
    const summary = summarizePlan(plan, first);
    expect(summary.skippedCount).toBe(1);
    const expected = expectedAfterImport({ ...input, skipKeys: skip }, {});
    expect(expected.keys).toEqual([w2!.key]);
    expect(expected.totals.workouts).toBe(1);
  });
});
