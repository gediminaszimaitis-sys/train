import { useEffect, useRef } from 'react';

import type { ExerciseVideoProps } from './exercise-video-types';

/**
 * The looping exercise video. Muted and inline (iPhone plays nothing else on its own), no controls, no sound, not focusable.
 * It is mounted only while the card is open, so nothing is downloaded before that.
 */
export function ExerciseVideo({ src, label, visible, paused, onPlaying, onFailed }: ExerciseVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true; // React sets the attribute late; iPhone wants the property before play()
    if (paused) {
      v.pause();
      return;
    }
    const started = v.play();
    if (started) started.catch(() => onFailed());
  }, [paused, src, onFailed]);
  return (
    <video
      ref={ref}
      src={src}
      loop
      muted
      playsInline
      autoPlay
      preload="auto"
      disablePictureInPicture
      disableRemotePlayback
      tabIndex={-1}
      aria-label={label}
      onPlaying={onPlaying}
      onError={onFailed}
      style={visible ? { display: 'block', width: '100%', maxWidth: 360, aspectRatio: '1 / 1', margin: '0 auto', borderRadius: 12 } : { position: 'absolute', top: 0, left: 0, width: '100%', opacity: 0, pointerEvents: 'none' }}
    />
  );
}
