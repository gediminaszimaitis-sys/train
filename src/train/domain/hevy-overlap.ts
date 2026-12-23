import type { PlannedWorkout } from './hevy-import';
import type { StoredWorkout } from './workout-record';

/** A workout recorded in TRAIN, on the server (`server`) or finished on this phone and not sent yet (`phone`). */
export type TrainSpan = { id: string; where: 'server' | 'phone'; name: string | null; startedAt: string; endedAt: string | null };

/** A Hevy workout whose time overlaps one or more TRAIN workouts: the same training, recorded twice. */
export type Overlap = { key: string; title: string; startedAt: string; endedAt: string; train: TrainSpan[] };

/**
 * Do two time spans share time? Touching ends (one finishes the minute the other starts) do not. A span with no end
 * (or a zero length) is a point: it overlaps a span that contains it.
 */
export function spansOverlap(aStart: string, aEnd: string | null, bStart: string, bEnd: string | null): boolean {
  const as = Date.parse(aStart);
  const bs = Date.parse(bStart);
  if (Number.isNaN(as) || Number.isNaN(bs)) return false;
  const ae = Math.max(as, aEnd ? Date.parse(aEnd) || as : as);
  const be = Math.max(bs, bEnd ? Date.parse(bEnd) || bs : bs);
  const lo = Math.max(as, bs);
  const hi = Math.min(ae, be);
  return lo < hi || (lo === hi && (as === ae || bs === be));
}

/** The workouts of TRAIN that are on this phone and finished but not on the server (waiting or refused by it). */
export function phoneSpans(unsent: StoredWorkout[]): TrainSpan[] {
  return unsent
    .filter((w) => w.phase === 'finished')
    .map((w) => ({ id: w.id, where: 'phone' as const, name: w.name.trim() || null, startedAt: w.startedAt, endedAt: w.endedAt }));
}

/** Merges the server's and the phone's workouts; one that is both (sent, but not yet removed from the phone) counts once, as the server's. */
export function mergeSpans(server: TrainSpan[], phone: TrainSpan[]): TrainSpan[] {
  // Same workout AND same time = counted once. An edit waiting on the phone with another time is a second span of that workout.
  const seen = new Set(server.map((s) => `${s.id}|${s.startedAt}|${s.endedAt ?? ''}`));
  return [...server, ...phone.filter((p) => !seen.has(`${p.id}|${p.startedAt}|${p.endedAt ?? ''}`))];
}

/**
 * The time a TRAIN workout had before it was moved (the server remembers the first one, see migration
 * `train_workout_original_span`). A Hevy file still holds the workout at that time, so a moved TRAIN workout must still be
 * recognised as the same training; otherwise changing the time would make a duplicate importable.
 */
export function withOriginalSpans(rows: { id: string; name: string | null; started_at: string; ended_at: string | null; original_started_at: string | null; original_ended_at: string | null }[]): TrainSpan[] {
  const out: TrainSpan[] = [];
  for (const r of rows) {
    out.push({ id: r.id, where: 'server', name: r.name, startedAt: r.started_at, endedAt: r.ended_at });
    if (r.original_started_at && (r.original_started_at !== r.started_at || r.original_ended_at !== r.ended_at)) {
      out.push({ id: r.id, where: 'server', name: r.name, startedAt: r.original_started_at, endedAt: r.original_ended_at });
    }
  }
  return out;
}

/** Only workouts that would be imported (`ready`) are looked at: one already imported, deleted or blocked is not a question. */
export function findOverlaps(workouts: PlannedWorkout[], spans: TrainSpan[]): Overlap[] {
  const out: Overlap[] = [];
  for (const w of workouts) {
    if (w.status !== 'ready' || !w.startedAt || !w.endedAt) continue;
    const train = spans.filter((s) => spansOverlap(w.startedAt!, w.endedAt, s.startedAt, s.endedAt));
    if (train.length > 0) out.push({ key: w.key, title: w.title, startedAt: w.startedAt, endedAt: w.endedAt, train });
  }
  return out;
}

/** The keys left out of the import: every overlapping workout the owner did not choose to import. */
export const skipKeysFor = (overlaps: Overlap[], include: Record<string, boolean>): string[] => overlaps.filter((o) => !include[o.key]).map((o) => o.key);
