import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ExerciseMedia } from '../components/exercise-media';
import { EXERCISE_VIDEOS, mediaMode, videoUrl } from '../domain/exercise-video';

// The phone-side video is replaced by a stand-in that shows what it was given and lets a test say "it plays" or "it failed".
type Given = { src: string; label: string; visible: boolean; paused: boolean; onPlaying: () => void; onFailed: () => void };
let last: Given | null = null;
let mockMounts = 0;
jest.mock('@/platform/exercise-video', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ExerciseVideo: (p: Given) => {
      useEffect(() => { mockMounts += 1; }, []);
      last = p;
      return <Text testID="fake-video" accessibilityLabel={p.label}>{`${p.src}|${p.visible ? 'shown' : 'hidden'}|${p.paused ? 'paused' : 'moving'}`}</Text>;
    },
  };
});
let mockOnline = true;
jest.mock('@/platform/network', () => ({ isOnline: () => mockOnline, onOnline: () => () => {} }));
let mockReduced = false;
jest.mock('@/platform/reduced-motion', () => ({ useReducedMotion: () => mockReduced }));

const BENCH = '7336766f-913e-58c6-9fcc-f4937f60a3ac';
const MUSCLES = [{ muscle: 'chest', share: 1 }];
const show = async (id = BENCH) => render(<ExerciseMedia exerciseId={id} name="Štangos spaudimas gulint" muscles={MUSCLES} />);

beforeEach(() => { mockOnline = true; mockReduced = false; last = null; mockMounts = 0; });

/** Name-based UUID (version 5), the same rule as scripts/make-exercise-seed.mjs. */
function exerciseId(hevyName: string): string {
  const ns = Buffer.from('6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11'.replaceAll('-', ''), 'hex');
  const h = createHash('sha1').update(ns).update(Buffer.from('exercise:' + hevyName)).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

describe('which exercises have a video', () => {
  it('the list matches the descriptions in data/train/video (same exercise id as the database seed)', () => {
    const dir = join(__dirname, '../../../data/train/video');
    const expected: Record<string, string> = {};
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const spec = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      expected[exerciseId(spec.exercise)] = spec.slug;
    }
    expect(EXERCISE_VIDEOS).toEqual(expected);
  });

  it('gives a file per theme, or nothing for an exercise without a video', () => {
    expect(videoUrl(BENCH, 'light')).toBe('/media/exercises/bench-press-barbell-light.mp4');
    expect(videoUrl(BENCH, 'dark')).toBe('/media/exercises/bench-press-barbell-dark.mp4');
    expect(videoUrl('other', 'light')).toBeNull();
  });
});

describe('what the top of the card shows', () => {
  const base = { hasVideo: true, online: true, reducedMotion: false, failed: false };
  it('the video only when nothing speaks against it', () => {
    expect(mediaMode(base)).toBe('video');
    expect(mediaMode({ ...base, hasVideo: false })).toBe('figure');
    expect(mediaMode({ ...base, online: false })).toBe('figure');
    expect(mediaMode({ ...base, reducedMotion: true })).toBe('figure');
    expect(mediaMode({ ...base, failed: true })).toBe('figure');
  });
});

describe('ExerciseMedia', () => {
  it('no video for this exercise: the muscle figure only, nothing is requested', async () => {
    await show('unknown');
    expect(screen.getByTestId('muscle-figure-front', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('fake-video')).toBeNull();
    expect(mockMounts).toBe(0);
  });

  it('keeps the figure while the video loads, then swaps to the video once it moves', async () => {
    await show();
    expect(screen.getByTestId('fake-video').props.children).toBe('/media/exercises/bench-press-barbell-light.mp4|hidden|moving');
    expect(screen.getByTestId('fake-video').props.accessibilityLabel).toContain('Štangos spaudimas gulint');
    expect(screen.getByTestId('muscle-figure-front', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('Sustabdyti video')).toBeNull();
    await act(async () => last!.onPlaying());
    expect(screen.queryByTestId('muscle-figure-front', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('fake-video').props.children).toContain('|shown|');
    expect(screen.getByText('Sustabdyti video')).toBeTruthy();
  });

  it('the pause button stops and resumes it', async () => {
    await show();
    await act(async () => last!.onPlaying());
    await fireEvent.press(screen.getByText('Sustabdyti video'));
    expect(screen.getByTestId('fake-video').props.children).toContain('|paused');
    await fireEvent.press(screen.getByText('Paleisti video'));
    expect(screen.getByTestId('fake-video').props.children).toContain('|moving');
  });

  it('a video that fails brings the figure back and stops asking for it', async () => {
    await show();
    await act(async () => last!.onPlaying());
    await act(async () => last!.onFailed());
    expect(screen.getByTestId('muscle-figure-front', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('fake-video')).toBeNull();
  });

  it('no connection when the card opens: figure, and the video is not requested', async () => {
    mockOnline = false;
    await show();
    expect(screen.getByTestId('muscle-figure-front', { includeHiddenElements: true })).toBeTruthy();
    expect(mockMounts).toBe(0);
  });

  it('the phone asks for less motion: figure, and the video is not requested', async () => {
    mockReduced = true;
    await show();
    expect(screen.getByTestId('muscle-figure-front', { includeHiddenElements: true })).toBeTruthy();
    expect(mockMounts).toBe(0);
  });
});
