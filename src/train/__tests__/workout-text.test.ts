import { workoutText, type TextWorkout } from '../domain/workout-text';
import { textFromDetail, textFromRecord } from '../domain/workout-text-adapt';
import type { ExerciseName, WorkoutDetail } from '../domain/history';

const set = (weight: number | null, reps: number | null, rpe: number | null = null, type = 'normal', durationS: number | null = null) => ({ type, weight, reps, rpe, durationS });

// Fictional workout: 2026-12-22 18:05-19:02 Vilnius (UTC+2).
const base: TextWorkout = {
  name: 'Stūmimo diena', startedAt: '2026-12-22T16:05:00Z', endedAt: '2026-12-22T17:02:00Z', sessionRpe: 8, note: 'petys šiek tiek tempė.',
  exercises: [
    { name: 'Štangos spaudimas gulint', loadKind: 'external', pain: false,
      sets: [set(40, 10, null, 'warmup'), set(60, 8, 7), set(65, 6, 8), set(65, 5, 9)],
      previous: { date: '2026-12-15', sets: [set(60, 8), set(62.5, 6), set(62.5, 6)] } },
    { name: 'Atsispaudimai su pagalba', loadKind: 'assisted', pain: false, sets: [set(20, 12), set(20, 10)] },
    { name: 'Lenta', loadKind: 'none', pain: true, sets: [set(null, null, null, 'normal', 45)] },
  ],
  cardio: [{ name: 'Bėgimas', nameEn: 'Running', type: 'easy', durationS: 1690, distanceM: 5200, avgHr: 148, maxHr: 171, rpe: 6 }],
};

describe('the text of a workout', () => {
  it('is the approved example', () => {
    expect(workoutText(base)).toBe(`Treniruotė: Stūmimo diena
2026-12-22 (antradienis) · 18:05–19:02 · 57 min · sesijos RPE 8
Svoriai kg; hanteliams – vienos rankos svoris.

1. Štangos spaudimas gulint
   apšilimas: 40 × 10
   1) 60 × 8 · RPE 7
   2) 65 × 6 · RPE 8
   3) 65 × 5 · RPE 9
   Praėjusį kartą (2026-12-15): 60 × 8, 62,5 × 6, 62,5 × 6

2. Atsispaudimai su pagalba (pagalba 20 kg, ne krūvis)
   1) 12
   2) 10

3. Lenta ⚠ skausmas
   1) 45 s

Kardio: bėgimas · lengvas · 5,2 km · 28:10 · tempas 5:25 /km · pulsas vid. 148, maks. 171 · RPE 6
Pastaba: petys šiek tiek tempė.
`);
  });

  it('never writes an unknown value as 0', () => {
    const w: TextWorkout = { ...base, sessionRpe: null, endedAt: null, note: null, cardio: [], exercises: [
      { name: 'Prisitraukimai', loadKind: 'bodyweight', pain: false, sets: [set(null, null)] },
      { name: 'Spaudimas', loadKind: 'external', pain: false, sets: [set(null, 8), set(50, null)] },
    ] };
    const text = workoutText(w);
    expect(text).toContain('   1) –\n'); // nothing known: a dash, no number
    expect(text).toContain('   1) – × 8');
    expect(text).toContain('   2) 50 × –');
    expect(text).not.toMatch(/\b0 ×|× 0\b|RPE 0|\b0 kg/);
    expect(text).not.toContain('sesijos RPE');
    expect(text).not.toContain('min');
  });

  it('bodyweight: added load has a plus, no load is just the repetitions', () => {
    const text = workoutText({ ...base, cardio: [], note: null, exercises: [{ name: 'Prisitraukimai', loadKind: 'bodyweight', pain: false, sets: [set(0, 10), set(10, 6)] }] });
    expect(text).toContain('   1) 10\n');
    expect(text).toContain('   2) +10 kg × 6');
  });

  it('assisted weights that differ are written per set, still marked as not a load', () => {
    const text = workoutText({ ...base, cardio: [], note: null, exercises: [{ name: 'Prisitraukimai su pagalba', loadKind: 'assisted', pain: false, sets: [set(30, 8), set(20, 6)] }] });
    expect(text).toContain('(pagalbos svoris, ne krūvis)');
    expect(text).toContain('   1) pagalba 30 kg × 8');
    expect(text).toContain('   2) pagalba 20 kg × 6');
  });

  it('drop sets and failure are named; warm-ups do not take a number', () => {
    const text = workoutText({ ...base, cardio: [], note: null, exercises: [{ name: 'X', loadKind: 'external', pain: false, sets: [set(20, 10, null, 'warmup'), set(60, 8), set(50, 8, null, 'drop'), set(40, 12, 10, 'failure')] }] });
    expect(text).toContain('   apšilimas: 20 × 10\n   1) 60 × 8\n   2) 50 × 8 · drop\n   3) 40 × 12 · RPE 10 · iki nesėkmės');
  });

  it('cycling shows speed; a cardio record with no distance has no pace; no suggestions or diagnosis', () => {
    const text = workoutText({ ...base, exercises: [], note: null, cardio: [
      { name: 'Dviratis', nameEn: 'Cycling', type: null, durationS: 3600, distanceM: 25000, avgHr: null, maxHr: null, rpe: null },
      { name: 'Ėjimas', nameEn: 'Walking', type: null, durationS: 1800, distanceM: null, avgHr: 100, maxHr: null, rpe: null },
    ] });
    expect(text).toContain('Kardio: dviratis · 25 km · 1:00:00 · greitis 25 km/val.');
    expect(text).toContain('Kardio: ėjimas · 30:00 · pulsas vid. 100\n');
    expect(text).not.toMatch(/tempas|siūlo|diagnoz|patar/i);
  });

  it('a workout without a name still reads', () => {
    expect(workoutText({ ...base, name: null, exercises: [], cardio: [], note: null }).split('\n')[0]).toBe('Treniruotė: –');
  });
});

