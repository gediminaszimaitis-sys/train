import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { authStorage } from '@/platform/auth-storage';
import { AuthGate } from '../components/auth-gate';
import { UpdateBanner } from '../components/update-banner';
import { AuthProvider, SIGNED_IN_MARK } from '../data/auth';
import { SketchProvider, useSketch } from '../data/sketch-store';
import { ActiveWorkoutReporter, UpdateProvider } from '../data/update';
import { workoutStore } from '@/platform/local-store';
import { createWorkoutRepo } from '../data/workout-store';
import { WorkoutsProvider } from '../data/workouts';
import { newWorkout } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';

// The service worker itself is tested in the browser (e2e); here a fake tells the app when a new version is waiting.
const mockPwa = { listener: (_available: boolean) => {}, register: jest.fn() };
jest.mock('@/platform/pwa', () => ({
  registerServiceWorker: () => mockPwa.register(),
  subscribeUpdate: (l: (available: boolean) => void) => {
    mockPwa.listener = l;
    l(false);
    return () => {};
  },
  applyUpdate: jest.fn(),
}));

const mockAuth = {
  getSession: jest.fn(),
  signInWithPassword: jest.fn(),
  signOut: jest.fn().mockResolvedValue({ error: null }),
  onAuthStateChange: jest.fn(),
};
jest.mock('../data/supabase', () => ({ getSupabase: () => ({ auth: mockAuth }), SESSION_KEY: 'train.auth.session' }));

const bannerButton = () => screen.queryByText(lt.update.button);
const newVersionArrives = () => act(async () => mockPwa.listener(true));

function Probe() {
  const sketch = useSketch();
  return (
    <>
      <Text>{sketch.state.draft ? 'treniruote vyksta' : 'treniruotes nera'}</Text>
      <Pressable onPress={() => sketch.start(null)}>
        <Text>pradeti</Text>
      </Pressable>
      <Pressable onPress={() => sketch.discard()}>
        <Text>baigti</Text>
      </Pressable>
    </>
  );
}

/** The same order as app/train/_layout.tsx. */
function App() {
  return (
    <UpdateProvider>
      <UpdateBanner />
      <AuthProvider>
        <AuthGate>
          <SketchProvider>
            <ActiveWorkoutReporter />
            <Probe />
          </SketchProvider>
        </AuthGate>
      </AuthProvider>
    </UpdateProvider>
  );
}

beforeEach(() => {
  authStorage.removeItem(SIGNED_IN_MARK);
  mockPwa.listener = () => {};
  mockPwa.register.mockClear();
  mockAuth.getSession.mockReset().mockResolvedValue({ data: { session: null } });
  mockAuth.onAuthStateChange.mockReset().mockImplementation(() => ({ data: { subscription: { unsubscribe: jest.fn() } } }));
});

describe('new version prompt and a workout kept on the phone', () => {
  it('stays hidden after a reload when the phone holds an active workout', async () => {
    const repo = createWorkoutRepo(workoutStore, 'u-banner');
    const started = await repo.start(newWorkout({ userId: 'u-banner', now: new Date() }));
    expect(started.ok).toBe(true);
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    const view = await render(
      <UpdateProvider>
        <UpdateBanner />
        <SketchProvider>
          <WorkoutsProvider userIdOverride="u-banner" sendOverride={async () => ({ kind: 'later' }) as never}>
            <ActiveWorkoutReporter />
          </WorkoutsProvider>
        </SketchProvider>
      </UpdateProvider>,
    );
    await act(async () => {});
    await newVersionArrives();
    expect(bannerButton()).toBeNull(); // the sketch has no draft, but storage does
    await view.unmount();
  });
});

describe('new version prompt', () => {
  it('is offered on the sign-in screen, where nobody is recording a workout', async () => {
    await render(<App />);
    await act(async () => {});
    expect(screen.getByText(lt.auth.submit)).toBeTruthy(); // the sign-in screen is open
    expect(mockPwa.register).toHaveBeenCalledTimes(1);
    expect(bannerButton()).toBeNull();
    await newVersionArrives();
    expect(bannerButton()).toBeTruthy();
  });

  it('is hidden during a workout and comes back when it is over', async () => {
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    await render(<App />);
    await act(async () => {});
    await newVersionArrives();
    expect(screen.getByText('treniruotes nera')).toBeTruthy();
    expect(bannerButton()).toBeTruthy();

    await fireEvent.press(screen.getByText('pradeti'));
    expect(screen.getByText('treniruote vyksta')).toBeTruthy();
    expect(bannerButton()).toBeNull();

    await fireEvent.press(screen.getByText('baigti'));
    expect(screen.getByText('treniruotes nera')).toBeTruthy();
    expect(bannerButton()).toBeTruthy();
  });

  it('is registered once, above the sign-in gate', async () => {
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    await render(<App />);
    await act(async () => {});
    expect(mockPwa.register).toHaveBeenCalledTimes(1);
  });
});
