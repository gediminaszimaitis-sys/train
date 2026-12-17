/**
 * TR-0.2 sketches: every number here is made up and lives only in memory.
 * Replaced by real data in TR-1.x. No real workout data goes into git.
 */
import type { CardioKind, CardioType } from '../domain/cardio';
import { DEFAULT_REST_S } from '../domain/rest-timer';
import type { Muscle, MuscleMap, SetResult } from '../domain/metrics';
import type { LastTime } from '../domain/workout-draft';

export type LoadKind = 'external' | 'per_hand';

export type SketchExercise = {
  id: string;
  nameLt: string;
  loadKind: LoadKind;
  /** Equipment step (like `step_kg` in pratimai.csv). Not the weight-button step: see domain/weight-step.ts. */
  equipmentStepKg: number;
  muscles: MuscleMap;
};

export const EXERCISES: SketchExercise[] = [
  { id: 'chest-press-machine', nameLt: 'Krūtinės spaudimas treniruokliu', loadKind: 'external', equipmentStepKg: 5, muscles: { primary: 'chest', secondary: ['triceps', 'front_delt'] } },
  { id: 'bench-press-db', nameLt: 'Hantelių spaudimas gulint', loadKind: 'per_hand', equipmentStepKg: 2.5, muscles: { primary: 'chest', secondary: ['triceps', 'front_delt'] } },
  { id: 'shoulder-press-db', nameLt: 'Hantelių spaudimas virš galvos', loadKind: 'per_hand', equipmentStepKg: 2.5, muscles: { primary: 'front_delt', secondary: ['triceps', 'side_delt'] } },
  { id: 'lateral-raise-db', nameLt: 'Hantelių kėlimas į šonus', loadKind: 'per_hand', equipmentStepKg: 1, muscles: { primary: 'side_delt', secondary: [] } },
  { id: 'triceps-rope-pushdown', nameLt: 'Tricepso tiesimas žemyn su virve', loadKind: 'external', equipmentStepKg: 2.5, muscles: { primary: 'triceps', secondary: [] } },
  { id: 'lat-pulldown', nameLt: 'Viršutinio bloko trauka žemyn', loadKind: 'external', equipmentStepKg: 5, muscles: { primary: 'back', secondary: ['biceps'] } },
  { id: 'barbell-row', nameLt: 'Štangos trauka pasilenkus', loadKind: 'external', equipmentStepKg: 2.5, muscles: { primary: 'back', secondary: ['biceps', 'rear_delt'] } },
  { id: 'bicep-curl-db', nameLt: 'Bicepso lenkimas su hanteliais', loadKind: 'per_hand', equipmentStepKg: 2.5, muscles: { primary: 'biceps', secondary: ['forearms'] } },
  { id: 'squat-barbell', nameLt: 'Pritūpimai su štanga', loadKind: 'external', equipmentStepKg: 2.5, muscles: { primary: 'quads', secondary: ['glutes', 'lower_back'] } },
  { id: 'leg-press-machine', nameLt: 'Kojų spaudimas treniruokliu', loadKind: 'external', equipmentStepKg: 10, muscles: { primary: 'quads', secondary: ['glutes'] } },
  { id: 'rdl-db', nameLt: 'Rumuniška trauka su hanteliais', loadKind: 'per_hand', equipmentStepKg: 2.5, muscles: { primary: 'hamstrings', secondary: ['glutes', 'lower_back'] } },
  { id: 'calf-raise-machine', nameLt: 'Blauzdų kėlimas treniruokliu', loadKind: 'external', equipmentStepKg: 5, muscles: { primary: 'calves', secondary: [] } },
];

export const exerciseById = (id: string): SketchExercise =>
  EXERCISES.find((e) => e.id === id) ?? { id, nameLt: id, loadKind: 'external', equipmentStepKg: 2.5, muscles: { primary: 'chest', secondary: [] } };

export const musclesOf = (id: string): MuscleMap | undefined => EXERCISES.find((e) => e.id === id)?.muscles;

export type SketchRoutine = { id: string; name: string; items: { exerciseId: string; sets: number }[] };

export const ROUTINES: SketchRoutine[] = [
  {
    id: 'push', name: 'Stūmimas',
    items: [
      { exerciseId: 'chest-press-machine', sets: 3 },
      { exerciseId: 'shoulder-press-db', sets: 3 },
      { exerciseId: 'triceps-rope-pushdown', sets: 3 },
    ],
  },
  {
    id: 'pull', name: 'Traukimas',
    items: [
      { exerciseId: 'lat-pulldown', sets: 3 },
      { exerciseId: 'barbell-row', sets: 3 },
      { exerciseId: 'bicep-curl-db', sets: 3 },
    ],
  },
  {
    id: 'legs', name: 'Kojos',
    items: [
      { exerciseId: 'squat-barbell', sets: 3 },
      { exerciseId: 'leg-press-machine', sets: 3 },
      { exerciseId: 'rdl-db', sets: 3 },
    ],
  },
];

/** Starting rest per exercise: the 1:30 default; two exercises differ so the setting is visible. */
export const INITIAL_REST: Record<string, number> = Object.fromEntries(
  EXERCISES.map((e) => [e.id, e.id === 'squat-barbell' || e.id === 'leg-press-machine' ? 150 : e.id === 'lateral-raise-db' ? 60 : DEFAULT_REST_S]),
);

