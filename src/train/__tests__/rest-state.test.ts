import { adjustRest, isDone, LATE_SOUND_MS, parseRest, secondsLeft, shouldBeep, startRest } from '../domain/rest-state';

describe('rest timer state', () => {
  const r = startRest('w', 'e', 's', 90, 1_000_000);
  it('counts to a fixed end time, so the time left is right after being away', () => {
    expect(secondsLeft(r, 1_000_000)).toBe(90);
    expect(secondsLeft(r, 1_000_000 + 30_000)).toBe(60);
    expect(secondsLeft(r, 1_000_000 + 500_000)).toBe(0);
    expect(isDone(r, 1_000_000 + 89_999)).toBe(false);
    expect(isDone(r, 1_000_000 + 90_000)).toBe(true);
  });
  it('the length is kept between 15 s and 10 min', () => {
    expect(startRest('w', 'e', 's', 3, 0).totalS).toBe(15);
    expect(startRest('w', 'e', 's', 9999, 0).totalS).toBe(600);
  });
  it('−15 s / +15 s move the end, never before now', () => {
    expect(adjustRest(r, 15, r.startedAt).endsAt).toBe(r.endsAt + 15_000);
    expect(adjustRest(r, -15, r.startedAt + 80_000).endsAt).toBe(r.startedAt + 80_000);
  });
  it('a beep is played only just after the end; a late one is not', () => {
    expect(shouldBeep(r, r.endsAt - 1)).toBe(false);
    expect(shouldBeep(r, r.endsAt)).toBe(true);
    expect(shouldBeep(r, r.endsAt + LATE_SOUND_MS)).toBe(true);
    expect(shouldBeep(r, r.endsAt + LATE_SOUND_MS + 1)).toBe(false);
  });
  it('is read back from storage, and garbage is refused', () => {
    expect(parseRest(JSON.stringify(r))).toEqual(r);
    expect(parseRest('{"workoutId":1}')).toBeNull();
    expect(parseRest('nope')).toBeNull();
    expect(parseRest(null)).toBeNull();
  });
});
