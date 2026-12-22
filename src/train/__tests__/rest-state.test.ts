import { adjustRest, isDone, LATE_SOUND_MS, parseRest, secondsLeft, settleRest, shouldBeep, startRest } from '../domain/rest-state';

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

describe('a rest started before the settings were read', () => {
  const T0 = 1_000_000;
  const prov = () => startRest('w', 'e', 's', 90, T0, true);

  it('is marked provisional only when asked', () => {
    expect(prov().provisional).toBe(true);
    expect(startRest('w', 'e', 's', 90, T0).provisional).toBeUndefined();
  });
  it('takes the owner\'s time, counted from the tap, however late the settings arrive', () => {
    for (const lateMs of [0, 400, 5000, 20_000]) {
      const r = settleRest(prov(), 60, T0 + lateMs);
      expect(r.endsAt).toBe(T0 + 60_000);
      expect(r.totalS).toBe(60);
      expect(r.provisional).toBeUndefined();
    }
  });
  it('can also become longer', () => {
    expect(settleRest(prov(), 150, T0 + 1000).endsAt).toBe(T0 + 150_000);
  });
  it('is left alone when it has already ended (the sound has played)', () => {
    const r = settleRest(prov(), 60, T0 + 95_000);
    expect(r.endsAt).toBe(T0 + 90_000);
    expect(r.provisional).toBeUndefined();
  });
  it('is not touched when it was not provisional', () => {
    const r = startRest('w', 'e', 's', 90, T0);
    expect(settleRest(r, 60, T0 + 1000)).toBe(r);
  });
  it('keeps the owner\'s −15 s: the settings no longer win', () => {
    const adjusted = adjustRest(prov(), -15, T0 + 1000);
    expect(adjusted.provisional).toBeUndefined();
    expect(settleRest(adjusted, 60, T0 + 2000)).toBe(adjusted);
  });
  it('survives being stored and read back', () => {
    expect(parseRest(JSON.stringify(prov()))?.provisional).toBe(true);
    expect(parseRest(JSON.stringify(startRest('w', 'e', 's', 90, T0)))?.provisional).toBeUndefined();
  });
});
