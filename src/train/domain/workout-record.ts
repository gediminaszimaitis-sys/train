import { newId } from './ids';
import type { SetType } from './metrics';

/**
 * The workout as it is kept on the phone: while it is recorded, after it was finished and before the server has it, and
 * for 7 days after it was cancelled. Pure rules, no storage and no screens.
 */
export const RECORD_FORMAT = 1;
/** A workout in progress that holds cardio cards is written as format 2: an older version of the app then leaves it alone ("newer") instead of saving over it and losing the cards. */
export const CARDIO_FORMAT = 2;
export const MAX_FORMAT = CARDIO_FORMAT;
export const CANCEL_KEEP_DAYS = 7;
/** After this long without a ticked set, finishing offers the last ticked set's time as the end. */
export const IDLE_END_MIN = 30;

export type ExerciseKind = 'strength' | 'time';

/**
 * A cardio card of the workout in progress. The numbers are kept as typed (text), so nothing the owner typed is lost or
 * changed; they are read when the card is ticked (rules of src/train/domain/cardio.ts) and the read values are kept in `values`.
 */
export type CardioValues = { type: string | null; durationS: number | null; distanceM: number | null; avgHr: number | null; maxHr: number | null; rpe: number | null };
export type StoredCardioCard = {
  id: string;
  exerciseId: string;
  name?: string;
  type: string | null;
  duration: string;
  distanceKm: string;
  avgHr: string;
  maxHr: string;
  rpe: string;
  done: boolean;
  completedAt: string | null;
  values: CardioValues | null;
};
/** `editing`: a finished workout that is being changed (kept apart from the workout in progress, in its own draft). */
export type Phase = 'active' | 'finished' | 'cancelled' | 'editing';

export type StoredSet = {
  id: string;
  type: SetType;
  /** kg; for dumbbells one hand; `null` = not known (never 0 for "unknown"). Assisted weight is not a load. */
  weight: number | null;
  reps: number | null;
  /** Time exercises (plank, hang) are recorded in seconds. */
  durationS: number | null;
  rpe: number | null;
  done: boolean;
  /** When the set was ticked (ISO, UTC). */
  completedAt: string | null;
};

export type StoredExercise = {
  id: string;
  exerciseId: string;
  kind: ExerciseKind;
  /** external, per_hand, bodyweight, assisted, none */
  loadKind: string;
  /** The exercise's name when it was recorded (for the text a person can copy). Older records have none. */
  name?: string;
  supersetGroup: number | null;
  note: string;
  pain: boolean;
  sets: StoredSet[];
};

/** A cardio record inside a workout, exactly as the server has it (columns of train_cardio the save function reads). */
export type PayloadCardio = {
  id: string; exercise_id: string; type: string | null; started_at: string; duration_s: number | null; distance_m: number | string | null;
  avg_hr: number | null; max_hr: number | null; rpe: number | string | null; source?: string; external_key?: string | null; import_id?: string | null;
};

/**
 * `server`: the workout is on the server and the draft builds on that revision. `unsent`: the finished workout is still
 * waiting on this phone and the draft will replace it. `sig`: the content when the edit was opened, to tell "nothing changed".
 */
export type EditInfo = { mode: 'server' | 'unsent'; baseRevision: number | null; sig: string };

export type SendState = {
  /** Made when the workout is finished; every try sends this same id, so the server never counts it twice. */
  changeId: string;
  /** The server's revision this send builds on: `null` for a workout the server has never seen; after a conflict "keep mine" it is the server's revision. */
  baseRevision?: number | null;
  /** Every change_id of this workout this phone has tried to send. A server whose last change is one of them has our own earlier send (the answer was lost), not another device's change. */
  sentIds?: string[];
  status: 'waiting' | 'rejected';
  /** Why the server did not take it (`conflict`, `deleted` or the database error code). */
  code: string | null;
  message: string | null;
  tries: number;
  lastTryAt: string | null;
};

/** An exercise the owner made during a workout. It lives on the phone until it is sent, together with the workout that uses it. */
export type NewExercise = { id: string; name: string; kind: ExerciseKind; loadKind: string };

