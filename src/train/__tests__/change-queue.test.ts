import {
  applyAnswer, baseForNew, changeIdOf, baseOf, dropChain, emptyQueue, enqueue, inConflict, keepMine, markFailed, markSent, overlayRoutines, overlaySettings,
  retryFailed, routineChain, sendable, settingsChain, type ArchivePayload, type Entry, type QueueDoc,
} from '../domain/change-queue';
import type { Routine, SavePayload } from '../domain/routines';
import type { SettingsPayload } from '../domain/exercise-settings';

const R1 = '00000000-0000-4000-8000-0000000000a1';
const X1 = '00000000-0000-4000-8000-0000000000b1';
let n = 0;
const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const T = '2026-12-22T08:00:00.000Z';

const routine = (name: string) => (base: number | null, changeId: string): SavePayload => ({
  change_id: changeId, base_revision: base, routine: { id: R1, name, position: 0 }, exercises: [],
});
const addRoutine = (q: QueueDoc, name: string, serverRevision: number | null) =>
  enqueue(q, { kind: 'routine', chain: routineChain(R1), target: R1, serverRevision, createdAt: T, newId: ids, make: routine(name) });
const archive = (q: QueueDoc, archived: boolean, serverRevision: number | null) =>
  enqueue(q, {
    kind: 'archive', chain: routineChain(R1), target: R1, serverRevision, createdAt: T, newId: ids,
    make: (b, c): ArchivePayload => ({ id: R1, change_id: c, base_revision: b as number, archived }),
  });
const names = (q: QueueDoc) => q.entries.map((e) => (e.payload as SavePayload).routine?.name ?? 'archive');

describe('enqueue: editing is never locked', () => {
  test('the first change is based on the revision the server has', () => {
    const { queue } = addRoutine(emptyQueue(), 'A', 5);
    expect(queue.entries).toHaveLength(1);
    expect(baseOf(queue.entries[0])).toBe(5);
    expect(queue.entries[0].state).toBe('unsent');
  });

  test('a newer change replaces an unsent one of the same routine, on the same base', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const r = addRoutine(a, 'B', 5);
    expect(r.replaced).toBe(true);
    expect(names(r.queue)).toEqual(['B']);
    expect(baseOf(r.queue.entries[0])).toBe(5);
    expect(changeIdOf(r.queue.entries[0])).not.toBe(changeIdOf(a.entries[0]));
  });

  test('an unsent new routine stays a new routine (base null) when it is edited again', () => {
    const a = addRoutine(emptyQueue(), 'A', null).queue;
    const r = addRoutine(a, 'B', null);
    expect(names(r.queue)).toEqual(['B']);
    expect(baseOf(r.queue.entries[0])).toBeNull();
  });

  test('a change already sent (answer not received) is NOT replaced: the new one goes after it on the next revision', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const sent = markSent(a, a.entries[0].id);
    const r = addRoutine(sent, 'B', 5);
    expect(r.replaced).toBe(false);
    expect(names(r.queue)).toEqual(['A', 'B']);
    expect(r.queue.entries.map(baseOf)).toEqual([5, 6]);
    expect(r.queue.entries[0].state).toBe('sent');
    expect(changeIdOf(r.queue.entries[0])).toBe(changeIdOf(sent.entries[0])); // it is sent again exactly as it was
  });

  test('a sent new routine: the next change is based on revision 1', () => {
    const first = addRoutine(emptyQueue(), 'A', null).queue;
    const sent = markSent(first, first.entries[0].id);
    expect(baseForNew(sent, routineChain(R1), null, false)).toBe(1);
  });

  test('three changes while the first is in flight: the second is replaced by the third, the first is untouched', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const sent = markSent(a, a.entries[0].id);
    const b = addRoutine(sent, 'B', 5).queue;
    const c = addRoutine(b, 'C', 5);
    expect(c.replaced).toBe(true);
    expect(names(c.queue)).toEqual(['A', 'C']);
    expect(c.queue.entries.map(baseOf)).toEqual([5, 6]);
  });

  test('a stale list does not make a wrong base: the newest revision seen in an answer wins', () => {
    const q: QueueDoc = { ...emptyQueue(), known: { [routineChain(R1)]: 7 } };
    expect(baseOf(addRoutine(q, 'A', 5).queue.entries[0])).toBe(7);
  });

  test('another routine and the settings are separate chains', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const s = enqueue(a, {
      kind: 'settings', chain: settingsChain(X1), target: X1, serverRevision: null, createdAt: T, newId: ids,
      make: (b, c): SettingsPayload => ({ change_id: c, base_revision: b, settings: { exercise_id: X1, rep_min: null, rep_max: null, target_rpe: null, rest_s: 60, button_step_kg: null, step_kg: null } }),
    });
    expect(s.queue.entries).toHaveLength(2);
    expect(sendable(s.queue)).toHaveLength(2);
  });

  test('an archive does not replace an edit (both are kept, in order)', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const r = archive(a, true, 5);
    expect(r.replaced).toBe(false);
    expect(r.queue.entries.map(baseOf)).toEqual([5, 6]);
  });

  test('a routine whose change waits for the owner (conflict) takes no new change until they choose', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const c = applyAnswer(a, a.entries[0].id, { result: 'conflict', revision: 9, last_change_id: ids() }, ids).queue;
    expect(inConflict(c, routineChain(R1))).toBe(true);
    const r = addRoutine(c, 'B', 9);
    expect(r.taken).toBe(false);
    expect(r.queue).toBe(c);
  });
});

