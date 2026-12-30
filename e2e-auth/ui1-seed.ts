import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect } from '@playwright/test';

import { uuidV5 } from '../src/train/domain/uuid-v5';

// Shared by the TR-UI.1 screenshot and layout specs: a fictional user with a routine (strength + running) and four finished workouts.
export const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
export const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
export const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
export const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
export const RUN = uuidV5('exercise:Running', SEED);
export const ROUTINE = 'Jėga ir bėgimas';
export const created: string[] = [];

export async function seed() {
  const email = `shots-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  created.push(data.user!.id);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const r = await owner.rpc('train_save_routine', {
    p: {
      change_id: randomUUID(), base_revision: null, routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [
        { id: randomUUID(), exercise_id: BENCH, position: 0, sets: 3, superset_group: null, note: null },
        { id: randomUUID(), exercise_id: RUN, position: 1, sets: null, superset_group: null, note: null },
      ],
    },
  });
  expect(r.error).toBeNull();
  // four finished workouts on different weeks: the history and the progress have something to show
  const days = ['2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01'];
  for (const [i, day] of days.entries()) {
    const w = await owner.rpc('train_save_workout', {
      p: {
        change_id: randomUUID(), base_revision: null,
        workout: { id: randomUUID(), name: ROUTINE, status: 'done', started_at: `${day}T15:00:00Z`, ended_at: `${day}T16:00:00Z`, session_rpe: 7, note: null, source: 'train', external_key: null, import_id: null },
        exercises: [{
          id: randomUUID(), exercise_id: BENCH, pain: false,
          sets: [0, 1, 2].map((k) => ({ id: randomUUID(), set_type: 'normal', weight_kg: 60 + i * 2.5, reps: 8 - k, rpe: 7 + k * 0.5, completed_at: `${day}T15:${10 + k * 4}:00Z` })),
        }],
        cardio: i % 2 === 0 ? [{ id: randomUUID(), exercise_id: RUN, type: 'easy', started_at: `${day}T15:40:00Z`, duration_s: 1500 + i * 60, distance_m: 4200, avg_hr: 148, max_hr: 171, rpe: 6 }] : [],
      },
    });
    expect(w.error).toBeNull();
  }
  return email;
}