export type StoredWorkout = {
  /** The format of this record, so a later version of the app can still read it. */
  format: number;
  /** Rises with every write; a window with an older number cannot overwrite a newer one. */
  version: number;
  /** Tells a write from this window apart from one made by another window. */
  writeId: string;
  id: string;
  userId: string;
  name: string;
  routineId: string | null;
  startedAt: string;
  endedAt: string | null;
  phase: Phase;
  sessionRpe: number | null;
  note: string;
  exercises: StoredExercise[];
  /** Where the workout came from, kept so an edit sends it back unchanged (the server leaves them as they are anyway). */
  source?: 'train' | 'hevy';
  externalKey?: string | null;
  importId?: string | null;
  /** The cardio records inside the workout, carried through an edit untouched: a save that leaves them out removes them. */
  cardio?: PayloadCardio[];
  /** Only while the workout is in progress (format 2): cardio cards. Ticked ones become `cardio` when the workout is finished. */
  cardioCards?: StoredCardioCard[];
  /** Only a draft (`phase: 'editing'`): which workout version it is built on. */
  edit?: EditInfo;
  /** Own exercises made on the phone that the server may not have yet; sent (once, by id) before the workout. Older records have none. */
  newExercises?: NewExercise[];
  send: SendState | null;
  cancelledAt: string | null;
  savedAt: string;
};

export function newWorkout(a: { userId: string; name?: string; routineId?: string | null; now: Date; exercises?: StoredExercise[]; cardio?: { exerciseId: string; name?: string }[] }): StoredWorkout {
  const cards = (a.cardio ?? []).map((c) => newCardioCard(c.exerciseId, c.name));
  return {
    format: cards.length > 0 ? CARDIO_FORMAT : RECORD_FORMAT, ...(cards.length > 0 ? { cardioCards: cards } : {}), version: 1, writeId: newId(), id: newId(), userId: a.userId, name: a.name ?? '', routineId: a.routineId ?? null,
    startedAt: a.now.toISOString(), endedAt: null, phase: 'active', sessionRpe: null, note: '', exercises: a.exercises ?? [],
    send: null, cancelledAt: null, savedAt: a.now.toISOString(),
  };
}

export function newExercise(a: { exerciseId: string; kind: ExerciseKind; loadKind: string; sets?: number; name?: string }): StoredExercise {
  return {
    id: newId(), exerciseId: a.exerciseId, kind: a.kind, loadKind: a.loadKind, ...(a.name ? { name: a.name } : {}), supersetGroup: null, note: '', pain: false,
    sets: Array.from({ length: a.sets ?? 0 }, () => newSet()),
  };
}

export function newCardioCard(exerciseId: string, name?: string): StoredCardioCard {
  return { id: newId(), exerciseId, ...(name ? { name } : {}), type: null, duration: '', distanceKm: '', avgHr: '', maxHr: '', rpe: '', done: false, completedAt: null, values: null };
}

export function newSet(type: SetType = 'normal'): StoredSet {
  return { id: newId(), type, weight: null, reps: null, durationS: null, rpe: null, done: false, completedAt: null };
}

// ---------------------------------------------------------------- reading what was stored