/* ---------- Made-up history ---------- */

export type HistoryWorkout = {
  kind: 'strength';
  id: string;
  name: string;
  date: string;
  minutes: number;
  sessionRpe: number | null;
  exercises: { exerciseId: string; sets: SetResult[] }[];
};

export type HistoryCardio = {
  kind: 'cardio';
  id: string;
  cardioKind: CardioKind;
  cardioType: CardioType;
  date: string;
  minutes: number;
  distanceKm: number;
  avgHr: number | null;
  rpe: number | null;
};

export type HistoryItem = HistoryWorkout | HistoryCardio;

/** Base weight and reps per exercise for the made-up history. */
const BASE: Record<string, { w: number; reps: number; rpe: (number | null)[] }> = {
  'chest-press-machine': { w: 55, reps: 12, rpe: [8, 8.5, 9] },
  'shoulder-press-db': { w: 15, reps: 10, rpe: [8, 8.5, 9] },
  'triceps-rope-pushdown': { w: 25, reps: 12, rpe: [7.5, null, 9] },
  'lat-pulldown': { w: 50, reps: 12, rpe: [8, 8, 8.5] },
  'barbell-row': { w: 50, reps: 10, rpe: [8, 8.5, null] },
  'bicep-curl-db': { w: 10, reps: 12, rpe: [8, 9, 9] },
  'squat-barbell': { w: 70, reps: 8, rpe: [7.5, 8, 8.5] },
  'leg-press-machine': { w: 140, reps: 12, rpe: [8, 8.5, 9] },
  'rdl-db': { w: 20, reps: 10, rpe: [8, 8.5, 9] },
};

function sessionSets(exerciseId: string, week: number, first: boolean): SetResult[] {
  const b = BASE[exerciseId];
  const step = exerciseById(exerciseId).equipmentStepKg;
  const w = b.w + Math.floor((week + 1) / 2) * step;
  const sets: SetResult[] = [];
  if (first) sets.push({ type: 'warmup', weight: Math.round((w * 0.5) / step) * step, reps: 10, rpe: null });
  [0, 1, 2].forEach((i) => sets.push({ type: 'normal', weight: w, reps: b.reps - (i === 2 ? 1 : 0), rpe: b.rpe[i] }));
  return sets;
}

function build(): HistoryItem[] {
  const days: { offset: number; routineId: string }[] = [
    { offset: 0, routineId: 'push' },
    { offset: 2, routineId: 'pull' },
    { offset: 4, routineId: 'legs' },
  ];
  const weekStarts = ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'];
  const out: HistoryItem[] = [];
  weekStarts.forEach((ws, week) => {
    days.forEach((d, di) => {
      const date = new Date(Date.UTC(+ws.slice(0, 4), +ws.slice(5, 7) - 1, +ws.slice(8, 10) + d.offset)).toISOString().slice(0, 10);
      // The current week is only partly done: Monday's session exists.
      if (week === weekStarts.length - 1 && d.offset > 0) return;
      const r = ROUTINES.find((x) => x.id === d.routineId)!;
      out.push({
        kind: 'strength',
        id: `w-${date}`,
        name: r.name,
        date,
        minutes: 52 + ((week + di) % 3) * 4,
        sessionRpe: (week + di) % 4 === 3 ? null : 7.5 + ((week + di) % 3) * 0.5,
        exercises: r.items.map((it, idx) => ({ exerciseId: it.exerciseId, sets: sessionSets(it.exerciseId, week, idx === 0) })),
      });
    });
  });
  out.push(
    { kind: 'cardio', id: 'c-2026-12-12', cardioKind: 'running', cardioType: 'easy', date: '2026-12-12', minutes: 32, distanceKm: 5.2, avgHr: 148, rpe: 6 },
    { kind: 'cardio', id: 'c-2026-12-06', cardioKind: 'cycling', cardioType: 'long', date: '2026-12-06', minutes: 75, distanceKm: 26.5, avgHr: null, rpe: 6.5 },
    { kind: 'cardio', id: 'c-2026-11-28', cardioKind: 'running', cardioType: 'tempo', date: '2026-11-28', minutes: 28, distanceKm: 5, avgHr: 166, rpe: 8 },
  );
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export const HISTORY: HistoryItem[] = build();
export const HISTORY_WORKOUTS = HISTORY.filter((h): h is HistoryWorkout => h.kind === 'strength');

/** The sketch's "today": made-up history ends here. */
export const SKETCH_TODAY = '2026-12-16';

/** Last workout's sets for an exercise, newest first in HISTORY. */
export const lastTime: LastTime = (exerciseId) => {
  const w = HISTORY_WORKOUTS.find((h) => h.exercises.some((e) => e.exerciseId === exerciseId));
  return w?.exercises.find((e) => e.exerciseId === exerciseId)?.sets ?? [];
};

export const MUSCLE_ORDER: Muscle[] = ['chest', 'back', 'front_delt', 'side_delt', 'rear_delt', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'forearms', 'lower_back'];
