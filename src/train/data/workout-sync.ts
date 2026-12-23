import { newId } from '../domain/ids';
import type { SaveResult } from '../domain/save-flow';
import { usedNewExercises } from '../domain/workout-edit';
import { toWorkoutPayload, verdictOfAnswer, verdictOfError, type NewExercise, type SendVerdict, type StoredWorkout, type WorkoutPayload } from '../domain/workout-record';
import type { WorkoutRepo } from './workout-store';

/** Sends one finished workout to the server: the function that talks to the database (the only thing a test replaces). */
/** `exercises`: the owner's own exercises this workout uses; they are put on the server first. */
export type SendFn = (payload: WorkoutPayload, exercises: readonly NewExercise[]) => Promise<SaveResult>;

export type SendOutcome = 'sent' | 'later' | 'rejected' | 'skipped';
export type Attempt = { id: string; outcome: SendOutcome; why?: 'network' | 'auth' | 'schema'; code?: string };

/**
 * One try for one workout. Only the server's own "saved" / "duplicate" removes the workout from the phone. If the answer
 * is lost, the next try sends the SAME change_id, and the server says "duplicate". A "no" from the server (conflict,
 * deleted, a data error) is written on the record and the workout stays on the phone: it is never deleted quietly.
 */
export async function sendOne(repo: WorkoutRepo, rec: StoredWorkout, send: SendFn, now: () => Date = () => new Date()): Promise<Attempt> {
  if (rec.phase !== 'finished' || !rec.send || rec.send.status !== 'waiting') return { id: rec.id, outcome: 'skipped' };
  let cur: StoredWorkout = rec;
  // Written BEFORE the send: whatever happens to the answer, the phone knows this change_id may be on the server.
  const remember = async (): Promise<boolean> => {
    const ids = cur.send?.sentIds ?? [];
    if (!cur.send || ids.includes(cur.send.changeId)) return true;
    const w = await repo.write({ ...cur, send: { ...cur.send, sentIds: [...ids, cur.send.changeId] } }, cur.version);
    if (!w.ok) return false; // another window changed the record: the next try reads it again
    cur = w.record;
    return true;
  };
  if (!(await remember())) return { id: rec.id, outcome: 'later', why: 'network' };

  let rebased = false;
  for (;;) {
    let verdict: SendVerdict;
    let answer: SaveResult | null = null;
    try {
      answer = await send(toWorkoutPayload(cur), usedNewExercises(cur));
      verdict = verdictOfAnswer(answer.result);
    } catch (e) {
      verdict = verdictOfError(e as { code?: string; message?: string; network?: boolean });
    }
    // The server's last change is one this phone sent itself (the answer was lost, then the workout was edited and sent
    // again with a new change_id): that is not another device. Build on the server's revision and send again, without asking.
    if (!rebased && answer?.result === 'conflict' && answer.revision !== null && answer.last_change_id !== null && cur.send && (cur.send.sentIds ?? []).includes(answer.last_change_id)) {
      rebased = true;
      const changeId = newId();
      const w = await repo.write({ ...cur, send: { ...cur.send, baseRevision: answer.revision, changeId, sentIds: [...(cur.send.sentIds ?? []), changeId] } }, cur.version);
      if (!w.ok) return { id: rec.id, outcome: 'later', why: 'network' };
      cur = w.record;
      continue;
    }
    if (verdict.kind === 'sent') {
      if (answer && typeof answer.revision === 'number') await repo.rememberRevision(cur.id, answer.revision).catch(() => undefined);
      await repo.remove(cur.id, cur.version);
      return { id: rec.id, outcome: 'sent' };
    }
    if (verdict.kind === 'rejected' && cur.send) {
      const r = await repo.write(
        { ...cur, send: { ...cur.send, status: 'rejected', code: verdict.code, message: verdict.message, tries: cur.send.tries + 1, lastTryAt: now().toISOString() } },
        cur.version,
      );
      void r; // if another window changed the record in the meantime, the next try reads it again
      return { id: rec.id, outcome: 'rejected', code: verdict.code };
    }
    return { id: rec.id, outcome: 'later', why: verdict.kind === 'later' ? verdict.why : 'network' };
  }
}

const chains = new Map<string, Promise<unknown>>();

/**
 * All waiting workouts, ONE AT A TIME, oldest first. One that fails (no connection, a "no") does not stop the others.
 * Two calls in the same window run one after the other, never together.
 */
export function sendAll(repo: WorkoutRepo, userId: string, send: SendFn, now: () => Date = () => new Date()): Promise<Attempt[]> {
  const run = async (): Promise<Attempt[]> => {
    const out: Attempt[] = [];
    for (const rec of await repo.unsent()) {
      try {
        out.push(await sendOne(repo, rec, send, now));
      } catch {
        out.push({ id: rec.id, outcome: 'later', why: 'network' }); // the phone's own storage failed: it stays as it is
      }
    }
    return out;
  };
  const prev = chains.get(userId) ?? Promise.resolve();
  const next = prev.then(run, run);
  chains.set(userId, next.catch(() => undefined));
  return next;
}

/** After "Bandyti dar kartą": a workout the server did not take is sent again, the same data and the same change_id. */
export async function retryRejected(repo: WorkoutRepo, rec: StoredWorkout): Promise<boolean> {
  if (rec.phase !== 'finished' || !rec.send || rec.send.status !== 'rejected') return false;
  return (await repo.write({ ...rec, send: { ...rec.send, status: 'waiting' } }, rec.version)).ok;
}
