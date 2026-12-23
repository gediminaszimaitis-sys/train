/**
 * A finished workout that the server did not take because it already has a different version of the same workout
 * (TR-1.5 PR 3). Pure rules: what the owner sees, and what each of the three choices does to the phone's record.
 *  - keep mine: the same workout is sent again on top of the server's revision (the server's version is kept 30 days on the phone);
 *  - keep theirs: mine is not sent (it is kept 30 days on the phone);
 *  - keep both: mine becomes a SEPARATE workout (new ids, marked "copy after a conflict"), so that day has two workouts.
 * Nothing is deleted without the owner's choice, and a choice never loses the other version.
 */
import type { WorkoutDetail } from './history';
import { newId } from './ids';
import { localDateOf } from './vilnius-time';
import { countDone, doneSetsOf, type StoredWorkout } from './workout-record';

export const REJECTED_KEEP_DAYS = 30;

export type Side = 'mine' | 'server';
export type Summary = { name: string; localDate: string; startedAt: string; sets: number; exercises: number };

export function summaryOfRecord(w: StoredWorkout): Summary {
  return {
    name: w.name.trim(), localDate: localDateOf(w.startedAt), startedAt: w.startedAt,
    sets: countDone(w), exercises: w.exercises.filter((e) => doneSetsOf(e).length > 0).length,
  };
}

export function summaryOfDetail(d: WorkoutDetail): Summary {
  return {
    name: (d.name ?? '').trim(), localDate: d.local_date, startedAt: d.started_at,
    sets: d.exercises.reduce((n, e) => n + e.sets.length, 0), exercises: d.exercises.filter((e) => e.sets.length > 0).length,
  };
}

/** Is the phone's version on the same local day as the server's (both stay, so that day has two workouts)? */
export const sameDay = (a: Summary, b: Summary): boolean => a.localDate === b.localDate;

/** Keep mine: the same workout and the same sets, a new change on top of the server's revision. */
export function keepMineRecord(w: StoredWorkout, serverRevision: number, changeId: string = newId()): StoredWorkout {
  if (!w.send) throw new Error('the workout is not finished');
  return { ...w, send: { ...w.send, changeId, baseRevision: serverRevision, status: 'waiting', code: null, message: null } };
}

/**
 * Keep both: the phone's version becomes a new workout (every id new, so nothing of the server's is touched), named and
 * noted as a copy after a conflict, waiting to be sent as a new workout.
 */
export function keepBothRecord(w: StoredWorkout, marks: { nameSuffix: string; notePrefix: string }, id: () => string = newId): StoredWorkout {
  if (!w.send) throw new Error('the workout is not finished');
  const base = w.name.trim() === '' ? '' : w.name.trim();
  return {
    ...w,
    id: id(), version: 1, writeId: id(),
    name: `${base}${marks.nameSuffix}`.trim(),
    note: w.note.trim() === '' ? marks.notePrefix : `${marks.notePrefix}\n${w.note}`,
    exercises: w.exercises.map((e) => ({ ...e, id: id(), sets: e.sets.map((s) => ({ ...s, id: id() })) })),
    send: { ...w.send, changeId: id(), baseRevision: null, status: 'waiting', code: null, message: null, tries: 0, lastTryAt: null },
  };
}

export type RejectedVersion = {
  key: string;
  workoutId: string;
  side: Side;
  /** When the owner chose (ISO). */
  keptAt: string;
  summary: Summary;
  /** The version as plain text, to read or copy. */
  text: string;
  /** The version itself, so that it can be restored as a copy (older entries only have the text). `mine`: the phone's record. */
  record?: StoredWorkout;
  /** `server`: the server's workout as it was. */
  detail?: WorkoutDetail;
};

/**
 * Restore a version the owner did not keep: it becomes a NEW workout (every id new, no Hevy key, not tied to any import),
 * named and noted as a copy, waiting to be sent as a new workout. Nothing of the original is touched.
 */
export function restoredCopy(w: StoredWorkout, marks: { nameSuffix: string; notePrefix: string }, id: () => string = newId): StoredWorkout {
  const copy = keepBothRecord(w, marks, id);
  return {
    ...copy, source: 'train', externalKey: null, importId: null,
    cardio: (copy.cardio ?? []).map((c) => ({ ...c, id: id(), source: 'train', external_key: null, import_id: null })),
  };
}

export function rejectedExpired(v: Pick<RejectedVersion, 'keptAt'>, now: Date): boolean {
  return now.getTime() - new Date(v.keptAt).getTime() > REJECTED_KEEP_DAYS * 86_400_000;
}

export const expiresOn = (v: Pick<RejectedVersion, 'keptAt'>): string => localDateOf(new Date(new Date(v.keptAt).getTime() + REJECTED_KEEP_DAYS * 86_400_000).toISOString());

/** The server's version as plain text (what "keep mine" replaces). */
export function detailText(d: WorkoutDetail, exerciseName: (id: string) => string): string {
  const lines = [`${d.name ?? 'Treniruotė'} · ${d.started_at}${d.ended_at ? ' – ' + d.ended_at : ''}`];
  for (const e of d.exercises) {
    lines.push(`${exerciseName(e.exercise_id)}${e.pain ? ' (skausmas)' : ''}`);
    e.sets.forEach((s, i) => lines.push(`  ${i + 1}. ${s.set_type} ${s.weight_kg ?? '–'} kg × ${s.reps ?? '–'}${s.duration_s !== null ? ` · ${s.duration_s} s` : ''} · RPE ${s.rpe ?? '–'}`));
  }
  if (d.note) lines.push('', d.note);
  return lines.join('\n');
}
