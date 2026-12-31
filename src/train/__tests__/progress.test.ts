import type { QueueDoc } from '../domain/change-queue';
import type { SetType } from '../domain/metrics';
import { buildMuscleShares, buildProgressInput } from '../data/progress-client';
import {
  countsForMuscles, exerciseProgress, metricOf, overlayProgress, PROGRESS_RULES, weeklyMuscles,
  type MuscleShares, type ProgressExercise, type ProgressSet, type ProgressWorkout,
} from '../domain/progress';
import type { StoredWorkout } from '../domain/workout-record';

const set = (weight: number | null, reps: number | null, type: SetType = 'normal', extra: Partial<ProgressSet> = {}): ProgressSet => ({ type, weight, reps, durationS: null, rpe: null, ...extra });
const ex = (exerciseId: string, loadKind: string, sets: ProgressSet[], kind: 'strength' | 'time' = 'strength'): ProgressExercise => ({ exerciseId, kind, loadKind, sets });
const workout = (id: string, localDate: string, exercises: ProgressExercise[]): ProgressWorkout => ({ id, localDate, startedAt: `${localDate}T08:00:00.000Z`, exercises });

describe('exercise progress: a worked example (fictional, checked by hand)', () => {
  // Epley: weight × (1 + reps / 30), one decimal.
  // 1 workout  60×8 = 60×(1+8/30) = 76.0;  65×6 = 78.0;  65×5 = 65×(1+5/30) = 75.83 → 75.8;  the 40×10 warm-up is not counted.
  // 2 workout  70×5 = 70×(1+5/30) = 81.67 → 81.7;  62.5×16 has too many reps; the 50×15 drop set is not counted.
  // 3 workout  100×1 = 100 (one rep is the weight itself);  the set with an unknown weight and the set with unknown reps are not counted.
  const bench = [
    workout('w1', '2026-11-02', [ex('bench', 'external', [set(40, 10, 'warmup'), set(60, 8), set(65, 6), set(65, 5)])]),
    workout('w2', '2026-11-09', [ex('bench', 'external', [set(70, 5), set(62.5, 16), set(50, 15, 'drop')])]),
    workout('w3', '2026-11-16', [ex('bench', 'external', [set(100, 1), set(null, 8), set(80, null)])]),
  ];

  it('gives the e1RM of the best counted set of each workout and marks records', () => {
    const p = exerciseProgress(bench).get('bench')!;
    expect(p.metric).toBe('e1rm');
    expect(p.points.map((x) => x.value)).toEqual([78, 81.7, 100]);
    expect(p.points.map((x) => x.isRecord)).toEqual([false, true, true]); // the first workout is the start
    expect(p.points[0].best).toEqual({ weight: 65, reps: 6, rpe: null });
    expect(p.points[0].heaviest).toEqual({ weight: 65, reps: 6, rpe: null }); // 65 is the heaviest counted set of workout 1
    expect(p.points[2].heaviest).toEqual({ weight: 100, reps: 1, rpe: null });
    expect(p.best.workoutId).toBe('w3');
    expect(p.latest.workoutId).toBe('w3');
  });
  it('the heavier of two equal estimates is the best set', () => {
    // 60×10 = 80.0 and 80×1... 72×5 = 84, 70×6 = 84: equal → the heavier 72
    const p = exerciseProgress([workout('a', '2026-11-02', [ex('x', 'external', [set(70, 6), set(72, 5)])])]).get('x')!;
    expect(p.points[0].value).toBe(84);
    expect(p.points[0].best?.weight).toBe(72);
  });
  it('marks an estimate from more than 12 reps as less exact', () => {
    const p = exerciseProgress([workout('a', '2026-11-02', [ex('x', 'external', [set(40, 14)])])]).get('x')!;
    expect(p.points[0].value).toBe(58.7);
    expect(p.points[0].lowAccuracy).toBe(true);
    expect(exerciseProgress([workout('a', '2026-11-02', [ex('x', 'external', [set(40, 12)])])]).get('x')!.points[0].lowAccuracy).toBe(false);
  });
  it('an exercise whose sets are all uncounted has no progress (and no point at 0)', () => {
    const none = [workout('a', '2026-11-02', [ex('x', 'external', [set(40, 10, 'warmup'), set(null, 8), set(50, 20), set(50, 8, 'drop')])])];
    expect(exerciseProgress(none).has('x')).toBe(false);
  });
  it('a workout without a counted set leaves a gap, not a point', () => {
    const w = [workout('a', '2026-11-02', [ex('x', 'external', [set(60, 10)])]), workout('b', '2026-11-09', [ex('x', 'external', [set(null, 10)])]), workout('c', '2026-11-16', [ex('x', 'external', [set(62.5, 10)])])];
    expect(exerciseProgress(w).get('x')!.points.map((p) => p.workoutId)).toEqual(['a', 'c']);
  });
  it('sets to failure count, drop sets and warm-ups do not', () => {
    const p = exerciseProgress([workout('a', '2026-11-02', [ex('x', 'external', [set(60, 10, 'failure'), set(100, 8, 'drop'), set(100, 8, 'warmup')])])]).get('x')!;
    expect(p.points[0].value).toBe(80);
  });
  it('two entries of one exercise in a workout are one point', () => {
    const p = exerciseProgress([workout('a', '2026-11-02', [ex('x', 'external', [set(60, 10)]), ex('x', 'external', [set(70, 10)])])]).get('x')!;
    expect(p.points).toHaveLength(1);
    expect(p.points[0].best?.weight).toBe(70);
  });
  it('dumbbells keep the weight of one hand, as recorded', () => {
    const p = exerciseProgress([workout('a', '2026-11-02', [ex('db', 'per_hand', [set(22.5, 10)])])]).get('db')!;
    expect(p.metric).toBe('e1rm');
    expect(p.points[0].best?.weight).toBe(22.5);
    expect(p.points[0].value).toBe(30); // 22.5 × (1 + 10/30), not doubled
  });
  it('different exercises are never put together: a machine with bigger numbers does not touch the barbell record', () => {
    const w = [
      workout('a', '2026-11-02', [ex('bench', 'external', [set(60, 10)]), ex('machine', 'external', [set(120, 10)])]),
      workout('b', '2026-11-09', [ex('bench', 'external', [set(62.5, 10)])]),
    ];
    const all = exerciseProgress(w);
    expect(all.get('bench')!.best.value).toBe(83.3);
    expect(all.get('machine')!.best.value).toBe(160);
    expect(all.get('bench')!.points.map((p) => p.value)).toEqual([80, 83.3]);
  });
  it('assisted weight is help: no e1RM, less help is better', () => {
    const w = [workout('a', '2026-11-02', [ex('chin', 'assisted', [set(40, 6)])]), workout('b', '2026-11-09', [ex('chin', 'assisted', [set(35, 5), set(30, 3), set(null, 4)])])];
    const p = exerciseProgress(w).get('chin')!;
    expect(p.metric).toBe('assist');
    expect(p.points.map((x) => x.value)).toEqual([40, 30]);
    expect(p.points[1].isRecord).toBe(true);
    expect(p.best.workoutId).toBe('b');
    expect(p.points.every((x) => x.heaviest === null)).toBe(true);
  });
  it('an assisted set with an unknown help is not "no help"', () => {
    expect(exerciseProgress([workout('a', '2026-11-02', [ex('chin', 'assisted', [set(null, 8)])])]).has('chin')).toBe(false);
  });
  it('body weight: most reps, and the most added weight on the side', () => {
    const w = [workout('a', '2026-11-02', [ex('pu', 'bodyweight', [set(null, 15), set(5, 10)])]), workout('b', '2026-11-09', [ex('pu', 'bodyweight', [set(0, 18)])])];
    const p = exerciseProgress(w).get('pu')!;
    expect(p.metric).toBe('reps');
    expect(p.points.map((x) => x.value)).toEqual([15, 18]);
    expect(p.points[0].heaviest?.weight).toBe(5);
    expect(p.points[1].heaviest).toBeNull(); // 0 is no added weight
  });
  it('time exercises follow the longest time', () => {
    const w = [workout('a', '2026-11-02', [ex('plank', 'bodyweight', [set(null, null, 'normal', { durationS: 60 })], 'time')]), workout('b', '2026-11-09', [ex('plank', 'bodyweight', [set(null, null, 'normal', { durationS: 90 }), set(null, null, 'normal', { durationS: null })], 'time')])];
    const p = exerciseProgress(w).get('plank')!;
    expect(p.metric).toBe('duration');
    expect(p.points.map((x) => x.value)).toEqual([60, 90]);
  });
  it('an exercise without a load has nothing to follow', () => {
    expect(metricOf('strength', 'none')).toBeNull();
    expect(exerciseProgress([workout('a', '2026-11-02', [ex('x', 'none', [set(10, 10)])])]).size).toBe(0);
  });
  it('workouts are ordered by start, whatever order they arrive in', () => {
    const p = exerciseProgress([...bench].reverse()).get('bench')!;
    expect(p.points.map((x) => x.workoutId)).toEqual(['w1', 'w2', 'w3']);
  });
});

