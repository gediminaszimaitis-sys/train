/**
 * The queue of changes to routines and exercise settings (TR-1.5). Pure: no React, no storage, no Supabase.
 *
 * A change is written on the phone first, then sent. One chain per routine (`r:<id>`, edits and archive / restore) and per
 * exercise's settings (`s:<exercise id>`); a chain is sent in order, one entry at a time.
 *
 * Editing is never locked (SPRENDIMAI, TR-1.5):
 *  - a newer change of the same kind replaces one that was NOT sent yet (it never reached the server, so nothing is lost);
 *  - if the older one was already sent and its answer did not come, the newer one goes after it, on top of the revision
 *    the older one will make (`base_revision` chain), and the older one is first sent again with the SAME change_id;
 *  - the phone's own send is never a conflict: if the server says "conflict" and the revision was made by one of our own
 *    unconfirmed changes, that change is confirmed and the next one is sent on top of it, without asking the owner.
 * A real conflict (someone else changed it) keeps the owner's version in the queue until the owner chooses.
 */
import type { CardioRecord } from './cardio';
import type { SettingsPayload, SettingsRow } from './exercise-settings';
import type { Routine, SavePayload } from './routines';
import type { SaveResult } from './save-flow';
import type { SuggestionRecord } from './suggestion-flow';

export type EntryKind = 'routine' | 'archive' | 'settings' | 'wdelete' | 'cdelete' | 'cardio' | 'suggest' | 'decide';
export type EntryState =
  /** Not sent yet: the server has never seen it. */
  | 'unsent'
  /** A send was started and its answer was not received (or not stored): sent again as it is. */
  | 'sent'
  /** Someone else changed it: the owner chooses. */
  | 'conflict'
  /** The server refused it (archived, missing, or an error that sending again will not cure). */
  | 'failed';

export type ArchivePayload = { id: string; change_id: string; base_revision: number; archived: boolean };
/** Delete (`deleted: true`) or restore a finished workout (`wdelete`) or a cardio record (`cdelete`). */
export type DeletePayload = { id: string; change_id: string; base_revision: number; deleted: boolean };
/** Cardio on its own, new or changed (`train_save_cardio`). */
export type CardioPayload = { change_id: string; base_revision: number | null; cardio: CardioRecord };
/** A new weight suggestion (`train_save_suggestion`), written when the owner decides about it. */
export type SuggestPayload = { change_id: string; base_revision: null; suggestion: SuggestionRecord };
/** The owner's decision about a suggestion (`train_decide_suggestion`). `final_*` only with `edit`. */
export type DecidePayload = { id: string; change_id: string; base_revision: number; decision: 'accept' | 'edit' | 'reject'; final_weight_kg?: number | null; final_reps?: number[] };
export type Payload = SavePayload | SettingsPayload | ArchivePayload | DeletePayload | CardioPayload | SuggestPayload | DecidePayload;

export const isSuggestionKind = (k: EntryKind): boolean => k === 'suggest' || k === 'decide';

export type Entry = {
  /** The change_id of the payload. */
  id: string;
  kind: EntryKind;
  chain: string;
  /** For showing: the routine's or the exercise's id. */
  target: string;
  /** For showing a delete or restore while it waits (name and date): the list it came from may not have the record any more. */
  label?: string;
  state: EntryState;
  payload: Payload;
  createdAt: string;
  /** conflict: the revision the server has now (null: it has no such record). failed: why. */
  serverRevision?: number | null;
  reason?: 'archived' | 'gone' | 'error';
  errorCode?: string | null;
};

export type QueueDoc = {
  format: 1;
  entries: Entry[];
  /** The newest revision this phone has seen from the server's answers, per chain: a stale list never makes a wrong base. */
  known: Record<string, number>;
};

export const emptyQueue = (): QueueDoc => ({ format: 1, entries: [], known: {} });

export const routineChain = (routineId: string): string => `r:${routineId}`;
export const settingsChain = (exerciseId: string): string => `s:${exerciseId}`;
export const workoutChain = (workoutId: string): string => `w:${workoutId}`;
export const cardioChain = (cardioId: string): string => `c:${cardioId}`;
/** One chain per suggestion: first it is written (`suggest`), then the owner's decision (`decide`) follows it. */
export const suggestionChain = (suggestionId: string): string => `g:${suggestionId}`;

