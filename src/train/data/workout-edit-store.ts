import type { WorkoutDetail } from '../domain/history';
import { draftFromDetail, draftFromUnsent, finalizeEdit, isUnchanged, validateEdit, type DraftProblem, type EditProblem, type ExerciseMeta } from '../domain/workout-edit-flow';
import type { StoredWorkout } from '../domain/workout-record';
import type { WorkoutRepo } from './workout-store';

/**
 * Opening, saving and dropping the edit of a finished workout. The draft lives in its own place on the phone (`e.<user>.<id>`,
 * a second repo with the same rules), so the workout in progress and the list of unsent workouts never see it.
 */
export type OpenOutcome =
  | { kind: 'ok'; draft: StoredWorkout; resumed: boolean }
  /** The workout has to be read from the server first, and that did not work. */
  | { kind: 'offline' }
  | { kind: 'gone' }
  /** Something in it cannot be edited yet (an exercise that is not a strength / time exercise, or one unknown here). */
  | { kind: 'blocked'; problems: DraftProblem[] }
  /** The server refused this workout as "changed on another device": the conflict screen comes first. */
  | { kind: 'conflict' }
  | { kind: 'storage' };

type OpenArgs = {
  workouts: WorkoutRepo;
  drafts: WorkoutRepo;
  userId: string;
  workoutId: string;
  /** Reads the workout from the server (fresh, never the phone's copy); throws when there is no connection. */
  load: () => Promise<WorkoutDetail | null>;
  meta: (exerciseId: string) => ExerciseMeta | undefined;
};

/**
 * The first write of the draft was refused because a draft of this workout is already there: the screen asked twice (its effect ran again while
 * the first call was still reading the server), and the other call won. That is not a storage failure: the draft that is there is the one to open.
 * Only when no draft can be read after all is it the storage.
 */
async function existingDraft(a: OpenArgs): Promise<OpenOutcome> {
  const there = await a.drafts.get(a.workoutId);
  return there ? { kind: 'ok', draft: there, resumed: true } : { kind: 'storage' };
}

export async function openEdit(a: OpenArgs): Promise<OpenOutcome> {
  try {
    const waiting = await a.workouts.get(a.workoutId);
    const draft = await a.drafts.get(a.workoutId);
    if (waiting && waiting.phase === 'finished' && waiting.send?.status === 'rejected' && waiting.send.code === 'conflict') return { kind: 'conflict' };

    if (draft) {
      // A draft of a workout that was still waiting on the phone, and has been sent since: it builds on the server now.
      if (draft.edit?.mode === 'unsent' && !(waiting && waiting.phase === 'finished')) {
        const d = await a.load().catch(() => 'offline' as const);
        if (d === 'offline') return { kind: 'offline' };
        if (d === null) return { kind: 'gone' };
        const w = await a.drafts.write({ ...draft, edit: { ...draft.edit, mode: 'server', baseRevision: d.revision } }, draft.version);
        return { kind: 'ok', draft: w.ok ? w.record : draft, resumed: true };
      }
      return { kind: 'ok', draft, resumed: true };
    }

    if (waiting && waiting.phase === 'finished') {
      const made = await a.drafts.create(draftFromUnsent(waiting));
      return made.ok ? { kind: 'ok', draft: made.record, resumed: false } : await existingDraft(a);
    }

    let detail: WorkoutDetail | null;
    try {
      detail = await a.load();
    } catch {
      return { kind: 'offline' };
    }
    if (!detail) return { kind: 'gone' };
    const built = draftFromDetail(detail, a.userId, a.meta);
    if (!built.ok) return { kind: 'blocked', problems: built.problems };
    const made = await a.drafts.create(built.draft);
    return made.ok ? { kind: 'ok', draft: made.record, resumed: false } : await existingDraft(a);
  } catch {
    return { kind: 'storage' };
  }
}

export type SaveOutcome =
  | { ok: true; unchanged: boolean }
  | { ok: false; reason: 'invalid'; problems: EditProblem[] }
  /** The workout was waiting on the phone and has been sent meanwhile: the draft stays, and builds on the server when it is opened again. */
  | { ok: false; reason: 'sent_meanwhile' }
  | { ok: false; reason: 'stale' };

/**
 * Turns the draft into the record that waits to be sent. Only when the phone has it is the draft removed. If the same
 * workout is still waiting (never sent), it is REPLACED, never a second record. Nothing is sent from here.
 */
export async function saveEdit(workouts: WorkoutRepo, drafts: WorkoutRepo, draft: StoredWorkout): Promise<SaveOutcome> {
  const problems = validateEdit(draft);
  if (problems.length > 0) return { ok: false, reason: 'invalid', problems };
  if (isUnchanged(draft)) {
    await discardEdit(drafts, draft.id);
    return { ok: true, unchanged: true };
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await workouts.get(draft.id);
    if (existing && existing.phase !== 'finished') return { ok: false, reason: 'stale' };
    if (!existing && draft.edit?.mode === 'unsent') return { ok: false, reason: 'sent_meanwhile' };
    const final = finalizeEdit(draft, existing);
    const r = existing ? await workouts.write(final, existing.version) : await workouts.create(final);
    if (r.ok) {
      await discardEdit(drafts, draft.id);
      return { ok: true, unchanged: false };
    }
  }
  return { ok: false, reason: 'stale' };
}

export async function discardEdit(drafts: WorkoutRepo, id: string): Promise<void> {
  const cur = await drafts.get(id);
  if (cur) await drafts.remove(id, cur.version);
}