describe('sets per muscle per week', () => {
  const muscles: Record<string, MuscleShares> = {
    bench: { shares: [['chest', 1], ['triceps', 0.5], ['front_delt', 0.5]], guessed: false },
    press: { shares: [['front_delt', 1], ['side_delt', 0.5]], guessed: true },
  };
  const lookup = (id: string) => muscles[id];
  const today = '2026-12-23'; // a Wednesday; its week starts on Monday 2026-12-21
  const n = (k: number, type: SetType = 'normal') => Array.from({ length: k }, () => set(60, 10, type));

  it('lists the 8 Monday-to-Sunday weeks, the last being the current one', () => {
    const t = weeklyMuscles([], lookup, today);
    expect(t.weekStarts).toHaveLength(PROGRESS_RULES.weeksShown);
    expect(t.weekStarts[7]).toBe('2026-12-21');
    expect(t.weekStarts[0]).toBe('2026-11-02');
    expect(t.rows).toEqual([]);
  });
  it('a set counts 1 for the main muscle and 0.5 for a helping one; warm-ups and sets with nothing known do not count', () => {
    const w = [workout('a', '2026-12-22', [ex('bench', 'external', [...n(3), set(40, 10, 'warmup'), set(null, null), set(null, null, 'normal', { rpe: 8 })])])];
    const rows = Object.fromEntries(weeklyMuscles(w, lookup, today).rows.map((r) => [r.muscle, r.weeks[7]]));
    expect(rows).toEqual({ chest: 3, triceps: 1.5, front_delt: 1.5 });
  });
  it('sets with no weight but known reps count (body weight), and so do time sets', () => {
    expect(countsForMuscles(set(null, 12))).toBe(true);
    expect(countsForMuscles(set(null, null, 'normal', { durationS: 45 }))).toBe(true);
    expect(countsForMuscles(set(60, null))).toBe(false);
    expect(countsForMuscles(set(100, 8, 'drop'))).toBe(true); // drop sets are work for the muscle
    expect(countsForMuscles(set(100, 8, 'failure'))).toBe(true);
    expect(countsForMuscles(set(100, 8, 'warmup'))).toBe(false);
  });
  it('Sunday belongs to the week that ends with it, Monday starts the next', () => {
    const w = [workout('a', '2026-12-20', [ex('bench', 'external', n(2))]), workout('b', '2026-12-21', [ex('bench', 'external', n(1))])];
    const chest = weeklyMuscles(w, lookup, today).rows.find((r) => r.muscle === 'chest')!;
    expect(chest.weeks[6]).toBe(2);
    expect(chest.weeks[7]).toBe(1);
  });
  it('a workout is in the week of its Vilnius day (a late Sunday UTC evening is already Monday in Vilnius)', () => {
    const [input] = overlayProgress([], [stored('x', '2026-12-20T22:30:00.000Z', [{ exerciseId: 'bench', sets: 1 }])], null);
    expect(input.localDate).toBe('2026-12-21');
    expect(weeklyMuscles([input], lookup, today).rows.find((r) => r.muscle === 'chest')!.weeks[7]).toBe(1);
  });
  it('weeks outside the table are not counted', () => {
    const w = [workout('a', '2026-10-26', [ex('bench', 'external', n(5))]), workout('b', '2027-01-04', [ex('bench', 'external', n(5))])];
    expect(weeklyMuscles(w, lookup, today).rows).toEqual([]);
  });
  it('exercises without muscles are counted apart, not lost', () => {
    const w = [workout('a', '2026-12-22', [ex('mystery', 'external', n(4))])];
    const t = weeklyMuscles(w, lookup, today);
    expect(t.rows).toEqual([]);
    expect(t.unassigned[7]).toBe(4);
  });
  it('flags the muscles that get sets from a guessed split', () => {
    const w = [workout('a', '2026-12-22', [ex('press', 'external', n(2)), ex('bench', 'external', n(2))])];
    const by = Object.fromEntries(weeklyMuscles(w, lookup, today).rows.map((r) => [r.muscle, r]));
    expect(by.front_delt.guessed).toBe(true); // press gives it its main sets
    expect(by.side_delt.guessed).toBe(true);
    expect(by.chest.guessed).toBe(false);
  });

  describe('"lagging": the last full week against the owner\'s own average of the 4 full weeks before it', () => {
    // weeks (Mondays): 11-02 11-09 | 11-16 11-23 11-30 12-07 (baseline) | 12-14 (last full week) | 12-21 (now)
    const week = (date: string, k: number) => workout(`w-${date}`, date, [ex('bench', 'external', n(k))]);
    const history = (last: number, now: number) => [week('2026-11-16', 6), week('2026-11-23', 6), week('2026-11-30', 6), week('2026-12-07', 6), week('2026-12-14', last), week('2026-12-21', now)];
    const chest = (w: ProgressWorkout[]) => weeklyMuscles(w, lookup, today).rows.find((r) => r.muscle === 'chest')!;

    it('is lagging when the last full week is below half of the average', () => {
      const r = chest(history(2, 5));
      expect(r.baseline).toBe(6);
      expect(r.status).toBe('lagging'); // 2 < 3
      expect(r.weeks.slice(2)).toEqual([6, 6, 6, 6, 2, 5]);
    });
    it('exactly half is not lagging', () => {
      expect(chest(history(3, 0)).status).toBe('ok');
    });
    it('the current week so far is shown but never judged', () => {
      expect(chest(history(6, 0)).status).toBe('ok');
    });
    it('a muscle that is trained rarely (average under 4 sets) is not lagging', () => {
      const w = [week('2026-11-16', 2), week('2026-11-23', 2), week('2026-11-30', 2), week('2026-12-07', 2)];
      const r = chest(w);
      expect(r.baseline).toBe(2);
      expect(r.status).toBe('ok');
    });
    it('without 4 full weeks of history before the last week there is no judgement', () => {
      const w = [week('2026-11-30', 6), week('2026-12-07', 6), week('2026-12-14', 0)];
      const r = chest(w);
      expect(r.baseline).toBeNull();
      expect(r.status).toBe('unknown');
    });
    it('a week with no sets inside a long history counts as 0 in the average', () => {
      const w = [week('2026-11-02', 8), week('2026-11-16', 8), week('2026-11-30', 8), week('2026-12-14', 1)];
      const r = chest(w);
      expect(r.baseline).toBe(4); // (8 + 0 + 8 + 0) / 4: 11-16 and 11-30 are in, 11-23 and 12-07 are empty
      expect(r.status).toBe('lagging'); // 1 < 2
    });
  });
});

