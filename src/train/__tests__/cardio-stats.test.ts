import type { QueueDoc } from '../domain/change-queue';
import { cardioChartPoints, cardioInRange, cardioStats, formatPace, overlayCardioRecords, paceOf, type CardioRecord } from '../domain/cardio-stats';

let n = 0;
const c = (date: string, durationS: number | null, distanceM: number | null, exerciseId = 'run', avgHr: number | null = null): CardioRecord => ({
  id: `c${++n}`, workoutId: null, exerciseId, startedAt: `${date}T08:00:00Z`, localDate: date, type: 'easy', durationS, distanceM, avgHr, maxHr: null, rpe: null,
});

describe('cardio numbers', () => {
  it('pace needs both the time and the distance: seconds per km, never made up from one of them', () => {
    expect(paceOf(1800, 5000)).toBe(360);
    expect(paceOf(null, 5000)).toBeNull();
    expect(paceOf(1800, null)).toBeNull();
    expect(paceOf(0, 5000)).toBeNull();
    expect(paceOf(1800, 0)).toBeNull();
    expect(formatPace(372)).toBe('6:12');
    expect(formatPace(360)).toBe('6:00');
  });
  const list = [c('2026-11-01', 1800, 5000), c('2026-11-10', 3600, 9000), c('2026-12-01', 100, 400), c('2026-12-05', null, 3000), c('2026-12-08', 1500, null), c('2026-12-09', 600, 2000, 'bike')];
  const st = cardioStats(list, 'run')!;
  it('the records: longest time, longest distance, best pace', () => {
    expect(st.records.longestDuration).toMatchObject({ value: 3600, localDate: '2026-11-10' });
    expect(st.records.longestDistance).toMatchObject({ value: 9000, localDate: '2026-11-10' });
    expect(st.records.bestPace).toMatchObject({ value: 360, localDate: '2026-11-01' }); // 9 km in 1:00 = 400 s/km; 5 km in 30 min = 360
  });
  it('a pace record needs at least 1 km: 400 m in 100 s (250 s/km) is not a record', () => {
    expect(paceOf(100, 400)).toBe(250);
    expect(st.records.bestPace!.value).not.toBe(250);
    expect(st.series.pace.map((p) => p.value)).toContain(250); // it is in the chart and the list, only not a record
  });
  it('unknown numbers are not in the series and not zero; sessions come newest first; other exercises are not mixed in', () => {
    expect(st.series.distance.map((p) => p.localDate)).toEqual(['2026-11-01', '2026-11-10', '2026-12-01', '2026-12-05']);
    expect(st.series.duration.map((p) => p.localDate)).toEqual(['2026-11-01', '2026-11-10', '2026-12-01', '2026-12-08']);
    expect(st.series.pace).toHaveLength(3);
    expect(st.sessions.map((x) => x.localDate)).toEqual(['2026-12-08', '2026-12-05', '2026-12-01', '2026-11-10', '2026-11-01']);
    expect(st.sessions[0].paceSPerKm).toBeNull();
    expect(st.sessions.some((x) => x.exerciseId === 'bike')).toBe(false);
  });
  it('no cardio of the exercise: null (the card says "not done yet")', () => {
    expect(cardioStats(list, 'walk')).toBeNull();
    expect(cardioStats([], 'run')).toBeNull();
  });
  it('the range counts back from the given day', () => {
    expect(cardioInRange(st.series.distance, '3m', '2026-12-30').map((p) => p.localDate)).toEqual(['2026-11-01', '2026-11-10', '2026-12-01', '2026-12-05']);
    expect(cardioInRange(st.series.distance, '3m', '2027-03-15').map((p) => p.localDate)).toEqual([]);
    expect(cardioInRange(st.series.distance, 'all', '2027-03-15')).toHaveLength(4);
  });
});

describe('chart points and the records that wait to be sent', () => {
  it('distance is in km (two decimals); pace and time stay in seconds; nothing is marked a record', () => {
    const st = cardioStats([c('2026-11-01', 1800, 5250), c('2026-11-10', 3600, 9000)], 'run')!;
    expect(cardioChartPoints(st.series.distance, 'distance').map((p) => p.value)).toEqual([5.25, 9]);
    expect(cardioChartPoints(st.series.pace, 'pace').map((p) => p.value)).toEqual([343, 400]);
    expect(cardioChartPoints(st.series.duration, 'duration').every((p) => !p.isRecord && p.best === null)).toBe(true);
  });

  const waiting = (entries: { kind: string; target: string; payload: unknown }[]) => ({ entries } as unknown as QueueDoc);
  const server = [c('2026-11-01', 1800, 5000)];
  it('a new record that waits is added, a changed one replaces the server\'s, a delete that waits hides it', () => {
    const made = { exercise_id: 'run', type: 'tempo', started_at: '2026-12-05T08:00:00Z', duration_s: 1200, distance_m: 4000, avg_hr: 150, max_hr: null, rpe: null };
    const added = overlayCardioRecords(server, waiting([{ kind: 'cardio', target: 'new1', payload: { cardio: made } }]));
    expect(added).toHaveLength(2);
    expect(added.find((r) => r.id === 'new1')).toMatchObject({ localDate: '2026-12-05', durationS: 1200, distanceM: 4000, type: 'tempo', maxHr: null });
    const changed = overlayCardioRecords(server, waiting([{ kind: 'cardio', target: server[0].id, payload: { cardio: { ...made, duration_s: 1500 } } }]));
    expect(changed).toHaveLength(1);
    expect(changed[0].durationS).toBe(1500);
    const hidden = overlayCardioRecords(server, waiting([{ kind: 'cdelete', target: server[0].id, payload: { deleted: true } }]));
    expect(hidden).toEqual([]);
    expect(overlayCardioRecords(server, null)).toBe(server);
  });
});
