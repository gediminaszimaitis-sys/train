/** The data copy is "due" when the last one is older than this. */
export const BACKUP_DUE_DAYS = 7;
/** After "Vėliau" the reminder stays away for this long. */
export const SNOOZE_HOURS = 24;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function ms(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

export type BackupReminder = { show: false } | { show: true; daysAgo: number | null };

/**
 * `lastIso` – when a copy was last saved from this phone (null: never, or unreadable). `snoozedUntilIso` – "Vėliau".
 * A date in the future (wrong phone clock) counts as unknown, so the reminder is shown rather than hidden for years.
 */
export function backupReminder(lastIso: string | null, snoozedUntilIso: string | null, now: Date): BackupReminder {
  const snooze = ms(snoozedUntilIso);
  if (snooze !== null && snooze > now.getTime() && snooze - now.getTime() <= SNOOZE_HOURS * HOUR_MS) return { show: false };
  const last = ms(lastIso);
  if (last === null || last > now.getTime()) return { show: true, daysAgo: null };
  const days = Math.floor((now.getTime() - last) / DAY_MS);
  return days > BACKUP_DUE_DAYS || (days === BACKUP_DUE_DAYS && now.getTime() - last > BACKUP_DUE_DAYS * DAY_MS)
    ? { show: true, daysAgo: days }
    : { show: false };
}

export function snoozeUntil(now: Date): string {
  return new Date(now.getTime() + SNOOZE_HOURS * HOUR_MS).toISOString();
}
