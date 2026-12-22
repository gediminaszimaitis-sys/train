import { formatVilniusDateTime, type WorkoutDetail } from './history';
import type { SetType } from './metrics';
import { newId } from './ids';
import { isSetExercise, kindOf } from './workout-edit';
import { vilniusToUtc } from './vilnius-time';
import {
  canTick, countDone, doneSetsOf, type EditInfo, type PayloadCardio, type StoredExercise, type StoredSet, type StoredWorkout,
} from './workout-record';

/**
 * Changing a finished workout (L9). The owner changes a DRAFT (`phase: 'editing'`, kept on the phone apart from the
 * workout in progress); "Save" turns it into a finished record that waits to be sent like any other, built on the server's
 * revision (`send.baseRevision`) with a new change_id. If the workout is still waiting on this phone (never sent), the
 * draft REPLACES that record: there is never a second record for one workout.
 */

/** What an exercise is, by id (from the exercise list). */
export type ExerciseMeta = { name: string; kind: string; loadKind: string };

export type DraftProblem = { code: 'unknown_exercise' | 'not_a_set_exercise'; exerciseId: string };

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** The content that gets sent, as text: two drafts with the same text change nothing. */
export function contentSignature(w: StoredWorkout): string {
  return JSON.stringify({
    n: w.name.trim(), s: w.startedAt, e: w.endedAt, r: w.routineId, p: w.sessionRpe, t: w.note.trim(),
    x: w.exercises.map((e) => ({ i: e.id, k: e.exerciseId, g: e.supersetGroup, n: e.note.trim(), p: e.pain, s: doneSetsOf(e).map((s) => [s.id, s.type, s.weight, s.reps, s.durationS, s.rpe, s.completedAt]) })).filter((e) => e.s.length > 0),
    c: (w.cardio ?? []).map((c) => c.id),
  });
}

/** A workout read from the server, as a draft. `null` + problems: something in it cannot be edited here yet, so nothing is started. */
export function draftFromDetail(
  d: WorkoutDetail, userId: string, meta: (exerciseId: string) => ExerciseMeta | undefined,
): { ok: true; draft: StoredWorkout } | { ok: false; problems: DraftProblem[] } {
  const problems: DraftProblem[] = [];
  const exercises: StoredExercise[] = [];
  for (const e of d.exercises) {
    const m = meta(e.exercise_id);
    if (!m) {
      problems.push({ code: 'unknown_exercise', exerciseId: e.exercise_id });
      continue;
    }
    if (!isSetExercise(m.kind)) {
      problems.push({ code: 'not_a_set_exercise', exerciseId: e.exercise_id });
      continue;
    }
    exercises.push({
      id: e.id, exerciseId: e.exercise_id, kind: kindOf(m.kind), loadKind: m.loadKind, name: m.name, supersetGroup: e.superset_group,
      note: e.note ?? '', pain: e.pain,
      sets: e.sets.map((s): StoredSet => ({
        id: s.id, type: s.set_type as SetType, weight: num(s.weight_kg), reps: num(s.reps), durationS: num(s.duration_s), rpe: num(s.rpe),
        done: true, completedAt: s.completed_at ?? null,
      })),
    });
  }
  if (problems.length > 0) return { ok: false, problems };
  const cardio: PayloadCardio[] = d.cardio.map((c) => ({
    id: c.id, exercise_id: c.exercise_id, type: c.type, started_at: c.started_at, duration_s: c.duration_s, distance_m: c.distance_m,
    avg_hr: c.avg_hr, max_hr: c.max_hr, rpe: c.rpe, ...(c.source ? { source: c.source } : {}), external_key: c.external_key ?? null, import_id: c.import_id ?? null,
  }));
  const draft: StoredWorkout = {
    format: 1, version: 1, writeId: newId(), id: d.id, userId, name: d.name ?? '', routineId: d.routine_id ?? null,
    startedAt: d.started_at, endedAt: d.ended_at ?? d.started_at, phase: 'editing', sessionRpe: num(d.session_rpe), note: d.note ?? '',
    exercises, cardio, source: d.source === 'hevy' ? 'hevy' : 'train', externalKey: d.external_key ?? null, importId: d.import_id ?? null,
    send: null, cancelledAt: null, savedAt: new Date().toISOString(),
  };
  const edit: EditInfo = { mode: 'server', baseRevision: d.revision, sig: contentSignature(draft) };
  return { ok: true, draft: { ...draft, edit } };
}

/**
 * A finished workout that is still waiting on this phone, as a draft. Sets that were never ticked are not part of it (they were
 * never going to be sent), so they are left out.
 */
export function draftFromUnsent(rec: StoredWorkout): StoredWorkout {
  const exercises = rec.exercises
    .map((e) => ({ ...e, sets: doneSetsOf(e) }))
    .filter((e) => e.sets.length > 0);
  const base: StoredWorkout = { ...rec, exercises, phase: 'editing', send: null, edit: undefined };
  return { ...base, edit: { mode: 'unsent', baseRevision: rec.send?.baseRevision ?? null, sig: contentSignature(base) } };
}

