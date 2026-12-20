import { loadLastSets } from '../data/last-sets-client';
import { DataError } from '../data/hevy-import-client';

const row = { exercise_id: 'e1', workout_id: 'w1', workout_exercise_id: 'x1', local_date: '2026-12-08', started_at: '2026-12-08T06:00:00Z', exercise_position: 0, set_position: 0, set_type: 'normal', weight_kg: '60.000', reps: null, duration_s: null, rpe: null, completed_at: null };
const client = (res: { data: unknown; error: unknown }) => ({ rpc: jest.fn().mockResolvedValue(res) }) as never;

describe('loadLastSets', () => {
  it('asks for all exercises, or only the given ones', async () => {
    const sb = client({ data: [], error: null }) as { rpc: jest.Mock };
    await loadLastSets(sb as never);
    await loadLastSets(sb as never, ['e1']);
    expect(sb.rpc).toHaveBeenNthCalledWith(1, 'train_last_sets', {});
    expect(sb.rpc).toHaveBeenNthCalledWith(2, 'train_last_sets', { p_exercise_ids: ['e1'] });
  });
  it('turns numbers into numbers and keeps unknown values null, never 0', async () => {
    const [r] = await loadLastSets(client({ data: [row], error: null }));
    expect(r.weight_kg).toBe(60);
    expect(r.reps).toBeNull();
    expect(r.rpe).toBeNull();
    expect(r.duration_s).toBeNull();
  });
  it('a lost connection is reported as network, a refusal with its code', async () => {
    await expect(loadLastSets(client({ data: null, error: { message: 'Failed to fetch' } }))).rejects.toMatchObject({ network: true });
    const e = await loadLastSets(client({ data: null, error: { code: '42501', message: 'no' } })).catch((x) => x);
    expect(e).toBeInstanceOf(DataError);
    expect(e).toMatchObject({ network: false, code: '42501' });
  });
});
