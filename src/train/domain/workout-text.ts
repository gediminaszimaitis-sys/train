/**
 * The text of a workout (L10): one clear text to paste into any AI chat. Pure: the numbers come in, the text goes out.
 * Rules: an unknown value is left out or written "–", never 0; warm-up sets are marked; an assisted weight is told not to be
 * a load; pain is visible; no suggestions and no diagnosis.
 */
import { trainLt as lt } from '../i18n/lt';
import { cardioKindOf, cardioMetricKind, formatDuration, formatPace, formatSpeed, paceSecPerKm, speedKmh } from './cardio';
import { formatVilniusDateTime } from './history';
import { formatDecimal } from './numbers';

const t = lt.workoutText;

export type TextSet = { type: string; weight: number | null; reps: number | null; durationS: number | null; rpe: number | null };
export type TextExercise = {
  name: string;
  loadKind: string;
  pain: boolean;
  note?: string | null;
  sets: TextSet[];
  /** The previous workout of this exercise (the sets of its working part), when known. */
  previous?: { date: string | null; sets: TextSet[] } | null;
};
export type TextCardio = {
  name: string;
  nameEn?: string | null;
  type: string | null;
  durationS: number | null;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  rpe: number | null;
};
export type TextWorkout = {
  name: string | null;
  startedAt: string;
  endedAt: string | null;
  sessionRpe: number | null;
  note: string | null;
  exercises: TextExercise[];
  cardio: TextCardio[];
};

const rpeText = (v: number | null): string | null => (v === null ? null : `RPE ${formatDecimal(v)}`);
const kg = (n: number): string => `${formatDecimal(n)} kg`;

/** "2026-12-22 (antradienis)" from a Vilnius date. */
function dateWithWeekday(localDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
  return `${localDate} (${t.weekdays[dow]})`;
}

/** What the set lifts or does, without the RPE and the kind of set. `assistInHeading`: the assisted weight is written once, above the sets. */
export function loadText(s: TextSet, loadKind: string, assistInHeading = false): string {
  if (s.weight === null && s.reps === null && s.durationS !== null) return `${s.durationS} s`;
  const reps = s.reps === null ? '–' : String(s.reps);
  const time = s.durationS !== null ? ` · ${s.durationS} s` : '';
  if (loadKind === 'bodyweight') return s.weight === null || s.weight === 0 ? `${reps}${time}` : `+${kg(s.weight)} × ${reps}${time}`;
  if (loadKind === 'assisted') return s.weight === null || assistInHeading ? `${reps}${time}` : `${t.assistedSet(formatDecimal(s.weight))} × ${reps}${time}`;
  return `${s.weight === null ? '–' : kg(s.weight).replace(/ kg$/, '')} × ${reps}${time}`;
}

function setLines(e: TextExercise, assistInHeading: boolean): string[] {
  const lines: string[] = [];
  let n = 0;
  for (const s of e.sets) {
    const load = loadText(s, e.loadKind, assistInHeading);
    const rpe = rpeText(s.rpe);
    if (s.type === 'warmup') {
      lines.push(`   ${t.warmup}: ${[load, rpe].filter(Boolean).join(' · ')}`);
      continue;
    }
    n += 1;
    const kind = s.type === 'drop' ? t.drop : s.type === 'failure' ? t.failure : null;
    lines.push(`   ${n}) ${[load, rpe, kind].filter(Boolean).join(' · ')}`);
  }
  return lines;
}

function previousLine(e: TextExercise): string | null {
  const sets = (e.previous?.sets ?? []).filter((s) => s.type !== 'warmup');
  if (!e.previous || sets.length === 0) return null;
  return `   ${t.lastTime(e.previous.date)}: ${sets.map((s) => loadText(s, e.loadKind)).join(', ')}`;
}

function cardioLine(c: TextCardio): string {
  const speed = cardioMetricKind(cardioKindOf(c.nameEn ?? null)) === 'speed';
  const pace = paceSecPerKm(c.durationS, c.distanceM);
  const spd = speedKmh(c.durationS, c.distanceM);
  const type = c.type ? lt.cardioTypes[c.type as keyof typeof lt.cardioTypes]?.toLowerCase() ?? c.type : null;
  const parts = [
    c.name.toLowerCase(),
    type,
    c.distanceM === null ? null : `${formatDecimal(Math.round(c.distanceM) / 1000)} km`,
    c.durationS === null ? null : formatDuration(c.durationS),
    speed ? (spd === null ? null : `${t.speed} ${formatSpeed(spd)} km/val.`) : pace === null ? null : `${t.pace} ${formatPace(pace)} /km`,
    c.avgHr === null && c.maxHr === null ? null : t.hr(c.avgHr, c.maxHr),
    rpeText(c.rpe),
  ];
  return `${t.cardio}: ${parts.filter(Boolean).join(' · ')}`;
}

export function workoutText(w: TextWorkout): string {
  const start = formatVilniusDateTime(w.startedAt);
  const date = start.slice(0, 10);
  const time = w.endedAt ? `${start.slice(11)}–${formatVilniusDateTime(w.endedAt).slice(11)}` : start.slice(11);
  const minutes = w.endedAt ? Math.round((Date.parse(w.endedAt) - Date.parse(w.startedAt)) / 60000) : null;
  const head = [dateWithWeekday(date), time, minutes === null || minutes <= 0 ? null : t.minutes(minutes), w.sessionRpe === null ? null : t.sessionRpe(formatDecimal(w.sessionRpe))];
  const out: string[] = [`${t.title}: ${w.name?.trim() || '–'}`, head.filter(Boolean).join(' · '), t.units];
  w.exercises.forEach((e, i) => {
    const weights = new Set(e.sets.map((s) => s.weight).filter((x): x is number => x !== null));
    const assistInHeading = e.loadKind === 'assisted' && weights.size === 1;
    const heading = [`${i + 1}. ${e.name}`];
    if (assistInHeading) heading.push(` (${t.assisted(formatDecimal([...weights][0]))})`);
    else if (e.loadKind === 'assisted') heading.push(` (${t.assistedMixed})`);
    if (e.pain) heading.push(` ${t.pain}`);
    out.push('', heading.join(''), ...setLines(e, assistInHeading));
    const prev = previousLine(e);
    if (prev) out.push(prev);
    if (e.note?.trim()) out.push(`   ${t.note}: ${e.note.trim()}`);
  });
  if (w.cardio.length > 0) out.push('');
  for (const c of w.cardio) out.push(cardioLine(c));
  if (w.note?.trim()) out.push(`${t.note}: ${w.note.trim()}`);
  return out.join('\n') + '\n';
}