export type EditProblem =
  | { code: 'no_sets' }
  | { code: 'end_before_start' }
  | { code: 'set_needs_number'; exerciseId: string; setId: string };

/** What must be right before "Save". Sets that were added and never ticked are not counted (they are not saved). */
export function validateEdit(w: StoredWorkout): EditProblem[] {
  const out: EditProblem[] = [];
  if (countDone(w) === 0) out.push({ code: 'no_sets' });
  if (!w.endedAt || Date.parse(w.endedAt) < Date.parse(w.startedAt) || Number.isNaN(Date.parse(w.startedAt)) || Number.isNaN(Date.parse(w.endedAt))) out.push({ code: 'end_before_start' });
  for (const e of w.exercises) for (const s of doneSetsOf(e)) if (!canTick(s, e.kind)) out.push({ code: 'set_needs_number', exerciseId: e.exerciseId, setId: s.id });
  return out;
}

export const isUnchanged = (draft: StoredWorkout): boolean => !!draft.edit && contentSignature(draft) === draft.edit.sig;

/** Sets that were added and not ticked: they are not saved. */
export const unticked = (w: StoredWorkout): number => w.exercises.reduce((n, e) => n + e.sets.length - doneSetsOf(e).length, 0);

/**
 * The record that waits to be sent. `existing`: the same workout still waiting on this phone (the draft takes its place:
 * same id, its tried change_ids are kept, it builds on the revision it built on). A new change_id is made every time,
 * because the content is new; the old one may be on the server already, and the server then answers "duplicate" and
 * the change would be lost.
 */
export function finalizeEdit(draft: StoredWorkout, existing: StoredWorkout | null, changeId: string = newId(), now: Date = new Date()): StoredWorkout {
  const exercises = draft.exercises.map((e) => ({ ...e, sets: doneSetsOf(e) })).filter((e) => e.sets.length > 0);
  const baseRevision = existing ? existing.send?.baseRevision ?? null : draft.edit?.baseRevision ?? null;
  return {
    ...draft, exercises, phase: 'finished', edit: undefined, cancelledAt: null, savedAt: now.toISOString(),
    send: { changeId, baseRevision, sentIds: existing?.send?.sentIds ?? [], status: 'waiting', code: null, message: null, tries: 0, lastTryAt: null },
  };
}

// ---------------------------------------------------------------- date and time typed by the owner (Vilnius time)

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{1,2}):(\d{2})$/;

function validDate(y: number, mo: number, d: number): boolean {
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
export function nextDay(date: string): string {
  const m = DATE.exec(date)!;
  const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** "2026-12-22" + "18:05" in Vilnius time as a UTC instant; `null` when the text is not a real date and time. */
export function localToUtcIso(date: string, time: string): string | null {
  const d = DATE.exec(date.trim());
  const t = TIME.exec(time.trim());
  if (!d || !t) return null;
  const [y, mo, day, h, mi] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])];
  if (y < 2000 || y > 2100 || !validDate(y, mo, day) || h > 23 || mi > 59) return null;
  return vilniusToUtc(y, mo, day, h, mi).utc;
}

export type TimesInput = { date: string; start: string; end: string };
export type Times = { startedAt: string; endedAt: string; nextDay: boolean };

/** The date and times as text, in Vilnius time, from the stored instants. */
export function timesToText(startedAt: string, endedAt: string): TimesInput {
  const s = formatVilniusDateTime(startedAt);
  return { date: s.slice(0, 10), start: s.slice(11), end: formatVilniusDateTime(endedAt).slice(11) };
}

/**
 * The typed date, start and end as instants. The end is on the same day, or the next one when it is earlier than the start
 * (a workout over midnight). A time the owner did not touch keeps its exact stored instant (with its seconds).
 */
export function timesFromText(input: TimesInput, current: { startedAt: string; endedAt: string }): Times | null {
  const cur = timesToText(current.startedAt, current.endedAt);
  const startedAt = input.date.trim() === cur.date && input.start.trim() === cur.start ? current.startedAt : localToUtcIso(input.date, input.start);
  if (!startedAt) return null;
  const startMin = TIME.exec(input.start.trim());
  const endMin = TIME.exec(input.end.trim());
  if (!startMin || !endMin) return null;
  const next = Number(endMin[1]) * 60 + Number(endMin[2]) < Number(startMin[1]) * 60 + Number(startMin[2]);
  const endDate = next ? nextDay(input.date.trim()) : input.date.trim();
  const sameEnd = input.date.trim() === cur.date && input.end.trim() === cur.end && formatVilniusDateTime(current.endedAt).slice(0, 10) === endDate;
  const endedAt = sameEnd ? current.endedAt : localToUtcIso(endDate, input.end);
  if (!endedAt) return null;
  return { startedAt, endedAt, nextDay: next };
}
