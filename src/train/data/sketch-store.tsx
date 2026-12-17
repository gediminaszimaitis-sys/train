import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react';

import type { CardioKind, CardioType } from '../domain/cardio';
import { clampRest, DEFAULT_REST_S } from '../domain/rest-timer';
import { DEFAULT_WEIGHT_STEP_KG, isAllowedWeightStep } from '../domain/weight-step';
import {
  addExercise, addSet, countUndone, createDraft, finishDraft, moveExercise, removeSet, rememberReps, replaceExercise, restoreReps,
  setNote, toggleSet, updateSet, type Draft, type DraftSet,
} from '../domain/workout-draft';
import { EXERCISES, INITIAL_REST, lastTime, ROUTINES } from './sketch-data';

export type RestTimer = { endsAt: number; totalS: number; exerciseId: string };
/** The one open − / + bar of the whole workout. */
export type StepBar = { key: string; setId: string; field: 'weight' | 'reps' };
export type CardioEntry = {
  id: string;
  kind: CardioKind;
  type: CardioType;
  minutes: number;
  distanceKm: number | null;
  avgHr: number | null;
  rpe: number | null;
};

type State = {
  draft: Draft | null;
  rest: RestTimer | null;
  restByExercise: Record<string, number>;
  stepByExercise: Record<string, number>;
  bar: StepBar | null;
  cardio: CardioEntry[];
};

type Action =
  | { t: 'start'; routineId: string | null; now: number }
  | { t: 'discard' }
  | { t: 'addExercise'; exerciseId: string }
  | { t: 'replaceExercise'; key: string; exerciseId: string }
  | { t: 'move'; key: string; dir: -1 | 1 }
  | { t: 'addSet'; key: string }
  | { t: 'removeSet'; key: string; setId: string }
  | { t: 'updateSet'; key: string; setId: string; patch: Partial<Pick<DraftSet, 'weight' | 'reps' | 'rpe' | 'type'>> }
  | { t: 'rememberReps'; key: string; setId: string }
  | { t: 'restoreReps'; key: string; setId: string }
  | { t: 'toggleSet'; key: string; setId: string; now: number }
  | { t: 'note'; key: string; note: string }
  | { t: 'setRest'; exerciseId: string; seconds: number }
  | { t: 'setStep'; exerciseId: string; step: number }
  | { t: 'openBar'; bar: StepBar }
  | { t: 'closeBar' }
  | { t: 'adjustRest'; deltaS: number; now: number }
  | { t: 'skipRest' }
  | { t: 'requestFinish' }
  | { t: 'cancelFinish' }
  | { t: 'sessionRpe'; rpe: number | null }
  | { t: 'sessionNote'; note: string }
  | { t: 'finish'; now: number }
  | { t: 'cardio'; entry: CardioEntry };

function reduce(state: State, a: Action): State {
  const d = state.draft;
  switch (a.t) {
    case 'start': {
      const routine = a.routineId ? ROUTINES.find((r) => r.id === a.routineId) : undefined;
      const draft = createDraft({
        name: routine?.name ?? 'Tuščia treniruotė',
        routineId: routine?.id ?? null,
        items: routine?.items ?? [],
        startedAt: a.now,
        lastTime,
      });
      return { ...state, draft, rest: null, bar: null };
    }
    case 'discard':
      return { ...state, draft: null, rest: null, bar: null };
    case 'setStep':
      return isAllowedWeightStep(a.step) ? { ...state, stepByExercise: { ...state.stepByExercise, [a.exerciseId]: a.step } } : state;
    case 'openBar':
      return { ...state, bar: a.bar };
    case 'closeBar':
      return { ...state, bar: null };
    case 'cardio':
      return { ...state, cardio: [a.entry, ...state.cardio] };
    case 'setRest': {
      const seconds = clampRest(a.seconds);
      return { ...state, restByExercise: { ...state.restByExercise, [a.exerciseId]: seconds } };
    }
    case 'adjustRest':
      if (!state.rest) return state;
      return { ...state, rest: { ...state.rest, endsAt: Math.max(a.now, state.rest.endsAt + a.deltaS * 1000), totalS: Math.max(1, state.rest.totalS + a.deltaS) } };
    case 'skipRest':
      return { ...state, rest: null };
  }
  if (!d) return state;
  switch (a.t) {
    case 'addExercise': return { ...state, draft: addExercise(d, a.exerciseId, lastTime) };
    case 'replaceExercise': return { ...state, draft: replaceExercise(d, a.key, a.exerciseId, lastTime) };
    case 'move': return { ...state, draft: moveExercise(d, a.key, a.dir) };
    case 'addSet': return { ...state, draft: addSet(d, a.key, lastTime) };
    case 'removeSet': return { ...state, draft: removeSet(d, a.key, a.setId) };
    case 'updateSet': return { ...state, draft: updateSet(d, a.key, a.setId, a.patch) };
    case 'rememberReps': return { ...state, draft: rememberReps(d, a.key, a.setId) };
    case 'restoreReps': return { ...state, draft: restoreReps(d, a.key, a.setId) };
    case 'note': return { ...state, draft: setNote(d, a.key, a.note) };
    case 'toggleSet': {
      const { draft, ticked } = toggleSet(d, a.key, a.setId);
      if (!ticked) return { ...state, draft };
      // Ticking a set closes the − / + bar.
      // The rest timer starts when a set is ticked and counts to a fixed end time.
      const exerciseId = draft.exercises.find((e) => e.key === a.key)?.exerciseId ?? '';
      const totalS = state.restByExercise[exerciseId] ?? DEFAULT_REST_S;
      return { ...state, draft, bar: null, rest: { endsAt: a.now + totalS * 1000, totalS, exerciseId } };
    }
    case 'requestFinish': return { ...state, draft: { ...d, status: 'finishing' } };
    case 'cancelFinish': return { ...state, draft: { ...d, status: 'active' } };
    case 'sessionRpe': return { ...state, draft: { ...d, sessionRpe: a.rpe } };
    case 'sessionNote': return { ...state, draft: { ...d, note: a.note } };
    case 'finish': return { ...state, draft: finishDraft(d, a.now), rest: null, bar: null };
  }
  return state;
}