function stored(id: string, startedAt: string, items: { exerciseId: string; sets: number; kind?: 'strength' | 'time'; loadKind?: string }[], phase: StoredWorkout['phase'] = 'finished'): StoredWorkout {
  return {
    format: 1, version: 1, writeId: 'x', id, userId: 'u', name: 'Test', routineId: null, startedAt, endedAt: startedAt, phase, sessionRpe: null, note: '',
    exercises: items.map((it, i) => ({
      id: `${id}-e${i}`, exerciseId: it.exerciseId, kind: it.kind ?? 'strength', loadKind: it.loadKind ?? 'external', supersetGroup: null, note: '', pain: false,
      sets: [
        ...Array.from({ length: it.sets }, (_, k) => ({ id: `${id}-e${i}-s${k}`, type: 'normal' as const, weight: 60, reps: 10, durationS: null, rpe: null, done: true, completedAt: startedAt })),
        { id: `${id}-e${i}-u`, type: 'normal' as const, weight: 200, reps: 10, durationS: null, rpe: null, done: false, completedAt: null }, // not ticked: not done
      ],
    })),
    send: null, cancelledAt: null, savedAt: startedAt,
  };
}

describe('the phone\'s own workouts', () => {
  const server = [workout('s1', '2026-12-01', [ex('bench', 'external', [set(60, 10)])]), workout('s2', '2026-12-08', [ex('bench', 'external', [set(62.5, 10)])])];
  const queue = (entries: { kind: string; target: string; deleted: boolean }[]) => ({ format: 1, known: {}, entries: entries.map((e) => ({ kind: e.kind, target: e.target, payload: { deleted: e.deleted } })) }) as unknown as QueueDoc;

  it('adds a finished workout that has not been sent, with only its ticked sets', () => {
    const out = overlayProgress(server, [stored('p1', '2026-12-15T08:00:00.000Z', [{ exerciseId: 'bench', sets: 2 }])], null);
    expect(out.map((w) => w.id).sort()).toEqual(['p1', 's1', 's2']);
    expect(out.find((w) => w.id === 'p1')!.exercises[0].sets).toHaveLength(2);
  });
  it('an unsent edit replaces the server version of the same workout', () => {
    const out = overlayProgress(server, [stored('s2', '2026-12-08T08:00:00.000Z', [{ exerciseId: 'bench', sets: 1 }])], null);
    expect(out.filter((w) => w.id === 's2')).toHaveLength(1);
    expect(out.find((w) => w.id === 's2')!.exercises[0].sets[0].weight).toBe(60);
  });
  it('a workout in progress or cancelled is not progress', () => {
    const out = overlayProgress(server, [stored('a', '2026-12-15T08:00:00.000Z', [{ exerciseId: 'bench', sets: 2 }], 'active'), stored('c', '2026-12-15T08:00:00.000Z', [{ exerciseId: 'bench', sets: 2 }], 'cancelled'), stored('d', '2026-12-15T08:00:00.000Z', [{ exerciseId: 'bench', sets: 2 }], 'editing')], null);
    expect(out.map((w) => w.id).sort()).toEqual(['s1', 's2']);
  });
  it('a delete that waits to be sent hides the workout at once; a waiting restore adds nothing', () => {
    expect(overlayProgress(server, [], queue([{ kind: 'wdelete', target: 's1', deleted: true }])).map((w) => w.id)).toEqual(['s2']);
    expect(overlayProgress(server, [], queue([{ kind: 'wdelete', target: 's1', deleted: true }, { kind: 'wdelete', target: 's1', deleted: false }])).map((w) => w.id)).toEqual(['s1', 's2']);
  });
  it('an unsent workout whose delete waits is hidden too', () => {
    expect(overlayProgress([], [stored('p1', '2026-12-15T08:00:00.000Z', [{ exerciseId: 'bench', sets: 2 }])], queue([{ kind: 'wdelete', target: 'p1', deleted: true }]))).toEqual([]);
  });
  it('a workout with nothing ticked adds nothing', () => {
    expect(overlayProgress([], [stored('p1', '2026-12-15T08:00:00.000Z', [{ exerciseId: 'bench', sets: 0 }])], null)).toEqual([]);
  });
});

