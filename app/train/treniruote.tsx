import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { LiveRestBar } from '@/train/components/live-rest-bar';
import { LiveWorkoutView } from '@/train/components/live-workout-view';
import { NotConnected } from '@/train/components/not-connected';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

/** The real workout, kept on the phone. Without a database address there is nothing to record. */
export default function WorkoutScreen() {
  if (getSupabase() === null) {
    return (
      <Screen title={lt.screens.workout.title}>
        <NotConnected />
      </Screen>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <LiveRestBar />
      <Screen title={lt.screens.workout.title}>
        <LiveWorkoutView />
      </Screen>
    </View>
  );
}
