import { createMemoryStore } from '@/platform/memory-store';
import { createRejectedRepo } from '../data/rejected-versions';
import type { RejectedVersion } from '../domain/workout-conflict';

const v = (key: string, keptAt: string, side: 'mine' | 'server' = 'mine'): RejectedVersion => ({
  key, workoutId: 'w', side, keptAt, text: 'tekstas', summary: { name: 'A', localDate: '2026-12-22', startedAt: '2026-12-22T07:00:00Z', sets: 2, exercises: 1 },
});

describe('rejected versions kept on the phone for 30 days', () => {
  test('a version is listed for 30 days, then removed; the newest is first', async () => {
    const store = createMemoryStore();
    let now = new Date('2026-12-22T08:00:00Z');
    const repo = createRejectedRepo(store, 'u1', () => now);
    await repo.add(v('a', '2026-12-22T08:00:00Z'));
    await repo.add(v('b', '2026-12-23T08:00:00Z', 'server'));
    expect((await repo.list()).map((x) => x.key)).toEqual(['b', 'a']);
    now = new Date('2027-01-21T08:00:00Z'); // day 30 for "a"
    expect((await repo.list()).map((x) => x.key)).toEqual(['b', 'a']);
    now = new Date('2027-01-21T09:00:00Z'); // "a" is over 30 days
    expect((await repo.list()).map((x) => x.key)).toEqual(['b']);
    expect(await store.get('v.u1.a')).toBeNull();
  });
  test('another user does not see it', async () => {
    const store = createMemoryStore();
    await createRejectedRepo(store, 'u1').add(v('a', new Date().toISOString()));
    expect(await createRejectedRepo(store, 'u2').list()).toEqual([]);
  });
});
