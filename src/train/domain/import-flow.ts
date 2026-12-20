import { sha1, utf8 } from './uuid-v5';
import { planImport, totalsOf, type ImportPlan, type PlanInput, type Totals } from './hevy-import';

/** Identifies a file by its content. Only used to tell "the same file" apart; not a security feature. */
export function fileHash(text: string): string {
  return 'sha1:' + sha1(utf8(text)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type PreviewSummary = {
  workouts: number; sets: number; cardio: number; exercises: number; period: { from: string; to: string } | null;
  newCount: number; presentCount: number; ownerDeletedCount: number; blockedCount: number; skippedCount: number;
};

/** The short summary shown first: what is in the file (`whole`: planned with nothing marked as existing) and how much of it is new. */
export function summarizePlan(plan: ImportPlan, whole: ImportPlan = plan): PreviewSummary {
  const c = plan.counts;
  const w = whole.counts;
  return {
    workouts: c.workouts, sets: w.sets, cardio: w.cardio, exercises: w.exercises, period: plan.period,
    newCount: c.ready, presentCount: c.present, ownerDeletedCount: c.ownerDeleted, blockedCount: c.blocked, skippedCount: c.skipped,
  };
}

/**
 * What the server must hold after the import. The file is planned again with nothing marked as existing, so workouts
 * that an earlier (interrupted) import already saved count too; workouts the owner deleted by hand or that are blocked
 * are not expected.
 */
export function expectedAfterImport(input: PlanInput, existing: PlanInput['existing']): { keys: string[]; totals: Totals } {
  const whole = planImport({ ...input, existing: {} });
  const mine = whole.workouts.filter((w) => w.payload !== null && (existing ?? {})[w.key] !== 'owner_deleted');
  return { keys: mine.map((w) => w.key), totals: totalsOf(mine.map((w) => w.payload!)) };
}

/** The unfinished-import card: "N of M saved". */
export type Progress = { saved: number; planned: number };
export const percent = (p: Progress) => (p.planned <= 0 ? 0 : Math.min(100, Math.floor((p.saved / p.planned) * 100)));
