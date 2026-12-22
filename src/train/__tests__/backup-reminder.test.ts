import { backupReminder, snoozeUntil } from '../domain/backup-reminder';

const now = new Date('2026-12-21T12:00:00Z');
const ago = (d: number, extraMs = 0) => new Date(now.getTime() - d * 86_400_000 - extraMs).toISOString();

describe('backup reminder', () => {
  it('shows when no copy was ever saved', () => {
    expect(backupReminder(null, null, now)).toEqual({ show: true, daysAgo: null });
  });
  it('is quiet for a copy up to 7 days old', () => {
    expect(backupReminder(ago(0), null, now)).toEqual({ show: false });
    expect(backupReminder(ago(6), null, now)).toEqual({ show: false });
    expect(backupReminder(ago(7), null, now)).toEqual({ show: false });
  });
  it('shows for a copy older than 7 days, with the number of days', () => {
    expect(backupReminder(ago(7, 1000), null, now)).toEqual({ show: true, daysAgo: 7 });
    expect(backupReminder(ago(30), null, now)).toEqual({ show: true, daysAgo: 30 });
  });
  it('treats an unreadable or future date as unknown and shows', () => {
    expect(backupReminder('rubbish', null, now)).toEqual({ show: true, daysAgo: null });
    expect(backupReminder(ago(-3), null, now)).toEqual({ show: true, daysAgo: null });
  });
  it('stays away after "Vėliau" for a day only', () => {
    const until = snoozeUntil(now);
    expect(backupReminder(null, until, now)).toEqual({ show: false });
    expect(backupReminder(null, until, new Date(now.getTime() + 25 * 3_600_000))).toEqual({ show: true, daysAgo: null });
  });
  it('ignores a snooze set absurdly far ahead (wrong clock)', () => {
    expect(backupReminder(null, '2099-01-01T00:00:00Z', now)).toEqual({ show: true, daysAgo: null });
  });
});
