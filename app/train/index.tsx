import { Screen } from '@/components/screen';
import { BackupReminderCard } from '@/train/components/backup-reminder-card';
import { LiveToday } from '@/train/components/live-start';
import { NotConnected } from '@/train/components/not-connected';
import { TodayRoutines } from '@/train/components/today-routines';
import { UnsentWorkouts } from '@/train/components/unsent-workouts';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

export default function TodayScreen() {
  return (
    <Screen title={lt.screens.today.title}>
      {getSupabase() !== null ? (
        <>
          <UnsentWorkouts />
          <BackupReminderCard />
          <LiveToday />
          <TodayRoutines />
        </>
      ) : (
        <NotConnected />
      )}
    </Screen>
  );
}
