// TR-UI.1 rule: a late font must never move rows under the finger (the lesson of the early-tick fix). When the fonts are slow, the app
// starts with the system font and STAYS with it: it is never rebuilt or restyled when the fonts arrive later.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { FontGate } from '@/theme/font-gate';
import { GIVE_UP_AFTER_MS } from '@/theme/fonts';
import { useCustomFonts } from '@/theme/use-font-gate';

const mockUseFonts = jest.fn();
jest.mock('expo-font', () => ({ useFonts: (...a: unknown[]) => mockUseFonts(...a) }));

let mounts = 0;
let fontFlags: boolean[] = [];

function Rows() {
  const [ticked, setTicked] = useState(false);
  const custom = useCustomFonts();
  fontFlags.push(custom);
  useEffect(() => {
    mounts += 1;
  }, []);
  return (
    <Pressable accessibilityRole="button" onPress={() => setTicked(true)}>
      <Text style={{ color: 'black' }}>{ticked ? 'done' : 'set'}</Text>
    </Pressable>
  );
}

describe('slow fonts', () => {
  beforeEach(() => {
    mounts = 0;
    fontFlags = [];
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it('after the give-up the app keeps its state and the system font when the fonts finally arrive; it is not mounted a second time', async () => {
    mockUseFonts.mockReturnValue([false, null]);
    const ui = () => (
      <FontGate>
        <Rows />
      </FontGate>
    );
    const { rerender } = await render(ui());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS + 10);
    });
    expect(screen.getByText('set')).toBeTruthy();
    expect(mounts).toBe(1);
    await fireEvent.press(screen.getByText('set')); // an early tick, before the fonts arrive
    expect(screen.getByText('done')).toBeTruthy();

    mockUseFonts.mockReturnValue([true, null]); // the fonts arrive late
    await rerender(ui());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(50);
    });
    expect(screen.getByText('done')).toBeTruthy(); // the tick is still there
    expect(mounts).toBe(1); // no rebuild
    expect(fontFlags.every((f) => f === false)).toBe(true); // never switched to the custom fonts
  });

  it('the app is not shown (so nothing can be pressed or moved) while the fonts load; it appears once, with the custom fonts', async () => {
    mockUseFonts.mockReturnValue([false, null]);
    const ui = () => (
      <FontGate>
        <Rows />
      </FontGate>
    );
    const { rerender } = await render(ui());
    expect(screen.queryByText('set')).toBeNull();
    mockUseFonts.mockReturnValue([true, null]);
    await rerender(ui());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByText('set')).toBeTruthy();
    expect(mounts).toBe(1);
    expect(fontFlags.every((f) => f === true)).toBe(true);
  });
});