const initial: State = {
  draft: null,
  rest: null,
  restByExercise: INITIAL_REST,
  stepByExercise: Object.fromEntries(EXERCISES.map((e) => [e.id, DEFAULT_WEIGHT_STEP_KG])),
  bar: null,
  cardio: [],
};

type Api = {
  state: State;
  undone: number;
  start: (routineId: string | null) => void;
  discard: () => void;
  addExercise: (exerciseId: string) => void;
  replaceExercise: (key: string, exerciseId: string) => void;
  move: (key: string, dir: -1 | 1) => void;
  addSet: (key: string) => void;
  removeSet: (key: string, setId: string) => void;
  updateSet: (key: string, setId: string, patch: Partial<Pick<DraftSet, 'weight' | 'reps' | 'rpe' | 'type'>>) => void;
  toggleSet: (key: string, setId: string) => void;
  rememberReps: (key: string, setId: string) => void;
  restoreReps: (key: string, setId: string) => void;
  setNote: (key: string, note: string) => void;
  setRest: (exerciseId: string, seconds: number) => void;
  setStep: (exerciseId: string, step: number) => void;
  openBar: (bar: StepBar) => void;
  closeBar: () => void;
  adjustRest: (deltaS: number) => void;
  skipRest: () => void;
  requestFinish: () => void;
  cancelFinish: () => void;
  setSessionRpe: (rpe: number | null) => void;
  setSessionNote: (note: string) => void;
  finish: () => void;
  addCardio: (entry: CardioEntry) => void;
};

const Ctx = createContext<Api | null>(null);

/** In-memory only: reloading the page clears everything (TR-0.2 stores no data). */
export function SketchProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const api = useMemo<Api>(
    () => ({
      state,
      undone: state.draft ? countUndone(state.draft) : 0,
      start: (routineId) => dispatch({ t: 'start', routineId, now: Date.now() }),
      discard: () => dispatch({ t: 'discard' }),
      addExercise: (exerciseId) => dispatch({ t: 'addExercise', exerciseId }),
      replaceExercise: (key, exerciseId) => dispatch({ t: 'replaceExercise', key, exerciseId }),
      move: (key, dir) => dispatch({ t: 'move', key, dir }),
      addSet: (key) => dispatch({ t: 'addSet', key }),
      removeSet: (key, setId) => dispatch({ t: 'removeSet', key, setId }),
      updateSet: (key, setId, patch) => dispatch({ t: 'updateSet', key, setId, patch }),
      toggleSet: (key, setId) => dispatch({ t: 'toggleSet', key, setId, now: Date.now() }),
      rememberReps: (key, setId) => dispatch({ t: 'rememberReps', key, setId }),
      restoreReps: (key, setId) => dispatch({ t: 'restoreReps', key, setId }),
      setNote: (key, note) => dispatch({ t: 'note', key, note }),
      setRest: (exerciseId, seconds) => dispatch({ t: 'setRest', exerciseId, seconds }),
      setStep: (exerciseId, step) => dispatch({ t: 'setStep', exerciseId, step }),
      openBar: (bar) => dispatch({ t: 'openBar', bar }),
      closeBar: () => dispatch({ t: 'closeBar' }),
      adjustRest: (deltaS) => dispatch({ t: 'adjustRest', deltaS, now: Date.now() }),
      skipRest: () => dispatch({ t: 'skipRest' }),
      requestFinish: () => dispatch({ t: 'requestFinish' }),
      cancelFinish: () => dispatch({ t: 'cancelFinish' }),
      setSessionRpe: (rpe) => dispatch({ t: 'sessionRpe', rpe }),
      setSessionNote: (note) => dispatch({ t: 'sessionNote', note }),
      finish: () => dispatch({ t: 'finish', now: Date.now() }),
      addCardio: (entry) => dispatch({ t: 'cardio', entry }),
    }),
    [state],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useSketch(): Api {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSketch must be used inside SketchProvider');
  return v;
}
