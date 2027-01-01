import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ExerciseVideo } from '@/platform/exercise-video';
import { isOnline } from '@/platform/network';
import { useReducedMotion } from '@/platform/reduced-motion';
import { useThemeName } from '@/train/theme/use-theme-name';
import type { MuscleInput } from '../domain/muscle-figure';
import { mediaMode, videoUrl } from '../domain/exercise-video';
import { trainLt as lt } from '../i18n/lt';
import { MuscleFigure } from './muscle-figure';
import { Btn } from './ui';

/**
 * The top of the exercise card: the looping video when the exercise has one, otherwise the muscle figure.
 * The card mounts this only on its overview tab, so the video is requested only when it is opened. The figure stays on screen until the
 * video is really moving, and comes back when there is no connection, the phone asks for less motion, or the video fails.
 */
export function ExerciseMedia({ exerciseId, name, muscles }: { exerciseId: string; name: string; muscles: MuscleInput[] }) {
  const theme = useThemeName();
  const reduced = useReducedMotion();
  const [online] = useState(isOnline); // decided when the card opens; a later drop shows up as a failed video
  const src = videoUrl(exerciseId, theme);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [playingSrc, setPlayingSrc] = useState<string | null>(null);
  const [pausedSrc, setPausedSrc] = useState<string | null>(null); // pausing belongs to one file: another theme starts moving again
  const mode = mediaMode({ hasVideo: src !== null, online, reducedMotion: reduced, failed: src !== null && failedSrc === src });
  const playing = mode === 'video' && playingSrc === src;
  const onFailed = useCallback(() => setFailedSrc(src), [src]);
  const onPlaying = useCallback(() => setPlayingSrc(src), [src]);
  const paused = pausedSrc === src;
  if (muscles.length === 0 && mode === 'figure') return null;
  return (
    <View testID="exercise-media" style={styles.box}>
      {playing ? null : <MuscleFigure muscles={muscles} />}
      {mode === 'video' && src ? (
        <ExerciseVideo key={src} src={src} label={lt.card.videoLabel(name)} visible={playing} paused={paused} onPlaying={onPlaying} onFailed={onFailed} />
      ) : null}
      {playing ? <Btn label={paused ? lt.card.videoPlay : lt.card.videoPause} onPress={() => setPausedSrc(paused ? null : src)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { position: 'relative', gap: 8 } });
