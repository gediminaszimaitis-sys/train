import { trainLt as lt } from '../i18n/lt';
import { formatDecimal } from './numbers';
import { SUGGESTION_RULES, type Suggestion } from './suggestion';

const kg = (n: number | null): string => (n === null ? '–' : formatDecimal(n));

/** The reason of a suggestion in words (one or two sentences, Lithuanian); the numbers come from `suggestion.facts`. */
export function reasonText(s: Suggestion): string {
  const r = lt.suggest.reason;
  const f = s.facts;
  const noStep = s.weightKept === 'no_step' ? ' ' + r.noStep : '';
  switch (s.code) {
    case 'pain': return r.pain(f.lastDate ?? '');
    case 'break': return r.break(f.breakBy ?? 'any', (f.breakBy === 'exercise' ? f.daysSince : f.daysSinceAny) ?? 0, kg(f.lastWeight), kg(s.weight), f.cutPercent) + noStep;
    case 'below_range': return r.belowRange(kg(f.lastWeight), f.cutPercent, kg(s.weight)) + noStep;
    case 'missing_rpe': return r.missingRpe;
    case 'step_up': {
      const big = f.stepKg !== null && f.lastWeight !== null && f.stepKg / f.lastWeight > SUGGESTION_RULES.bigStepShare + 1e-9;
      return r.stepUp(kg(f.lastWeight), kg(s.weight), f.repMax + (big ? SUGGESTION_RULES.bigStepExtraReps : 0));
    }
    case 'step_up_reps': return r.stepUpReps(kg(f.lastWeight), kg(f.stepKg), s.reps[0] ?? f.repMax);
    case 'more_reps': return (s.weight === null ? r.moreRepsNoWeight(Math.min(...f.lastReps)) : r.moreReps(kg(s.weight), Math.min(...f.lastReps))) + noStep;
    case 'consolidate': return r.consolidate(s.weight === null ? null : kg(s.weight), f.repMax, f.maxRpe, f.lastRpe.some((x) => x !== null && x > f.maxRpe)) + noStep;
    case 'no_data': return r.noData;
    case 'unsupported': return r.unsupported;
  }
}