describe('sending in order', () => {
  test('only the first waiting change of a chain is sent', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const q = addRoutine(markSent(a, a.entries[0].id), 'B', 5).queue;
    expect(sendable(q).map((e) => e.id)).toEqual([q.entries[0].id]);
  });

  test('after "saved" the next change starts from the answered revision and keeps its change_id', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const q = addRoutine(markSent(a, a.entries[0].id), 'B', 5).queue;
    const second = changeIdOf(q.entries[1]);
    const r = applyAnswer(q, q.entries[0].id, { result: 'saved', revision: 6, last_change_id: q.entries[0].id }, ids);
    expect(r.outcome).toBe('saved');
    expect(r.queue.entries).toHaveLength(1);
    expect(baseOf(r.queue.entries[0])).toBe(6);
    expect(changeIdOf(r.queue.entries[0])).toBe(second);
    expect(r.queue.known[routineChain(R1)]).toBe(6);
  });

  test('"duplicate" (the first send had arrived) is the same as saved', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const r = applyAnswer(markSent(a, a.entries[0].id), a.entries[0].id, { result: 'duplicate', revision: 6, last_change_id: a.entries[0].id }, ids);
    expect(r.outcome).toBe('saved');
    expect(r.queue.entries).toHaveLength(0);
  });
});

describe('the phone\'s own send is never a conflict', () => {
  test('the server has our unconfirmed change as its newest: it is confirmed, the next one is sent on top, with a new change_id, and nobody is asked', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const sent = markSent(a, a.entries[0].id);
    const q = addRoutine(sent, 'B', 5).queue;
    const secondId = changeIdOf(q.entries[1]);
    // the second one was (wrongly) sent first, e.g. by another window: the server answers conflict made by our own change
    const r = applyAnswer(q, secondId, { result: 'conflict', revision: 6, last_change_id: changeIdOf(q.entries[0]) }, ids);
    expect(r.outcome).toBe('own-conflict');
    expect(r.queue.entries).toHaveLength(1);
    expect(names(r.queue)).toEqual(['B']);
    expect(baseOf(r.queue.entries[0])).toBe(6);
    expect(changeIdOf(r.queue.entries[0])).not.toBe(secondId);
    expect(inConflict(r.queue, routineChain(R1))).toBe(false);
  });

  test('a conflict made by someone else keeps the owner\'s version in the queue, marked, with the server revision', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const r = applyAnswer(markSent(a, a.entries[0].id), a.entries[0].id, { result: 'conflict', revision: 8, last_change_id: ids() }, ids);
    expect(r.outcome).toBe('conflict');
    expect(r.queue.entries).toHaveLength(1);
    expect(r.queue.entries[0].state).toBe('conflict');
    expect(r.queue.entries[0].serverRevision).toBe(8);
    expect(sendable(r.queue)).toHaveLength(0);
  });

  test('a revision that is not the one right after our change is a real conflict even if the change id matches', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const r = applyAnswer(markSent(a, a.entries[0].id), a.entries[0].id, { result: 'conflict', revision: 9, last_change_id: changeIdOf(a.entries[0]) }, ids);
    expect(r.outcome).toBe('conflict');
  });
});

