import { createMemoryStore } from '@/platform/memory-store';

import { createQueueRepo, queueKey } from '../data/change-queue-store';
import { enqueue, emptyQueue, routineChain, type QueueDoc } from '../domain/change-queue';
import type { SavePayload } from '../domain/routines';

const R = '00000000-0000-4000-8000-0000000000a1';
const add = (q: QueueDoc, name: string): QueueDoc =>
  enqueue(q, {
    kind: 'routine', chain: routineChain(R), target: R, serverRevision: 3, createdAt: '2026-12-22T08:00:00.000Z', newId: () => '00000000-0000-4000-8000-000000000001',
    make: (b, c): SavePayload => ({ change_id: c, base_revision: b, routine: { id: R, name, position: 0 }, exercises: [] }),
  }).queue;

describe('the change queue on the phone', () => {
  test('an empty store is an empty queue; what was written is read back, per user', async () => {
    const store = createMemoryStore();
    const a = createQueueRepo(store, 'user-a');
    expect((await a.read()).entries).toHaveLength(0);
    await a.mutate((q) => add(q, 'A'));
    expect((await a.read()).entries).toHaveLength(1);
    expect((await createQueueRepo(store, 'user-b').read()).entries).toHaveLength(0); // another user never sees it
  });

  test('"leave as it is" writes nothing', async () => {
    const store = createMemoryStore();
    const repo = createQueueRepo(store, 'u');
    await repo.mutate((q) => q);
    expect(await store.get(queueKey('u'))).toBeNull();
  });

  test('two changes made at the same moment are both kept (one step each)', async () => {
    const store = createMemoryStore();
    const repo = createQueueRepo(store, 'u');
    await Promise.all([
      repo.mutate((q) => ({ ...q, known: { ...q.known, a: 1 } })),
      repo.mutate((q) => ({ ...q, known: { ...q.known, b: 2 } })),
    ]);
    expect((await repo.read()).known).toEqual({ a: 1, b: 2 });
  });

  test('an unreadable document is treated as an empty queue and is not copied over silently by a read', async () => {
    const store = createMemoryStore();
    await store.set(queueKey('u'), { format: 99, entries: 'x' });
    const repo = createQueueRepo(store, 'u');
    expect(await repo.read()).toEqual(emptyQueue());
    expect(await store.get(queueKey('u'))).toEqual({ format: 99, entries: 'x' });
  });
});
