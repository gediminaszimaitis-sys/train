import {
  cardioKindOf, distanceKmText, formatDuration, formatPace, formatSpeed, formOf, paceSecPerKm, parseDistanceKm, parseDuration, parseHr, parseRpe, readForm,
  isBareMinutes, speedKmh, type CardioForm,
} from '../domain/cardio';

const form = (over: Partial<CardioForm> = {}): CardioForm => ({ exerciseId: 'run', type: null, duration: '', distanceKm: '', avgHr: '', maxHr: '', rpe: '', ...over });

describe('pace and speed in seconds and metres', () => {
  it('5 km in 26:00 = 5:12 per km and 11,5 km/h', () => {
    const pace = paceSecPerKm(1560, 5000);
    expect(pace).toBeCloseTo(312, 5);
    expect(formatPace(pace!)).toBe('5:12');
    expect(formatSpeed(speedKmh(1560, 5000)!)).toBe('11,5');
  });
  it('unknown or zero duration or distance gives null, never a number', () => {
    for (const [d, m] of [[null, 5000], [1560, null], [0, 5000], [1560, 0], [null, null], [-5, 5000]] as const) {
      expect(paceSecPerKm(d, m)).toBeNull();
      expect(speedKmh(d, m)).toBeNull();
    }
  });
  it('cycling is told apart by the English name', () => {
    expect(cardioKindOf('Cycling')).toBe('cycling');
    expect(cardioKindOf('Running')).toBe('running');
    expect(cardioKindOf('Walking')).toBe('walking');
    expect(cardioKindOf(null)).toBe('running');
  });
});

describe('duration mm:ss and h:mm:ss', () => {
  it('reads both forms', () => {
    expect(parseDuration('26:00')).toEqual({ ok: true, value: 1560 });
    expect(parseDuration('5:07')).toEqual({ ok: true, value: 307 });
    expect(parseDuration('1:02:05')).toEqual({ ok: true, value: 3725 });
    expect(parseDuration('90:00')).toEqual({ ok: true, value: 5400 }); // minutes may pass 59 without hours
    expect(parseDuration('45')).toEqual({ ok: true, value: 2700 }); // a bare number is minutes
    expect(parseDuration(' 7 ')).toEqual({ ok: true, value: 420 });
    expect(parseDuration('0')).toEqual({ ok: true, value: null });
    expect(parseDuration('2880')).toEqual({ ok: true, value: 172800 });
  });
  it('empty and 0:00 are unknown (null); bad text is refused', () => {
    expect(parseDuration('')).toEqual({ ok: true, value: null });
    expect(parseDuration('0:00')).toEqual({ ok: true, value: null });
    for (const bad of ['2881', '26:60', '1:75:00', 'abc', '26,5', '-5:00', '1:2:3:4', '99:00:00']) expect(parseDuration(bad)).toEqual({ ok: false });
  });
  it('formats back', () => {
    expect(formatDuration(1560)).toBe('26:00');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('');
    expect(formatDuration(0)).toBe('');
  });
});

describe('a bare number is minutes', () => {
  it('is recognised, so the form can tell how it was understood', () => {
    expect(isBareMinutes('45')).toBe(true);
    expect(isBareMinutes('45:00')).toBe(false);
    expect(isBareMinutes('4,5')).toBe(false);
    expect(isBareMinutes('')).toBe(false);
  });
  it('45 reads as 45:00 and goes into the record as seconds', () => {
    const r = readForm({ exerciseId: 'run', type: null, duration: '45', distanceKm: '', avgHr: '', maxHr: '', rpe: '' });
    expect(r).toMatchObject({ ok: true, values: { duration_s: 2700 } });
    expect(formatDuration(2700)).toBe('45:00');
  });
});

describe('distance', () => {
  it('comma and dot, in km to metres', () => {
    expect(parseDistanceKm('5,2')).toEqual({ ok: true, value: 5200 });
    expect(parseDistanceKm('5.2')).toEqual({ ok: true, value: 5200 });
    expect(parseDistanceKm('0,0125')).toEqual({ ok: true, value: 12.5 });
  });
  it('empty or 0 is unknown; text, negative and absurd are refused', () => {
    expect(parseDistanceKm('')).toEqual({ ok: true, value: null });
    expect(parseDistanceKm('0')).toEqual({ ok: true, value: null });
    for (const bad of ['abc', '-1', '5 km', '9999999']) expect(parseDistanceKm(bad)).toEqual({ ok: false });
  });
  it('shows metres back as km with a comma', () => {
    expect(distanceKmText(5200)).toBe('5,2');
    expect(distanceKmText(12.5)).toBe('0,0125');
    expect(distanceKmText(null)).toBe('');
  });
});

describe('heart rate and RPE', () => {
  it('30-250, whole numbers; 0 is unknown', () => {
    expect(parseHr('30')).toEqual({ ok: true, value: 30 });
    expect(parseHr('250')).toEqual({ ok: true, value: 250 });
    expect(parseHr('')).toEqual({ ok: true, value: null });
    expect(parseHr('0')).toEqual({ ok: true, value: null });
    for (const bad of ['29', '251', '150,5', 'abc', '-1']) expect(parseHr(bad)).toEqual({ ok: false });
  });
  it('RPE 1-10 in steps of 0.5, comma or dot', () => {
    expect(parseRpe('7,5')).toEqual({ ok: true, value: 7.5 });
    expect(parseRpe('7.5')).toEqual({ ok: true, value: 7.5 });
    expect(parseRpe('1')).toEqual({ ok: true, value: 1 });
    expect(parseRpe('')).toEqual({ ok: true, value: null });
    for (const bad of ['0', '0,5', '10,5', '7,3', 'x']) expect(parseRpe(bad)).toEqual({ ok: false });
  });
});

describe('the form', () => {
  it('needs an exercise and at least one number', () => {
    expect(readForm(form({ exerciseId: null, duration: '10:00' }))).toMatchObject({ ok: false, errors: { exercise: 'required' } });
    expect(readForm(form())).toMatchObject({ ok: false, errors: { duration: 'required' } });
    expect(readForm(form({ duration: '0:00' }))).toMatchObject({ ok: false }); // 0 = unknown = nothing known
  });
  it('max heart rate may not be below the average', () => {
    expect(readForm(form({ duration: '10:00', avgHr: '150', maxHr: '149' }))).toMatchObject({ ok: false, errors: { maxHr: 'max_below_avg' } });
    expect(readForm(form({ duration: '10:00', avgHr: '150', maxHr: '150' })).ok).toBe(true);
    expect(readForm(form({ duration: '10:00', maxHr: '120' })).ok).toBe(true); // only one of them is fine
  });
  it('turns the text into base units, unknown into null', () => {
    const r = readForm(form({ type: 'easy', duration: '26:00', distanceKm: '5,2', avgHr: '148', rpe: '6,5' }));
    expect(r).toEqual({ ok: true, values: { exercise_id: 'run', type: 'easy', duration_s: 1560, distance_m: 5200, avg_hr: 148, max_hr: null, rpe: 6.5 } });
  });
  it('a record read back fills the form the same way', () => {
    const v = { exercise_id: 'run', type: 'tempo' as const, duration_s: 3725, distance_m: 12500, avg_hr: null, max_hr: 180, rpe: null };
    const f = formOf(v);
    expect(f).toMatchObject({ duration: '1:02:05', distanceKm: '12,5', avgHr: '', maxHr: '180', rpe: '' });
    expect(readForm(f)).toEqual({ ok: true, values: v });
  });
});
