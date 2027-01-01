import { View } from 'react-native';

import type { MuscleInput } from '../domain/muscle-figure';
import { MuscleFigure } from './muscle-figure';

/**
 * The place at the top of the exercise card for a picture of the exercise. It shows the muscle figure now; a video of the exercise
 * (TR-1.11) goes here later, so the card itself does not change. Nothing else in the card depends on what this shows.
 */
export function ExerciseMedia({ muscles }: { muscles: MuscleInput[] }) {
  if (muscles.length === 0) return null;
  return (
    <View testID="exercise-media">
      <MuscleFigure muscles={muscles} />
    </View>
  );
}
