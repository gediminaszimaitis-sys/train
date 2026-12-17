export const WAKE_TEST_S = 120;

export type WakeTestState =
  | { phase: 'idle' }
  | { phase: 'running'; endsAt: number }
  | { phase: 'done' }
  | { phase: 'lost'; afterS: number }
  | { phase: 'failed'; detail: string };

/** The test counts down from a fixed end time; if the phone ends the lock early, that is reported, not hidden. */
export function wakeTestAt(state: WakeTestState, now: number): WakeTestState {
  if (state.phase === 'running' && now >= state.endsAt) return { phase: 'done' };
  return state;
}

export function wakeTestLost(state: WakeTestState, now: number, startedAt: number): WakeTestState {
  if (state.phase !== 'running') return state;
  return { phase: 'lost', afterS: Math.max(0, Math.round((now - startedAt) / 1000)) };
}