describe('the owner\'s choice in a real conflict', () => {
  const conflicted = () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    return applyAnswer(markSent(a, a.entries[0].id), a.entries[0].id, { result: 'conflict', revision: 8, last_change_id: ids() }, ids).queue;
  };
  test('"keep mine": goes on top of the server revision, as a new change', () => {
    const c = conflicted();
    const k = keepMine(c, c.entries[0].id, ids);
    expect(k.entries[0].state).toBe('unsent');
    expect(baseOf(k.entries[0])).toBe(8);
    expect(changeIdOf(k.entries[0])).not.toBe(changeIdOf(c.entries[0]));
    expect(sendable(k)).toHaveLength(1);
  });
  test('"keep theirs": the chain is dropped', () => {
    expect(dropChain(conflicted(), routineChain(R1)).entries).toHaveLength(0);
  });
  test('when the server has no such record, "keep mine" does nothing (only "keep theirs")', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const c = applyAnswer(a, a.entries[0].id, { result: 'conflict', revision: null, last_change_id: null }, ids).queue;
    expect(keepMine(c, c.entries[0].id, ids)).toBe(c);
  });
});

describe('refusals', () => {
  test('archived and missing are kept, marked, and not sent again until the owner decides', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const r = applyAnswer(a, a.entries[0].id, { result: 'archived', revision: 5, last_change_id: null }, ids);
    expect(r.queue.entries[0]).toMatchObject({ state: 'failed', reason: 'archived' });
    expect(sendable(r.queue)).toHaveLength(0);
    const g = applyAnswer(a, a.entries[0].id, { result: 'not_found', revision: null, last_change_id: null }, ids);
    expect(g.queue.entries[0]).toMatchObject({ state: 'failed', reason: 'gone' });
  });
  test('a refused change is replaced by a newer one; a retry makes it waiting again', () => {
    const a = addRoutine(emptyQueue(), 'A', 5).queue;
    const f = markFailed(a, a.entries[0].id, '22023');
    expect(f.entries[0]).toMatchObject({ state: 'failed', errorCode: '22023' });
    expect(addRoutine(f, 'B', 5).replaced).toBe(true);
    expect(retryFailed(f, f.entries[0].id).entries[0].state).toBe('unsent');
  });
});

describe('what the lists show while changes wait', () => {
  const base: Routine = { id: R1, name: 'Old', position: 0, archived_at: null, revision: 5, last_change_id: null, updated_at: T, exercises: [] };
  test('an edit shows the owner\'s version; an unknown routine is added; archive hides it from the active ones', () => {
    const q = addRoutine(emptyQueue(), 'New name', 5).queue;
    const o = overlayRoutines([base], q, T);
    expect(o.routines[0].name).toBe('New name');
    expect(o.waiting.has(R1)).toBe(true);
    const fresh = overlayRoutines([], q, T);
    expect(fresh.routines.map((r) => r.name)).toEqual(['New name']);
    const arch = overlayRoutines([base], archive(emptyQueue(), true, 5).queue, T);
    expect(arch.routines[0].archived_at).not.toBeNull();
  });
  test('settings: the typed values replace the row', () => {
    const q = enqueue(emptyQueue(), {
      kind: 'settings', chain: settingsChain(X1), target: X1, serverRevision: null, createdAt: T, newId: ids,
      make: (b, c): SettingsPayload => ({ change_id: c, base_revision: b, settings: { exercise_id: X1, rep_min: null, rep_max: null, target_rpe: null, rest_s: 75, button_step_kg: null, step_kg: null } }),
    }).queue;
    const o = overlaySettings([], q);
    expect(o.rows[0].rest_s).toBe(75);
    expect(o.rows[0].button_step_kg).toBe(1.25);
    expect(o.waiting.has(X1)).toBe(true);
  });
});

test('entries keep their own change ids across the whole life of the chain', () => {
  const a = addRoutine(emptyQueue(), 'A', 1).queue;
  const all: Entry[] = a.entries;
  expect(new Set(all.map(changeIdOf)).size).toBe(all.length);
});
