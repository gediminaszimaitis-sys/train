export type ExerciseVideoProps = {
  src: string;
  /** What a screen reader says about the picture. */
  label: string;
  /** Shown to the person. While false the video loads out of sight, under the muscle figure. */
  visible: boolean;
  paused: boolean;
  /** The first frame is moving. */
  onPlaying: () => void;
  /** The file did not load or the browser refused to play it (for example Low Power Mode). */
  onFailed: () => void;
};