describe('the text from the app\'s own data', () => {
  const names = new Map<string, ExerciseName>([
    ['bench', { id: 'bench', name: 'Štangos spaudimas gulint', kind: 'strength', loadKind: 'external', stepKg: null, aliases: [] }],
    ['run', { id: 'run', name: 'Bėgimas', kind: 'cardio', loadKind: 'none', stepKg: null, aliases: [], nameEn: 'Running' }],
  ]);
  const detail: WorkoutDetail = {
    kind: 'workout', id: 'w1', revision: 1, name: 'Fiktyvi', local_date: '2026-12-22', started_at: '2026-12-22T16:05:00Z', ended_at: '2026-12-22T17:02:00Z',
    session_rpe: null, note: null, source: 'train',
    exercises: [{ id: 'e1', exercise_id: 'bench', position: 0, superset_group: null, note: null, pain: false, sets: [{ id: 's1', position: 0, set_type: 'normal', weight_kg: 60, reps: 8, duration_s: null, rpe: null }] }],
    cardio: [{ id: 'c1', exercise_id: 'run', type: null, started_at: '2026-12-22T17:00:00Z', duration_s: 600, distance_m: 2000, avg_hr: null, max_hr: null, rpe: null }],
  };
  it('a workout read from the server', () => {
    const text = workoutText(textFromDetail(detail, names));
    expect(text).toContain('1. Štangos spaudimas gulint\n   1) 60 × 8\n');
    expect(text).toContain('Kardio: bėgimas · 2 km · 10:00 · tempas 5:00 /km');
  });
  it('an exercise the list does not know is named as unknown, not left empty', () => {
    const d = { ...detail, exercises: [{ ...detail.exercises[0], exercise_id: 'zzz' }] };
    expect(workoutText(textFromDetail(d, names))).toMatch(/1\. \S/);
  });
  it('the previous time of a just-finished workout is not itself', () => {
    const rec = {
      id: 'w1', name: 'Fiktyvi', startedAt: '2026-12-22T16:05:00Z', endedAt: '2026-12-22T17:02:00Z', sessionRpe: null, note: '', cardio: [],
      exercises: [{ id: 'e1', exerciseId: 'bench', kind: 'strength', loadKind: 'external', supersetGroup: null, note: '', pain: false,
        sets: [{ id: 's1', type: 'normal', weight: 60, reps: 8, durationS: null, rpe: null, done: true, completedAt: null }, { id: 's2', type: 'normal', weight: 70, reps: 1, durationS: null, rpe: null, done: false, completedAt: null }] }],
    } as never;
    const own = new Map([['bench', { at: '2026-12-22T16:05:00Z', localDate: '2026-12-22', workoutId: 'w1', sets: [{ type: 'normal' as const, weight: 60, reps: 8, durationS: null, rpe: null }] }]]);
    expect(workoutText(textFromRecord(rec, names, own))).not.toContain('Praėjusį kartą');
    const older = new Map([['bench', { at: '2026-12-15T16:00:00Z', localDate: '2026-12-15', workoutId: 'w0', sets: [{ type: 'normal' as const, weight: 55, reps: 8, durationS: null, rpe: null }] }]]);
    const text = workoutText(textFromRecord(rec, names, older));
    expect(text).toContain('Praėjusį kartą (2026-12-15): 55 × 8');
    expect(text).not.toContain('70'); // the unticked set is not in the text
  });
});