describe('joining what the server answered', () => {
  const exercises = [{ id: 'bench', kind: 'strength', load_kind: 'external' }, { id: 'run', kind: 'cardio', load_kind: 'none' }, { id: 'plank', kind: 'time', load_kind: 'bodyweight' }];
  const workouts = [{ id: 'w', local_date: '2026-12-01', started_at: '2026-12-01T08:00:00Z' }];
  it('joins sets to entries and entries to workouts, in position order, with unknowns as null', () => {
    const entries = [
      { id: 'e2', workout_id: 'w', exercise_id: 'plank', position: 1 },
      { id: 'e1', workout_id: 'w', exercise_id: 'bench', position: 0 },
      { id: 'e3', workout_id: 'w', exercise_id: 'run', position: 2 },
      { id: 'e4', workout_id: 'w', exercise_id: 'gone', position: 3 },
    ];
    const sets = [
      { workout_exercise_id: 'e1', position: 1, set_type: 'normal' as const, weight_kg: '65.00', reps: null, duration_s: null, rpe: null },
      { workout_exercise_id: 'e1', position: 0, set_type: 'warmup' as const, weight_kg: '40', reps: 10, duration_s: null, rpe: '7.5' },
      { workout_exercise_id: 'e2', position: 0, set_type: 'normal' as const, weight_kg: null, reps: null, duration_s: 60, rpe: null },
    ];
    const [w] = buildProgressInput(exercises, workouts, entries, sets);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['bench', 'plank']); // cardio and an unknown exercise are left out
    expect(w.exercises[0].sets).toEqual([
      { type: 'warmup', weight: 40, reps: 10, durationS: null, rpe: 7.5 },
      { type: 'normal', weight: 65, reps: null, durationS: null, rpe: null },
    ]);
    expect(w.exercises[1]).toMatchObject({ kind: 'time', loadKind: 'bodyweight' });
  });
  it('carries the workout name for the exercise card history (none when the workout has none)', () => {
    const wk = (id: string, name: string | null) => ({ id, local_date: '2026-12-01', started_at: '2026-12-01T10:00:00Z', name });
    const [a, b] = buildProgressInput([{ id: 'bench', kind: 'strength', load_kind: 'external' }], [wk('a', 'Krūtinės diena'), wk('b', null)], [], []);
    expect(a.name).toBe('Krūtinės diena');
    expect(b.name).toBeUndefined();
  });
});

describe('the muscles of the exercises, as the server answers', () => {
  it('groups them by exercise, shares as numbers, and marks an exercise whose split is a guess', () => {
    const out = buildMuscleShares([
      { exercise_id: 'a', muscle: 'chest', share: '1.0', needs_review: false },
      { exercise_id: 'a', muscle: 'triceps', share: 0.5, needs_review: false },
      { exercise_id: 'b', muscle: 'front_delt', share: 1, needs_review: false },
      { exercise_id: 'b', muscle: 'side_delt', share: '0.5', needs_review: true },
    ]);
    expect(out.a).toEqual({ shares: [['chest', 1], ['triceps', 0.5]], guessed: false });
    expect(out.b).toEqual({ shares: [['front_delt', 1], ['side_delt', 0.5]], guessed: true });
    expect(out.c).toBeUndefined();
  });
});
