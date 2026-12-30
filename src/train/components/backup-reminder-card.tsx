import { useRouter } from 'expo-router';



import { useBackupState, setBackupState } from '../data/backup-state';
import { backupReminder, snoozeUntil } from '../domain/backup-reminder';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted } from './ui';
import { Notice } from '@/components/notice';

/** On "Šiandien": a copy of the data was not saved from this phone for over 7 days (or never). */
export function BackupReminderCard() {
  const router = useRouter();
  const st = useBackupState();
  const r = backupReminder(st.lastSavedAt, st.snoozedUntil, new Date());
  if (!r.show) return null;
  return (
    <Card label={lt.backupReminder.title}>
      <Notice tone="unclear" variant="bodyStrong" role="alert">{lt.backupReminder.title}</Notice>
      <Muted>{r.daysAgo === null ? lt.backupReminder.never : lt.backupReminder.old(r.daysAgo)}</Muted>
      <Btn variant="primary" label={lt.backupReminder.open} onPress={() => router.navigate('/train/nustatymai')} />
      <Btn label={lt.backupReminder.later} onPress={() => setBackupState({ snoozedUntil: snoozeUntil(new Date()) })} />
    </Card>
  );
}
