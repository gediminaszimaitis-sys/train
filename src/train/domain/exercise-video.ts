/**
 * Which exercises have a looping video (TR-1.11) and where its file is. The files live in `public/media/exercises/` and are never in the
 * service worker cache (see `scripts/postbuild-web.mjs`). A test keeps this list in step with `data/train/video/*.json`.
 */
export const EXERCISE_VIDEOS: Readonly<Record<string, string>> = {
  '7336766f-913e-58c6-9fcc-f4937f60a3ac': 'bench-press-barbell',
  '12e352b0-e2e5-52bc-aa5f-960c7d6f87d8': 'lat-pulldown-cable',
  '0ad4341b-683a-5178-80a4-7aa16006f3a4': 'leg-press-machine',
};

export type VideoTheme = 'light' | 'dark';

/** The address of the video file for this exercise and theme, or null when the exercise has no video. */
export function videoUrl(exerciseId: string, theme: VideoTheme): string | null {
  const slug = EXERCISE_VIDEOS[exerciseId];
  return slug ? `/media/exercises/${slug}-${theme}.mp4` : null;
}

export type MediaMode = 'video' | 'figure';

/**
 * What the top of the exercise card shows. The muscle figure is the fallback for every case where the video cannot or should not play:
 * no video for this exercise, no connection (nothing is kept for offline), the phone asks for less motion, or the video failed.
 */
export function mediaMode(x: { hasVideo: boolean; online: boolean; reducedMotion: boolean; failed: boolean }): MediaMode {
  return x.hasVideo && x.online && !x.reducedMotion && !x.failed ? 'video' : 'figure';
}
