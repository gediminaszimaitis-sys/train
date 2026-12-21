import type { ExerciseOrder } from './exercise-names';
import { isHiddenByDefault } from './exercise-names';
import type { ExerciseName } from './history';

/** The muscles of every exercise, as the server has them: exercise id → [muscle, share] (share 1 = main, 0.5 = helps). */
export type MuscleMap = Record<string, [string, number][]>;

export type AltReason = 'sameMovementOtherEquipment' | 'sameAll' | 'sameMusclesOtherMovement' | 'sameMuscles';
export type Alternative = { exercise: ExerciseName; reason: AltReason; score: number };

const mainOf = (m: [string, number][] | undefined): string | null => m?.find(([, share]) => share >= 1)?.[0] ?? null;
const isSet = (kind: string) => kind === 'strength' || kind === 'time';

/**
 * The closest exercises to `target`: the same main muscle is a must; the same movement and then the helping muscles move
 * an exercise up; the same equipment does not (a different machine is often what is wanted). Stretching and cardio are left
 * out unless the target is one. Exercises the owner has done come first among equals, then by name. This is arithmetic on
 * the catalogue, not AI, and it never compares or converts weights between exercises.
 */
export function rankAlternatives(target: ExerciseName, all: ExerciseName[], muscles: MuscleMap, order: ExerciseOrder | null = null, limit = 5): Alternative[] {
  const mine = muscles[target.id];
  const main = mainOf(mine);
  if (!main) return [];
  const helping = new Set((mine ?? []).filter(([, s]) => s < 1).map(([m]) => m));
  const out: Alternative[] = [];
  for (const c of all) {
    if (c.id === target.id || !isSet(c.kind)) continue;
    // stretching and cardio only look for their own kind; everything else never offers them
    if (isHiddenByDefault(target) ? c.category !== target.category : isHiddenByDefault(c)) continue;
    const cm = muscles[c.id];
    if (mainOf(cm) !== main) continue;
    const sameMovement = !!target.movement && c.movement === target.movement;
    const sameEquipment = !!target.equipment && c.equipment === target.equipment;
    const overlap = (cm ?? []).filter(([m, s]) => s < 1 && helping.has(m)).length;
    const score = 10 + (sameMovement ? 5 : 0) + Math.min(overlap, 3) + (c.loadKind === target.loadKind ? 1 : 0);
    const reason: AltReason = sameMovement ? (sameEquipment ? 'sameAll' : 'sameMovementOtherEquipment') : target.movement ? 'sameMusclesOtherMovement' : 'sameMuscles';
    out.push({ exercise: c, reason, score });
  }
  out.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    const da = order?.lastDone.get(a.exercise.id) ?? '';
    const db = order?.lastDone.get(b.exercise.id) ?? '';
    if (da !== db) return da < db ? 1 : -1;
    return a.exercise.name < b.exercise.name ? -1 : a.exercise.name > b.exercise.name ? 1 : 0;
  });
  return out.slice(0, limit);
}
