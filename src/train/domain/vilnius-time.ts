/**
 * Europe/Vilnius wall-clock time to a UTC instant, without any platform time zone database.
 * EET (UTC+2) in winter, EEST (UTC+3) from the last Sunday of March 01:00 UTC to the last Sunday of October 01:00 UTC.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HOUR = 3600_000;

function lastSunday(year: number, monthIndex: number): number {
  const dow = new Date(Date.UTC(year, monthIndex, 31)).getUTCDay(); // March and October have 31 days
  return 31 - dow;
}
const dstStart = (y: number) => Date.UTC(y, 2, lastSunday(y, 2), 1, 0);
const dstEnd = (y: number) => Date.UTC(y, 9, lastSunday(y, 9), 1, 0);

export type LocalTime = { utc: string; note: 'ok' | 'gap' | 'ambiguous' };

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + ':00Z';

export function vilniusToUtc(y: number, mo: number, d: number, h: number, mi: number): LocalTime {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const winter = wall - 2 * HOUR;
  const summer = wall - 3 * HOUR;
  const winterValid = winter < dstStart(y) || winter >= dstEnd(y);
  const summerValid = summer >= dstStart(y) && summer < dstEnd(y);
  if (winterValid && summerValid) return { utc: iso(summer), note: 'ambiguous' }; // the first of the two times
  if (summerValid) return { utc: iso(summer), note: 'ok' };
  if (winterValid) return { utc: iso(winter), note: 'ok' };
  return { utc: iso(winter), note: 'gap' }; // the hour that does not exist moves forward by one hour
}

/** The local calendar day (Europe/Vilnius) of a UTC instant. */
export function localDateOf(utcIso: string): string {
  const ms = Date.parse(utcIso);
  const y = new Date(ms).getUTCFullYear();
  const offset = ms >= dstStart(y) && ms < dstEnd(y) ? 3 : 2;
  const local = new Date(ms + offset * HOUR);
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`;
}

/** "30 Mar 2026, 06:30" as Hevy writes it. Returns null for anything else. */
export function parseHevyTime(text: string): LocalTime | null {
  const m = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4}), (\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const mo = MONTHS.indexOf(m[2]) + 1;
  const [y, d, h, mi] = [Number(m[3]), Number(m[1]), Number(m[4]), Number(m[5])];
  if (mo === 0 || y < 1990 || y > 2100 || h > 23 || mi > 59) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return vilniusToUtc(y, mo, d, h, mi);
}

/** The same day and minute as Hevy wrote it, e.g. `2026-03-30T06:30`: the workout key does not depend on any time zone rule. */
export function hevyKeyOf(text: string): string | null {
  const m = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4}), (\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const mo = MONTHS.indexOf(m[2]) + 1;
  if (mo === 0) return null;
  return `${m[3]}-${pad(mo)}-${pad(Number(m[1]))}T${pad(Number(m[4]))}:${m[5]}`;
}
