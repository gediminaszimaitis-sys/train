import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/screen';
import { EditWorkoutView } from '@/train/components/edit-workout-view';
import { NotConnected } from '@/train/components/not-connected';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

/** Changing a finished workout. The address carries the workout's id: /train/taisyti?id=... */
export default function EditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (getSupabase() === null || !id) {
    return (
      <Screen title={lt.edit.title}>
        <NotConnected />
      </Screen>
    );
  }
  return (
    <Screen title={lt.edit.title}>
      <EditWorkoutView id={String(id)} />
    </Screen>
  );
}