export const isDeleteKind = (k: EntryKind): boolean => k === 'wdelete' || k === 'cdelete';

export const baseOf = (e: Entry): number | null => {
  const p = e.payload as { base_revision: number | null };
  return p.base_revision;
};
export const changeIdOf = (e: Entry): string => (e.payload as { change_id: string }).change_id;

const withBase = (e: Entry, base: number | null, changeId: string = changeIdOf(e)): Entry => ({
  ...e, id: changeId, payload: { ...e.payload, base_revision: base, change_id: changeId } as Payload,
});

export const chainOf = (entries: Entry[], chain: string): Entry[] => entries.filter((e) => e.chain === chain);

/** The revision a change made now has to be based on: the one the server has, after everything already waiting in the chain. */
export function baseForNew(q: QueueDoc, chain: string, serverRevision: number | null, replacing: boolean): number | null {
  const waiting = chainOf(q.entries, chain);
  const known = q.known[chain];
  const server = serverRevision === null ? (known ?? null) : Math.max(serverRevision, known ?? 0);
  if (waiting.length === 0) return server;
  const last = waiting[waiting.length - 1];
  const b = baseOf(last);
  if (replacing) return b;
  return b === null ? 1 : b + 1;
}

/** Would a new change of this kind replace the last waiting one? Only an unsent (or refused) one of the same kind. */
export function replacesLast(q: QueueDoc, chain: string, kind: EntryKind): boolean {
  const waiting = chainOf(q.entries, chain);
  const last = waiting[waiting.length - 1];
  return !!last && last.kind === kind && kind !== 'archive' && !isDeleteKind(kind) && !isSuggestionKind(kind) && (last.state === 'unsent' || last.state === 'failed');
}

/** A chain whose last change is waiting for the owner's choice: new changes to it are not taken (the choice comes first). */
export const inConflict = (q: QueueDoc, chain: string): boolean => chainOf(q.entries, chain).some((e) => e.state === 'conflict');

/**
 * Adds a change. `make` builds the payload for the base revision the queue works out. Returns the new queue and whether
 * an unsent change was replaced. A chain in conflict takes nothing (returns the queue as it is, `taken: false`).
 */
export function enqueue(
  q: QueueDoc, input: { kind: EntryKind; chain: string; target: string; label?: string; serverRevision: number | null; createdAt: string; newId: () => string;
    make: (base: number | null, changeId: string) => Payload },
): { queue: QueueDoc; taken: boolean; replaced: boolean } {
  if (inConflict(q, input.chain)) return { queue: q, taken: false, replaced: false };
  const replacing = replacesLast(q, input.chain, input.kind);
  const base = baseForNew(q, input.chain, input.serverRevision, replacing);
  const changeId = input.newId();
  const entry: Entry = { id: changeId, kind: input.kind, chain: input.chain, target: input.target, ...(input.label ? { label: input.label } : {}), state: 'unsent', payload: input.make(base, changeId), createdAt: input.createdAt };
  if (!replacing) return { queue: { ...q, entries: [...q.entries, entry] }, taken: true, replaced: false };
  const last = lastIndex(q.entries, input.chain);
  const entries = q.entries.slice();
  entries[last] = entry;
  return { queue: { ...q, entries }, taken: true, replaced: true };
}

const lastIndex = (entries: Entry[], chain: string): number => {
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i].chain === chain) return i;
  return -1;
};

/** The entry to send now in each chain: the first one that is waiting to be sent. A chain with a conflict or a refusal stops there. */
export function sendable(q: QueueDoc): Entry[] {
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const e of q.entries) {
    if (seen.has(e.chain)) continue;
    seen.add(e.chain);
    if (e.state === 'unsent' || e.state === 'sent') out.push(e);
  }
  return out;
}

/** Marks the start of a send, so a send whose answer is lost is known to have been tried. */
export const markSent = (q: QueueDoc, id: string): QueueDoc => ({ ...q, entries: q.entries.map((e) => (e.id === id && e.state === 'unsent' ? { ...e, state: 'sent' as const } : e)) });

const without = (entries: Entry[], id: string): Entry[] => entries.filter((e) => e.id !== id);

