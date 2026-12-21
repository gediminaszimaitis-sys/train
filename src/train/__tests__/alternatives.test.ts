import { rankAlternatives, type MuscleMap } from '../domain/alternatives';
import type { ExerciseName } from '../domain/history';

const ex = (id: string, name: string, equipment: string, movement: string, extra: Partial<ExerciseName> = {}): ExerciseName =>
  ({ id, name, nameEn: name, category: 'strength', equipment, movement, aliases: [], kind: 'strength', loadKind: 'external', stepKg: null, ...extra });

const all = [
  ex('bench', 'Bench Press (Barbell)', 'barbell', 'press'),
  ex('db', 'Dumbbell Bench Press', 'dumbbell', 'press'),
  ex('machine', 'Chest Press (Machine)', 'machine', 'press'),
  ex('inc', 'Incline Bench Press (Barbell)', 'barbell', 'press'),
  ex('fly', 'Cable Fly', 'cable', 'fly'),
  ex('pushup', 'Push-Up', 'bodyweight', 'press', { loadKind: 'bodyweight' }),
  ex('squat', 'Squat (Barbell)', 'barbell', 'squat'),
  ex('stretch', 'Chest Stretch', 'bodyweight', 'stretch', { category: 'stretching', kind: 'time' }),
  ex('run', 'Running', 'other', 'cardio', { kind: 'cardio', category: 'cardio' }),
  ex('nomuscle', 'Mystery', 'other', 'other'),
];
const muscles: MuscleMap = {
  bench: [['chest', 1], ['triceps', 0.5], ['front_delt', 0.5]],
  db: [['chest', 1], ['triceps', 0.5], ['front_delt', 0.5]],
  machine: [['chest', 1], ['triceps', 0.5]],
  inc: [['chest', 1], ['front_delt', 0.5]],
  fly: [['chest', 1]],
  pushup: [['chest', 1], ['triceps', 0.5]],
  squat: [['quads', 1], ['glutes', 0.5]],
  stretch: [['chest', 1]],
  run: [['quads', 1]],
};
const ids = (name: string, order = null as Parameters<typeof rankAlternatives>[3]) => rankAlternatives(all.find((e) => e.id === name)!, all, muscles, order).map((a) => a.exercise.id);

describe('alternatives', () => {
  it('same main muscle only; never itself, stretching, cardio or another muscle', () => {
    const r = ids('bench');
    expect(r).not.toContain('bench');
    expect(r).not.toContain('stretch');
    expect(r).not.toContain('squat');
    expect(r).not.toContain('run');
    expect(r).not.toContain('nomuscle');
    expect(new Set(r)).toEqual(new Set(['db', 'machine', 'inc', 'fly', 'pushup']));
  });
  it('the same movement and more shared helping muscles come first; at most five', () => {
    const r = ids('bench');
    expect(r[0]).toBe('db'); // press, triceps + front delt
    expect(r.indexOf('fly')).toBe(r.length - 1); // another movement is last
    expect(r.length).toBeLessThanOrEqual(5);
  });
  it('says why: other equipment, same equipment, other movement', () => {
    const r = rankAlternatives(all[0], all, muscles);
    expect(r.find((a) => a.exercise.id === 'db')!.reason).toBe('sameMovementOtherEquipment');
    expect(r.find((a) => a.exercise.id === 'inc')!.reason).toBe('sameAll');
    expect(r.find((a) => a.exercise.id === 'fly')!.reason).toBe('sameMusclesOtherMovement');
  });
  it('among equals, what was done comes first, then by name', () => {
    const order = { lastDone: new Map([['inc', '2026-01-01T00:00:00Z']]), inRoutine: new Set<string>() };
    const plain = ids('fly');
    expect(plain.slice(0, 2)).toEqual(['bench', 'machine']); // by name
    expect(ids('fly', order)[0]).toBe('inc'); // done before
  });
  it('an exercise with no known muscles has no alternatives (nothing is guessed)', () => {
    expect(ids('nomuscle')).toEqual([]);
  });
  it('a stretch gets stretches, not strength exercises', () => {
    expect(ids('stretch')).not.toContain('bench');
  });
});
