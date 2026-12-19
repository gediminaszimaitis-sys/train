import { notifyChanged, onChanged } from '../data/data-changed';
import { SAVE_MS, withSaveLimit } from '../data/save-limit';
import { trainLt as lt } from '../i18n/lt';

describe('set count words', () => {
  it.each([
    [1, '1 serija'], [2, '2 serijos'], [9, '9 serijos'], [10, '10 serijų'], [11, '11 serijų'], [12, '12 serijų'],
    [20, '20 serijų'], [21, '21 serija'], [22, '22 serijos'], [101, '101 serija'], [111, '111 serijų'],
  ])('%i → %s', (n, text) => expect(lt.rout.sets(n)).toBe(text));
  it('an unknown count is said, never 0', () => expect(lt.rout.sets(null)).toBe('serijų skaičius nenurodytas'));
});

describe('data-changed', () => {
  it('tells every listener, and a removed listener hears nothing', () => {
    const a = jest.fn();
    const b = jest.fn();
    const offA = onChanged(a);
    const offB = onChanged(b);
    notifyChanged('routines');
    offA();
    notifyChanged('history');
    offB();
    notifyChanged('settings');
    expect(a.mock.calls).toEqual([['routines']]);
    expect(b.mock.calls).toEqual([['routines'], ['history']]);
  });
});

describe('save time limit', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  it('gives a network error after the limit, so the save is "unsure"', async () => {
    const p = withSaveLimit(new Promise<string>(() => undefined));
    const caught = p.catch((e: unknown) => e);
    jest.advanceTimersByTime(SAVE_MS + 1);
    const e = (await caught) as { network: boolean };
    expect(e.network).toBe(true);
    expect(SAVE_MS).toBe(15_000);
  });
  it('passes an answer that comes in time', async () => {
    await expect(withSaveLimit(Promise.resolve('ok'))).resolves.toBe('ok');
  });
});