/** The next entry of a chain starts from the revision the server has now (its change_id stays: it was never sent before). */
function rebaseNext(q: QueueDoc, chain: string, afterId: string, revision: number | null): QueueDoc {
  let after = false;
  let done = false;
  const entries = q.entries.map((e) => {
    if (e.id === afterId) after = true;
    if (after && !done && e.chain === chain && e.id !== afterId) {
      done = true;
      return withBase(e, revision);
    }
    return e;
  });
  return { ...q, entries };
}

export type Applied = { queue: QueueDoc; outcome: 'saved' | 'own-conflict' | 'conflict' | 'failed'; changed: boolean };

/** What the server answered to the entry `id`. */
export function applyAnswer(q: QueueDoc, id: string, r: SaveResult, newId: () => string): Applied {
  const entry = q.entries.find((e) => e.id === id);
  if (!entry) return { queue: q, outcome: 'saved', changed: false };
  const known = (rev: number | null) => (rev === null ? q.known : { ...q.known, [entry.chain]: Math.max(rev, q.known[entry.chain] ?? 0) });

  if (r.result === 'saved' || r.result === 'duplicate') {
    const next = rebaseNext({ ...q, known: known(r.revision) }, entry.chain, id, r.revision);
    return { queue: { ...next, entries: without(next.entries, id) }, outcome: 'saved', changed: true };
  }

  if (r.result === 'conflict') {
    // Our own earlier change made that revision (its answer was lost): confirm it, and send this one on top of it.
    const own = q.entries.find((e) => e.chain === entry.chain && e.state === 'sent' && changeIdOf(e) === r.last_change_id && baseOf(e) !== null && r.revision === (baseOf(e) as number) + 1);
    if (own) {
      const confirmed = { ...q, known: known(r.revision), entries: without(q.entries, own.id) };
      if (own.id === entry.id) return { queue: confirmed, outcome: 'own-conflict', changed: true };
      const entries = confirmed.entries.map((e) => (e.id === entry.id ? withBase(e, r.revision, newId()) : e));
      return { queue: { ...confirmed, entries }, outcome: 'own-conflict', changed: true };
    }
    const entries = q.entries.map((e) => (e.id === id ? { ...e, state: 'conflict' as const, serverRevision: r.revision } : e));
    return { queue: { ...q, entries }, outcome: 'conflict', changed: true };
  }

  const reason = r.result === 'archived' ? 'archived' : 'gone';
  const entries = q.entries.map((e) => (e.id === id ? { ...e, state: 'failed' as const, reason: reason as 'archived' | 'gone' } : e));
  return { queue: { ...q, entries }, outcome: 'failed', changed: true };
}

/** The server refused with an error that sending again will not cure. */
export const markFailed = (q: QueueDoc, id: string, code: string | null): QueueDoc => ({
  ...q, entries: q.entries.map((e) => (e.id === id ? { ...e, state: 'failed' as const, reason: 'error' as const, errorCode: code } : e)),
});

/** A failed entry is tried again (same change_id: it was never written). */
export const retryFailed = (q: QueueDoc, id: string): QueueDoc => ({
  ...q, entries: q.entries.map((e) => (e.id === id && e.state === 'failed' ? { ...e, state: 'unsent' as const, reason: undefined, errorCode: undefined } : e)),
});

/** The owner keeps their version in a conflict: it goes on top of what the server has now, as a new change. */
export function keepMine(q: QueueDoc, id: string, newId: () => string): QueueDoc {
  const entry = q.entries.find((e) => e.id === id && e.state === 'conflict');
  if (!entry) return q;
  const rev = entry.serverRevision ?? null;
  if (rev === null) return q; // the server has no such record: only "keep theirs" (drop) or a new routine is possible
  const fresh = { ...withBase(entry, rev, newId()), state: 'unsent' as const, serverRevision: undefined };
  const known = { ...q.known, [entry.chain]: Math.max(rev, q.known[entry.chain] ?? 0) };
  const entries = q.entries.map((e) => (e.id === id ? fresh : e));
  return { ...q, known, entries: rebaseChainAfter({ ...q, entries }, entry.chain, fresh.id, rev + 1) };
}

