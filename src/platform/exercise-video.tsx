import { useEffect } from 'react';

import type { ExerciseVideoProps } from './exercise-video-types';

/** Phone builds do not play the exercise video yet: the card keeps showing the muscle figure. */
export function ExerciseVideo({ onFailed }: ExerciseVideoProps) {
  useEffect(() => {
    onFailed();
  }, [onFailed]);
  return null;
}
