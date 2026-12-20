import { newId } from './ids';
import type { NewExercise } from './workout-record';

/** The few kinds of own exercise the owner can make in seconds: a name and one of these. */
export type CustomType = 'weight' | 'per_hand' | 'bodyweight' | 'time';
export const CUSTOM_TYPES: readonly CustomType[] = ['weight', 'per_hand', 'bodyweight', 'time'];
export const MAX_NAME = 80;

const SHAPE: Record<CustomType, { kind: 'strength' | 'time'; loadKind: string }> = {
  weight: { kind: 'strength', loadKind: 'external' },
  per_hand: { kind: 'strength', loadKind: 'per_hand' },
  bodyweight: { kind: 'strength', loadKind: 'bodyweight' },
  time: { kind: 'time', loadKind: 'bodyweight' },
};

export type NameProblem = 'empty' | 'long' | 'exists';

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('lt');

/** `null` = the name is fine. `existing` are the names the owner already has (shared and own). */
export function nameProblem(name: string, existing: readonly string[]): NameProblem | null {
  const n = norm(name);
  if (n === '') return 'empty';
  if (name.trim().length > MAX_NAME) return 'long';
  return existing.some((x) => norm(x) === n) ? 'exists' : null;
}

export function makeCustomExercise(name: string, type: CustomType): NewExercise {
  const shape = SHAPE[type];
  return { id: newId(), name: name.trim().replace(/\s+/g, ' '), kind: shape.kind, loadKind: shape.loadKind };
}