/** Entries waiting behind a changed one follow its revision. */
function rebaseChainAfter(q: QueueDoc, chain: string, afterId: string, base: number): QueueDoc['entries'] {
  let after = false;
  let b = base;
  return q.entries.map((e) => {
    if (e.id === afterId) after = true;
    else if (after && e.chain === chain && (e.state === 'unsent' || e.state === 'failed')) {
      const moved = withBase(e, b);
      b += 1;
      return moved;
    }
    return e;
  });
}

/** The owner keeps the server's version: their waiting changes to it are dropped (the whole chain). */
export const dropChain = (q: QueueDoc, chain: string): QueueDoc => ({ ...q, entries: q.entries.filter((e) => e.chain !== chain) });

export const dropEntry = (q: QueueDoc, id: string): QueueDoc => {
  const entry = q.entries.find((e) => e.id === id);
  return entry ? dropChain(q, entry.chain) : q;
};

/** How many changes wait to reach the server. */
export const waitingCount = (q: QueueDoc): number => q.entries.length;

// ------------------------------------------------------------------------------------------------ what the lists show

/** The list as it will be once the waiting changes are sent: the phone shows what the owner did, not an older server copy. */
export function overlayRoutines(routines: Routine[], q: QueueDoc, now: string): { routines: Routine[]; waiting: Set<string> } {
  const waiting = new Set<string>();
  let list = routines.slice();
  for (const e of q.entries) {
    if (!e.chain.startsWith('r:')) continue;
    const id = e.target;
    waiting.add(id);
    const at = list.findIndex((r) => r.id === id);
    if (e.kind === 'archive') {
      const p = e.payload as ArchivePayload;
      if (at >= 0) list[at] = { ...list[at], archived_at: p.archived ? now : null };
    } else {
      const p = e.payload as SavePayload;
      const exercises = p.exercises.map((x) => ({ id: x.id, routine_id: id, exercise_id: x.exercise_id, position: x.position, sets: x.sets, superset_group: x.superset_group, note: x.note }));
      const base: Routine = at >= 0 ? list[at] : { id, name: p.routine.name, position: p.routine.position, archived_at: null, revision: 0, last_change_id: null, updated_at: now, exercises: [] };
      const next: Routine = { ...base, name: p.routine.name, position: p.routine.position, exercises };
      if (at >= 0) list[at] = next;
      else list = [...list, next];
    }
  }
  return { routines: list, waiting };
}

export function overlaySettings(rows: SettingsRow[], q: QueueDoc): { rows: SettingsRow[]; waiting: Set<string> } {
  const waiting = new Set<string>();
  const out = new Map(rows.map((r) => [r.exercise_id, r]));
  for (const e of q.entries) {
    if (e.kind !== 'settings') continue;
    const s = (e.payload as SettingsPayload).settings;
    waiting.add(s.exercise_id);
    const was = out.get(s.exercise_id);
    out.set(s.exercise_id, {
      exercise_id: s.exercise_id, rep_min: s.rep_min, rep_max: s.rep_max, target_rpe: s.target_rpe, rest_s: s.rest_s,
      button_step_kg: s.button_step_kg ?? 1.25, step_kg: s.step_kg, revision: was?.revision ?? 0, last_change_id: was?.last_change_id ?? null,
    });
  }
  return { rows: [...out.values()], waiting };
}

// ------------------------------------------------------------------------------------------------ deleted and restored records

/**
 * What the waiting delete / restore changes say about each record: `true` = it will be deleted, `false` = it will be back.
 * The last change of a chain wins. Lists hide a record that waits to be deleted and show it as "restoring" when it waits to come back.
 */
export function pendingDeletes(q: QueueDoc): { workouts: Map<string, boolean>; cardio: Map<string, boolean> } {
  const workouts = new Map<string, boolean>();
  const cardio = new Map<string, boolean>();
  for (const e of q.entries) {
    if (e.kind === 'wdelete') workouts.set(e.target, (e.payload as DeletePayload).deleted);
    else if (e.kind === 'cdelete') cardio.set(e.target, (e.payload as DeletePayload).deleted);
  }
  return { workouts, cardio };
}

/** The newest waiting version of each cardio record that is being added or changed (a delete after it hides it, see `pendingDeletes`). */
export function pendingCardio(q: QueueDoc): Map<string, CardioRecord> {
  const out = new Map<string, CardioRecord>();
  for (const e of q.entries) if (e.kind === 'cardio') out.set(e.target, (e.payload as CardioPayload).cardio);
  return out;
}
