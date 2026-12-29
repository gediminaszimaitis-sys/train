/**
 * Saving a draft that has a revision (routines, exercise settings). One rule for both, written once:
 *  - a send whose answer was lost is sent again exactly as it was (same change_id), so the server says "duplicate"
 *    and the change is not counted twice, and it is not a conflict with itself;
 *  - changes made to the draft after that are sent next, on top of the revision the server answered;
 *  - a real conflict (someone else changed it) is never written over silently.
 */
export type SaveResult = { result: 'saved' | 'duplicate' | 'conflict' | 'archived' | 'not_found' | 'stale'; revision: number | null; last_change_id: string | null };

/** How an editor closed: written on the phone (`replaced`: it took the place of one not sent yet), `reread` (the server may have changed: read the list again), or nothing changed. */
export type CloseOutcome = 'saved' | 'replaced' | 'reread' | 'none';

type Revisioned<P> = { baseRevision: number | null; changeId: string; pending: P | null };

export type SaveOutcome<D, E = unknown> =
  | { kind: 'saved'; draft: D; revision: number | null }
  /** Someone else changed it. `draft` keeps the owner's version untouched. */
  | { kind: 'conflict'; draft: D }
  | { kind: 'archived'; draft: D }
  | { kind: 'not_found'; draft: D }
  /** No answer: it is not known whether the server wrote it. `draft.pending` is what to send again. */
  | { kind: 'unsure'; draft: D }
  | { kind: 'failed'; draft: D; error: E };

export async function runSave<P, D extends Revisioned<P>>(
  d: D,
  send: (p: P) => Promise<SaveResult>,
  toPayload: (d: D) => P,
  sameContent: (a: P, b: P) => boolean,
  newChangeId: () => string,
  isNetworkError: (e: unknown) => boolean,
): Promise<SaveOutcome<D>> {
  let cur = d;
  let inflight: P | null = null;
  const stop = (r: SaveResult): SaveOutcome<D> | null =>
    r.result === 'conflict' ? { kind: 'conflict', draft: { ...cur, pending: null } }
    : r.result === 'archived' ? { kind: 'archived', draft: { ...cur, pending: null } }
    : r.result === 'not_found' ? { kind: 'not_found', draft: { ...cur, pending: null } }
    : null;
  try {
    if (cur.pending) {
      inflight = cur.pending;
      const r = await send(inflight);
      const s = stop(r);
      if (s) return s;
      const sent = inflight;
      cur = { ...cur, pending: null, baseRevision: r.revision, changeId: newChangeId() };
      if (sameContent(sent, toPayload(cur))) return { kind: 'saved', draft: cur, revision: r.revision };
    }
    inflight = toPayload(cur);
    const r = await send(inflight);
    const s = stop(r);
    if (s) return s;
    return { kind: 'saved', draft: { ...cur, pending: null, baseRevision: r.revision, changeId: newChangeId() }, revision: r.revision };
  } catch (error) {
    if (isNetworkError(error)) return { kind: 'unsure', draft: { ...cur, pending: inflight } };
    return { kind: 'failed', draft: cur, error };
  }
}

/**
 * The line shown after "Išsaugoti" on the routines and settings screens, from what is true NOW (not from the moment of saving):
 *  - something of this screen still waits and there is no connection: it will be sent when the connection returns;
 *  - it waits and there is a connection: it is being sent;
 *  - nothing waits and nothing needs the owner: the server has it;
 *  - a conflict or a refusal waits for the owner: no claim here (the card above says it), so `null`.
 */
export type SavedNotice = 'offline' | 'sending' | 'sent';
export function savedNotice(s: { waiting: number; needsOwner: number; online: boolean }): SavedNotice | null {
  if (s.needsOwner > 0) return null;
  if (s.waiting > 0) return s.online ? 'sending' : 'offline';
  return 'sent';
}