export type ReadResult =
  | { kind: 'ok'; record: StoredWorkout }
  /** Written by a NEWER version of the app: left exactly as it is, never changed or deleted by this one. */
  | { kind: 'newer'; format: number }
  | { kind: 'broken' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Older formats are upgraded here, one step at a time. Format 1 is the first. */
const UPGRADES: Record<number, (r: Record<string, unknown>) => Record<string, unknown>> = {};

export function readRecord(raw: unknown): ReadResult {
  if (!isObj(raw) || typeof raw.format !== 'number' || !Number.isInteger(raw.format) || raw.format < 1) return { kind: 'broken' };
  if (raw.format > MAX_FORMAT) return { kind: 'newer', format: raw.format };
  let cur: Record<string, unknown> = raw;
  while ((cur.format as number) < RECORD_FORMAT) {
    const up = UPGRADES[cur.format as number];
    if (!up) return { kind: 'broken' };
    cur = { ...up(cur), format: (cur.format as number) + 1 };
  }
  if (typeof cur.id !== 'string' || typeof cur.userId !== 'string' || typeof cur.version !== 'number' || !Array.isArray(cur.exercises) || typeof cur.startedAt !== 'string') {
    return { kind: 'broken' };
  }
  if (cur.phase !== 'active' && cur.phase !== 'finished' && cur.phase !== 'cancelled' && cur.phase !== 'editing') return { kind: 'broken' };
  return { kind: 'ok', record: cur as unknown as StoredWorkout };
}

// ---------------------------------------------------------------- rules

/** A set may be ticked only with its number: reps for strength exercises, seconds for time exercises. */
export function canTick(set: Pick<StoredSet, 'reps' | 'durationS'>, kind: ExerciseKind): boolean {
  const n = kind === 'time' ? set.durationS : set.reps;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1;
}

export const doneSetsOf = (e: StoredExercise): StoredSet[] => e.sets.filter((s) => s.done);
export const doneCardsOf = (w: StoredWorkout): StoredCardioCard[] => (w.cardioCards ?? []).filter((c) => c.done);
/** Ticked sets and ticked cardio cards: what is already recorded. */
export const countDone = (w: StoredWorkout): number => w.exercises.reduce((n, e) => n + doneSetsOf(e).length, 0) + doneCardsOf(w).length;
export const countUndone = (w: StoredWorkout): number => w.exercises.reduce((n, e) => n + e.sets.length - doneSetsOf(e).length, 0);

/** No ticked set, nothing to finish: it can only be cancelled. */
export const canFinish = (w: StoredWorkout): boolean => w.phase === 'active' && countDone(w) > 0;

export function lastCompletedAt(w: StoredWorkout): string | null {
  let best: string | null = null;
  for (const e of w.exercises) for (const s of e.sets) if (s.done && s.completedAt && (best === null || s.completedAt > best)) best = s.completedAt;
  for (const c of doneCardsOf(w)) if (c.completedAt && (best === null || c.completedAt > best)) best = c.completedAt;
  return best;
}

/**
 * When the last ticked set is more than 30 minutes old, finishing offers that set's time as the end of the workout
 * (the owner forgot to press "finish"). The owner can change the time; `null` = no offer.
 */
export function suggestedEnd(w: StoredWorkout, now: Date): string | null {
  const last = lastCompletedAt(w);
  if (!last) return null;
  return now.getTime() - new Date(last).getTime() > IDLE_END_MIN * 60_000 ? last : null;
}

export type FinishCheck = { ok: true } | { ok: false; reason: 'nothing_done' | 'not_active' | 'before_start' };

export function checkFinish(w: StoredWorkout, endedAt: Date): FinishCheck {
  if (w.phase !== 'active') return { ok: false, reason: 'not_active' };
  if (countDone(w) === 0) return { ok: false, reason: 'nothing_done' };
  if (endedAt.getTime() < new Date(w.startedAt).getTime()) return { ok: false, reason: 'before_start' };
  return { ok: true };
}

/** The finished workout waits to be sent. Unticked sets stay in the record but are never sent, so never become "done". */
export function finishRecord(w: StoredWorkout, endedAt: Date): StoredWorkout {
  const c = checkFinish(w, endedAt);
  if (!c.ok) throw new Error(`cannot finish: ${c.reason}`);
  // ticked cardio cards become the workout's cardio (the same channel an edit carries); unticked ones are not sent
  const { cardioCards: _cards, ...rest } = w;
  const cardio = [...(w.cardio ?? []), ...cardioPayloadOf(w)];
  return {
    ...rest, ...(cardio.length > 0 ? { cardio } : {}), format: RECORD_FORMAT, phase: 'finished', endedAt: endedAt.toISOString(),
    send: { changeId: newId(), status: 'waiting', code: null, message: null, tries: 0, lastTryAt: null },
  };
}

/** The cardio records of the ticked cards: `started_at` is the tick minus the duration (not before the workout began). Unknown stays null. */
export function cardioPayloadOf(w: StoredWorkout): PayloadCardio[] {
  const begin = new Date(w.startedAt).getTime();
  return doneCardsOf(w).flatMap((c) => {
    if (!c.values || !c.completedAt) return [];
    const done = new Date(c.completedAt).getTime();
    const start = c.values.durationS === null ? done : Math.max(begin, done - c.values.durationS * 1000);
    return [{
      id: c.id, exercise_id: c.exerciseId, type: c.values.type, started_at: new Date(start).toISOString(), duration_s: c.values.durationS,
      distance_m: c.values.distanceM, avg_hr: c.values.avgHr, max_hr: c.values.maxHr, rpe: c.values.rpe, source: 'train', external_key: null, import_id: null,
    }];
  });
}

export const cancelRecord = (w: StoredWorkout, now: Date): StoredWorkout => ({ ...w, phase: 'cancelled', cancelledAt: now.toISOString() });

export const restoreRecord = (w: StoredWorkout): StoredWorkout => ({ ...w, phase: 'active', cancelledAt: null });

/** A cancelled workout with ticked sets stays 7 days (one without any is gone at once). */
export function cancelledExpired(w: StoredWorkout, now: Date): boolean {
  if (w.phase !== 'cancelled') return false;
  if (countDone(w) === 0) return true;
  return !!w.cancelledAt && now.getTime() - new Date(w.cancelledAt).getTime() > CANCEL_KEEP_DAYS * 86_400_000;
}

// ---------------------------------------------------------------- what is sent

export type WorkoutPayload = {
  change_id: string;
  base_revision: number | null;
  workout: {
    id: string; name: string | null; status: 'done'; started_at: string; ended_at: string; routine_id: string | null;
    session_rpe: number | null; note: string | null; source: 'train' | 'hevy'; external_key: string | null; import_id: string | null;
  };
  exercises: {
    id: string; exercise_id: string; position: number; superset_group: number | null; note: string | null; pain: boolean;
    sets: { id: string; position: number; set_type: SetType; weight_kg: number | null; reps: number | null; duration_s: number | null; rpe: number | null; completed_at: string | null }[];
  }[];
  cardio: PayloadCardio[];
};

/** Only ticked sets, and only exercises that have one. Unknown values stay null. */
export function toWorkoutPayload(w: StoredWorkout): WorkoutPayload {
  if (!w.send || !w.endedAt) throw new Error('the workout is not finished');
  const exercises = w.exercises
    .map((e) => ({ e, done: doneSetsOf(e) }))
    .filter((x) => x.done.length > 0)
    .map(({ e, done }, position) => ({
      id: e.id, exercise_id: e.exerciseId, position, superset_group: e.supersetGroup, note: e.note.trim() === '' ? null : e.note, pain: e.pain,
      sets: done.map((s, i) => ({
        id: s.id, position: i, set_type: s.type, weight_kg: s.weight, reps: s.reps, duration_s: s.durationS, rpe: s.rpe, completed_at: s.completedAt,
      })),
    }));
  return {
    change_id: w.send.changeId, base_revision: w.send.baseRevision ?? null,
    workout: {
      id: w.id, name: w.name.trim() === '' ? null : w.name.trim(), status: 'done', started_at: w.startedAt, ended_at: w.endedAt, routine_id: w.routineId,
      session_rpe: w.sessionRpe, note: w.note.trim() === '' ? null : w.note, source: w.source ?? 'train', external_key: w.externalKey ?? null, import_id: w.importId ?? null,
    },
    exercises, cardio: w.cardio ?? [],
  };
}

export type SendVerdict =
  | { kind: 'sent' }
  /** No answer, a server that is busy, a sign-in that ran out, a database not yet updated: try again later, keep everything. */
  | { kind: 'later'; why: 'network' | 'auth' | 'schema' }
  /** The server answered "no": the workout stays on the phone, with the code to show. */
  | { kind: 'rejected'; code: string; message: string | null };

export function verdictOfAnswer(result: string): SendVerdict {
  return result === 'saved' || result === 'duplicate' ? { kind: 'sent' } : { kind: 'rejected', code: result, message: null };
}

export type SendError = { code?: string; message?: string; network?: boolean; status?: number; authLost?: boolean };

/** Codes that can also mean "your sign-in is not valid": the sender then looks whether a valid session is left (`authLost`). */
export const mayBeAuthRefusal = (e: SendError): boolean => e.code === '42501' || e.code === '28000' || e.status === 401;

/** Busy or unreachable server: nothing was refused, the same change is sent again later. */
function isTemporary(e: SendError): boolean {
  const code = e.code ?? '';
  const st = e.status;
  return (
    e.network === true || (typeof st === 'number' && (st >= 500 || st === 408 || st === 429)) || /^PGRST00[0-3]$/.test(code) ||
    /^(08|53|57)/.test(code) || code === '40001' || code === '40P01'
  );
}

/**
 * What a failed send means. Everything temporary or about the sign-in is "later" (the workout stays as it is and is sent
 * again with the same change_id); only a real "no" from the server is "rejected" and shown with its code.
 */
export function verdictOfError(e: SendError): SendVerdict {
  if (e.authLost || /jwt expired/i.test(e.message ?? '') || /^PGRST30[0-3]$/.test(e.code ?? '')) return { kind: 'later', why: 'auth' };
  if (e.code === 'PGRST202') return { kind: 'later', why: 'schema' }; // the function is not in the database yet
  if (isTemporary(e)) return { kind: 'later', why: 'network' };
  return { kind: 'rejected', code: e.code ?? 'ERR', message: e.message ?? null };
}

/** Plain text for copying out a workout the server did not take (one line per set, then the exact data). */
export function recordText(w: StoredWorkout): string {
  const lines = [`${w.name || 'Treniruotė'} · ${w.startedAt}${w.endedAt ? ' – ' + w.endedAt : ''}`];
  w.exercises.forEach((e) => {
    const done = doneSetsOf(e);
    if (done.length === 0) return;
    lines.push(`${e.name ?? e.exerciseId}${e.pain ? ' (skausmas)' : ''}`);
    done.forEach((s, i) => lines.push(`  ${i + 1}. ${s.type} ${s.weight ?? '–'} kg × ${s.reps ?? '–'}${s.durationS !== null ? ` · ${s.durationS} s` : ''} · RPE ${s.rpe ?? '–'}`));
  });
  if (w.send && w.endedAt) lines.push('', JSON.stringify(toWorkoutPayload(w)));
  return lines.join('\n');
}
