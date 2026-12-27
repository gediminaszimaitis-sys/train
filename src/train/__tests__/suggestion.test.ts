import { breakWeight, cutWeight, daysBetween, suggest, SUGGESTION_RULES, type SuggestionInput, type SuggestionSession } from '../domain/suggestion';
import { reasonText } from '../domain/suggestion-text';

// Every expected number below was worked out by hand from the SPEC table ("Svorio siūlymas"), not copied from the code.

/** A finished workout: sets as [weight, reps, rpe]; the first value of `types` can mark a warm-up etc. */
const sess = (localDate: string, sets: [number | null, number | null, number | null][], opt: { pain?: boolean; types?: Array<'normal' | 'warmup' | 'drop' | 'failure'> } = {}): SuggestionSession => ({
  localDate, pain: opt.pain ?? false,
  sets: sets.map(([weight, reps, rpe], i) => ({ type: opt.types?.[i] ?? 'normal', weight, reps, rpe })),
});
/** `lastAnyDate` defaults to the exercise's own last workout (no other workout in between), as in a plain history of one exercise. */
const input = (sessions: SuggestionSession[], over: Partial<SuggestionInput> = {}): SuggestionInput => ({
  kind: 'strength', loadKind: 'external', sessions, today: '2026-10-10', lastAnyDate: sessions[0]?.localDate ?? '2000-01-01', stepKg: 2.5, ...over,
});

describe('suggest: the rule table, in its order', () => {
  test('1. pain: the weight is not raised even when everything else says "more"; a specialist is advised', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 8.5], [60, 12, 9], [60, 12, 9]], { pain: true })]));
    expect(s.code).toBe('pain');
    expect(s.weight).toBe(60);
    expect(s.reps).toEqual([12, 12, 12]);
    expect(s.adviseSpecialist).toBe(true);
    expect(reasonText(s)).toContain('kreipkitės į specialistą');
    expect(reasonText(suggest(input([sess('2026-10-08', [[80, 10, 9], [80, 8, 9.5]]), sess('2026-10-01', [[80, 10, 9], [80, 9, 9]])])))).toContain('−6,3 %');
  });

  test('1b. pain wins over a long break (no lowering by a rule either)', () => {
    const s = suggest(input([sess('2026-09-01', [[80, 10, 8]], { pain: true })], { today: '2026-10-10' }));
    expect(s.code).toBe('pain');
    expect(s.weight).toBe(80);
  });

  test('2. a break longer than 14 days: weight -10 %, rounded to the step: 80 kg -> 72 -> 72.5 (step 2.5)', () => {
    const s = suggest(input([sess('2026-09-19', [[80, 10, 8], [80, 10, 8.5]])], { today: '2026-10-10' })); // 21 days
    expect(s.code).toBe('break');
    expect(s.weight).toBe(72.5);
    expect(s.facts.daysSince).toBe(21);
    expect(s.facts.cutPercent).toBeCloseTo(9.4, 1);
  });

  test('2b. 14 days is not a break, 15 days is', () => {
    const fine = [sess('2026-09-26', [[80, 12, 9], [80, 12, 9]])];
    expect(suggest(input(fine, { today: '2026-10-10' })).code).toBe('step_up'); // 14 days
    expect(suggest(input(fine, { today: '2026-10-11' })).code).toBe('break'); // 15 days
  });

  test('2c. a break takes the NEAREST step with no depth limit: 65 kg -> 58.5 -> 57.5 (-11.5 %)', () => {
    const s = suggest(input([sess('2026-09-01', [[65, 10, 9]])], { today: '2026-10-10' }));
    expect(s.weight).toBe(57.5);
    expect(s.facts.cutPercent).toBeCloseTo(11.5, 1);
  });

  test('2d. a break with a small weight still lowers it: 22.5 kg, step 2.5 -> 20 kg', () => {
    const s = suggest(input([sess('2026-09-01', [[22.5, 10, 9]])], { today: '2026-10-10' }));
    expect(s.code).toBe('break');
    expect(s.weight).toBe(20);
    expect(s.weightKept).toBeNull();
  });

  test('2e. when the nearest step is the same weight, one step less: 8 kg, step 2 -> 7.2 -> 8 -> 6 kg; 20 kg, step 2.5 -> 17.5', () => {
    expect(suggest(input([sess('2026-09-01', [[8, 10, 9]])], { stepKg: 2 })).weight).toBe(6);
    expect(suggest(input([sess('2026-09-01', [[20, 10, 9]])])).weight).toBe(17.5);
  });

  test('2f. a rotating exercise is not a break: done 20 days ago, but another workout 3 days ago', () => {
    const s = suggest(input([sess('2026-09-20', [[60, 12, 9], [60, 12, 9]])], { today: '2026-10-10', lastAnyDate: '2026-10-07' }));
    expect(s.code).toBe('step_up');
  });

  test('2g. the exercise not done for more than 28 days is a break even if the owner trained 3 days ago: 29 days yes, 28 days no', () => {
    const sessions = [sess('2026-09-11', [[60, 12, 9], [60, 12, 9]])];
    const yes = suggest(input(sessions, { today: '2026-10-10', lastAnyDate: '2026-10-07' })); // 29 days
    expect(yes.code).toBe('break');
    expect(yes.weight).toBe(55); // 54 -> 55 (nearest 2.5: 21.6 -> 22 -> 55)
    expect(yes.facts.breakBy).toBe('exercise');
    expect(reasonText(yes)).toContain('Šio pratimo nedarėte 29 d. (daugiau nei 28)');
    expect(suggest(input(sessions, { today: '2026-10-09', lastAnyDate: '2026-10-07' })).code).toBe('step_up'); // 28 days
  });

  test('2h. no workout of any kind for more than 14 days is a break (the reason says so)', () => {
    const s = suggest(input([sess('2026-09-19', [[80, 10, 8]])], { today: '2026-10-10' }));
    expect(s.facts.breakBy).toBe('any');
    expect(reasonText(s)).toContain('Nuo paskutinės treniruotės praėjo 21 d. (daugiau nei 14)');
  });

  test('3. two workouts in a row at the same weight, a set below the range in each: -5 %: 80 -> 76 -> 75', () => {
    const s = suggest(input([sess('2026-10-08', [[80, 10, 9], [80, 8, 9.5]]), sess('2026-10-01', [[80, 10, 9], [80, 9, 9]])]));
    expect(s.code).toBe('below_range');
    expect(s.weight).toBe(75);
    expect(s.reps).toEqual([10, 8]);
    expect(s.facts.cutPercent).toBeCloseTo(6.3, 1);
  });

  test('3b. rounding gives the same weight: one step less (50 kg, step 5: 47.5 rounds to 50 -> 45, exactly -10 %)', () => {
    const s = suggest(input([sess('2026-10-08', [[50, 8, 9]]), sess('2026-10-01', [[50, 9, 9]])], { stepKg: 5 }));
    expect(s.code).toBe('below_range');
    expect(s.weight).toBe(45);
  });

  test('3c. not two in a row at the same weight (the other workout was lighter) -> the rule does not apply', () => {
    const s = suggest(input([sess('2026-10-08', [[80, 8, 9]]), sess('2026-10-01', [[77.5, 8, 9]])]));
    expect(s.code).toBe('more_reps');
  });

  test('3d. only one workout below the range -> the rule does not apply', () => {
    const s = suggest(input([sess('2026-10-08', [[80, 8, 9]]), sess('2026-10-01', [[80, 10, 9]])]));
    expect(s.code).toBe('more_reps');
  });

  test('3e. one step is more than 10 % of the weight: the weight is kept and it says why', () => {
    const s = suggest(input([sess('2026-10-08', [[22.5, 8, 9]]), sess('2026-10-01', [[22.5, 8, 9]])]));
    expect(s.code).toBe('below_range');
    expect(s.weight).toBe(22.5);
    expect(s.weightKept).toBe('step_too_big');
  });

  test('4. a top set with no RPE: the same weight and a request for the RPE (unknown is not 0, and does not block the reps)', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, null], [60, 12, 9]])]));
    expect(s.code).toBe('missing_rpe');
    expect(s.weight).toBe(60);
    expect(s.reps).toEqual([12, 12, 12]);
    expect(s.askForRpe).toBe(true);
  });

  test('5. at least 2 top sets, ALL at the top of the range, RPE written everywhere and <= 9: +1 step, reps from the bottom: 60 -> 62.5 x 10', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 8.5], [60, 12, 9], [60, 12, 9]])]));
    expect(s.code).toBe('step_up');
    expect(s.weight).toBe(62.5);
    expect(s.reps).toEqual([10, 10, 10]);
  });

  test('5b. a step that is exactly 10 % of the weight is still a step up (25 kg, step 2.5 -> 27.5)', () => {
    const s = suggest(input([sess('2026-10-08', [[25, 12, 9], [25, 12, 9]])]));
    expect(s.code).toBe('step_up');
    expect(s.weight).toBe(27.5);
  });

  test('5c. a step bigger than 10 % of the weight: reps first, up to the top + 3 (20 kg, step 2.5 = 12.5 %)', () => {
    const s = suggest(input([sess('2026-10-08', [[20, 12, 9], [20, 12, 9]])]));
    expect(s.code).toBe('step_up_reps');
    expect(s.weight).toBe(20);
    expect(s.reps).toEqual([15, 15]);
  });

  test('5d. 20 kg x 12/12/13 at RPE 9/9/9.5: every top set is at the top, but one RPE is above 9 -> same weight, reps at the top (12/12/12), "consolidate"', () => {
    const s = suggest(input([sess('2026-10-08', [[20, 12, 9], [20, 12, 9], [20, 13, 9.5]])]));
    expect(s.code).toBe('consolidate');
    expect(s.weight).toBe(20);
    expect(s.reps).toEqual([12, 12, 12]);
    expect(s.weightKept).toBeNull();
    expect(reasonText(s)).toContain('RPE didesnis nei 9');
  });

  test('5e. ONE working set at the heaviest weight is enough for a step up: 100 kg x 13 at RPE 9, step 2.5 -> 102.5 x 10', () => {
    const s = suggest(input([sess('2026-10-08', [[100, 13, 9]])]));
    expect(s.code).toBe('step_up');
    expect(s.weight).toBe(102.5);
    expect(s.reps).toEqual([10]);
    expect(suggest(input([sess('2026-10-08', [[60, 12, 8.5]])])).weight).toBe(62.5);
  });

  test('5e2. the same single set with RPE 9.5: no step up, the same weight and the reps at the top (not 14)', () => {
    const s = suggest(input([sess('2026-10-08', [[100, 13, 9.5]])]));
    expect(s.code).toBe('consolidate');
    expect(s.weight).toBe(100);
    expect(s.reps).toEqual([12]);
  });

  test('5e3. a big step (15 kg, step 2.5 = 16.7 %): 15 x 14 at RPE 8.5 -> reps up to the top + 3 = 15 first; 15 x 15 at RPE 8.5 -> the step up all the same: 17.5 x 10', () => {
    const first = suggest(input([sess('2026-10-08', [[15, 14, 8.5]])]));
    expect(first.code).toBe('step_up_reps');
    expect(first.weight).toBe(15);
    expect(first.reps).toEqual([15]);
    const then = suggest(input([sess('2026-10-08', [[15, 15, 8.5]])]));
    expect(then.code).toBe('step_up');
    expect(then.weight).toBe(17.5);
    expect(then.reps).toEqual([10]);
    expect(reasonText(then)).toContain('15 pakartojimų');
  });

  test('5e4. a big step and ALL sets must have reached the top + 3: 20 kg 15/14 -> reps 15/15; 15/15 -> step up', () => {
    expect(suggest(input([sess('2026-10-08', [[20, 15, 9], [20, 14, 9]])])).code).toBe('step_up_reps');
    expect(suggest(input([sess('2026-10-08', [[20, 15, 9], [20, 15, 9]])])).weight).toBe(22.5);
  });

  test('5e5. a big step and RPE above 9: consolidate at the top of the range (the exception "top + 3" is only for the step-up row): 15 x 15 at RPE 9.5 -> 15 x 12', () => {
    expect(suggest(input([sess('2026-10-08', [[15, 15, 9.5]])]))).toMatchObject({ code: 'consolidate', weight: 15, reps: [12] });
  });

  test('5f. one top set below the top of the range (12, 12, 11): no step up; only the weakest set gets one more rep, the others as last time', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, 9], [60, 11, 9]])]));
    expect(s.code).toBe('more_reps');
    expect(s.reps).toEqual([12, 12, 12]);
  });

  test('6. below the top: the same weight, one more rep in the weakest set only, the first of equal ones (10, 11, 10 -> 11, 11, 10)', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 10, 8.5], [60, 11, 9], [60, 10, 9]])]));
    expect(s.code).toBe('more_reps');
    expect(s.weight).toBe(60);
    expect(s.reps).toEqual([11, 11, 10]);
  });

describe('suggest: the reps target never goes above the top of the range', () => {
  test('a weakest set below the top gets one more rep, the other sets are capped at the top: 12/9/13 -> 12/10/12', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 8.5], [60, 9, 9], [60, 13, 9]])]));
    expect(s.code).toBe('more_reps');
    expect(s.reps).toEqual([12, 10, 12]);
  });

  test('the weakest set is just below the top: 11 -> 12 and not further', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 11, 9]])]));
    expect(s.reps).toEqual([12, 12]);
  });

  test('also with the exercise\'s own range 6-8: 8/8 at RPE 9.5 -> consolidate 8/8; 7/8 -> 8/8', () => {
    expect(suggest(input([sess('2026-10-08', [[60, 8, 9.5], [60, 8, 9.5]])], { repMin: 6, repMax: 8 })).reps).toEqual([8, 8]);
    expect(suggest(input([sess('2026-10-08', [[60, 7, 9], [60, 8, 9]])], { repMin: 6, repMax: 8 })).reps).toEqual([8, 8]);
  });

  test('the other rules cap too (pain, missing RPE, break, below the range): last time 13 -> 12', () => {
    expect(suggest(input([sess('2026-10-08', [[60, 13, 9]], { pain: true })])).reps).toEqual([12]);
    expect(suggest(input([sess('2026-10-08', [[60, 13, null]])])).reps).toEqual([12]);
    expect(suggest(input([sess('2026-09-01', [[60, 13, 9]])])).reps).toEqual([12]); // break
  });

  test('only "the step is too big" goes above the top: the top + 3', () => {
    expect(suggest(input([sess('2026-10-08', [[20, 12, 9], [20, 12, 9]])])).reps).toEqual([15, 15]);
  });
});
});

describe('suggest: what counts', () => {
  test('only the sets at the HEAVIEST weight are judged: 60 x 12 (RPE 9) and one 62.5 x 8 -> 62.5 x 9', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, 9], [62.5, 8, 9]])]));
    expect(s.weight).toBe(62.5);
    expect(s.facts.lastReps).toEqual([8]);
    expect(s.reps).toEqual([9]);
  });

  test('warm-up and drop sets are not working sets: a heavier warm-up and a lighter drop do not change the judged sets', () => {
    const s = suggest(input([sess('2026-10-08', [[70, 5, null], [60, 12, 9], [60, 12, 9], [40, 15, 10]], { types: ['warmup', 'normal', 'normal', 'drop'] })]));
    expect(s.code).toBe('step_up');
    expect(s.weight).toBe(62.5);
    expect(s.facts.lastReps).toEqual([12, 12]);
  });

  test('a to-failure set is a working set', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, 9.5]], { types: ['normal', 'failure'] })]));
    expect(s.facts.lastReps).toEqual([12, 12]);
  });

  test('a set with an unknown weight or unknown reps is left out (never read as 0)', () => {
    const s = suggest(input([sess('2026-10-08', [[null, 12, 9], [60, null, 9], [0, 12, 9], [60, 12, 9], [60, 12, 8]])]));
    expect(s.facts.lastReps).toEqual([12, 12]);
    expect(s.weight === 62.5 || s.code !== 'step_up').toBe(true);
  });

  test('dumbbells: the weight is per hand and the same rule applies', () => {
    const s = suggest(input([sess('2026-10-08', [[30, 12, 9], [30, 12, 9]])], { loadKind: 'per_hand' }));
    expect(s.code).toBe('step_up');
    expect(s.weight).toBe(32.5);
  });

  test('the exercise\'s own rep range and RPE limit are used: 8-10 reps, RPE up to 8', () => {
    const sessions = [sess('2026-10-08', [[60, 10, 8], [60, 10, 8]])];
    const up = suggest(input(sessions, { repMin: 8, repMax: 10, targetRpe: 8 }));
    expect(up.code).toBe('step_up');
    expect(up.reps).toEqual([8, 8]);
    expect(suggest(input([sess('2026-10-08', [[60, 10, 8.5], [60, 10, 8]])], { repMin: 8, repMax: 10, targetRpe: 8 })).code).toBe('consolidate');
  });

  test('a nonsense range (min above max) falls back to the default 10-12', () => {
    const s = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, 9]])], { repMin: 15, repMax: 8 }));
    expect(s.facts.repMin).toBe(SUGGESTION_RULES.repMin);
    expect(s.code).toBe('step_up');
  });
});

describe('suggest: not enough data, and exercises without a weight', () => {
  test('no workouts: nothing is suggested', () => {
    const s = suggest(input([]));
    expect(s.code).toBe('no_data');
    expect(s.weight).toBeNull();
    expect(s.reps).toEqual([]);
  });

  test('only warm-ups, or no reps known: nothing is suggested', () => {
    expect(suggest(input([sess('2026-10-08', [[40, 8, null]], { types: ['warmup'] })])).code).toBe('no_data');
    expect(suggest(input([sess('2026-10-08', [[60, null, 9]])])).code).toBe('no_data');
  });

  test('one workout is enough for the rules that need one; the rule that needs two does not guess', () => {
    expect(suggest(input([sess('2026-10-08', [[60, 8, 9]])])).code).toBe('more_reps');
  });

  test('time and cardio exercises are not suggested for', () => {
    expect(suggest(input([sess('2026-10-08', [[null, null, null]])], { kind: 'time' })).code).toBe('unsupported');
    expect(suggest(input([sess('2026-10-08', [[null, null, null]])], { kind: 'cardio' })).code).toBe('unsupported');
  });

  test('assisted weight is not a load: only reps are suggested, the weight stays null and is never "lowered"', () => {
    const s = suggest(input([sess('2026-08-01', [[30, 8, 8], [30, 7, 9], [30, 6, 9]])], { loadKind: 'assisted', stepKg: 7 })); // a long break does not cut assistance
    expect(s.code).toBe('more_reps');
    expect(s.weight).toBeNull();
    expect(s.reps).toEqual([8, 7, 7]);
    expect(reasonText(s)).toBe('Svorio šiam pratimui nesiūlome; vienu pakartojimu daugiau silpniausioje serijoje (6 → 7).');
  });

  test('a bodyweight exercise: reps only', () => {
    const s = suggest(input([sess('2026-10-08', [[null, 12, 8.5], [null, 12, 9]])], { loadKind: 'bodyweight', stepKg: 2.5 }));
    expect(s.code).toBe('consolidate');
    expect(s.weight).toBeNull();
    expect(s.reps).toEqual([12, 12]);
  });

  test('no equipment step known: the weight is never changed, and it says so', () => {
    const up = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, 9]])], { stepKg: null }));
    expect(up.code).toBe('consolidate');
    expect(up.weight).toBe(60);
    expect(up.reps).toEqual([12, 12]);
    expect(up.weightKept).toBe('no_step');
    const brk = suggest(input([sess('2026-09-01', [[60, 12, 9]])], { stepKg: null }));
    expect(brk.code).toBe('break');
    expect(brk.weight).toBe(60);
    expect(brk.weightKept).toBe('no_step');
    expect(reasonText(brk)).toContain('nežinomas įrangos žingsnis');
  });

  test('every suggestion carries the rule version', () => {
    expect(suggest(input([])).ruleVersion).toBe('dp-1');
    expect(suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, 9]])])).ruleVersion).toBe(SUGGESTION_RULES.version);
  });
});

describe('helpers', () => {
  test('daysBetween counts whole local days', () => {
    expect(daysBetween('2026-10-01', '2026-10-15')).toBe(14);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // across the clock change
  });

  test('cutWeight: nearest step, never the same weight, never deeper than 10 %', () => {
    expect(cutWeight(80, 2.5, 0.1)).toBe(72.5);
    expect(cutWeight(80, 2.5, 0.05)).toBe(75);
    expect(cutWeight(50, 5, 0.05)).toBe(45);
    expect(cutWeight(20, 2.5, 0.05)).toBeNull();
    expect(cutWeight(100, 5, 0.1)).toBe(90);
  });

  test('breakWeight: nearest step, the same weight means one step less, no depth limit', () => {
    expect(breakWeight(22.5, 2.5)).toBe(20);
    expect(breakWeight(8, 2)).toBe(6);
    expect(breakWeight(80, 2.5)).toBe(72.5);
    expect(breakWeight(100, 5)).toBe(90);
    expect(breakWeight(5, 5)).toBeNull(); // nothing would be left
  });

  test('the reason texts are written for every code', () => {
    const base = suggest(input([sess('2026-10-08', [[60, 12, 9], [60, 12, 9]])]));
    for (const code of ['pain', 'break', 'below_range', 'missing_rpe', 'step_up', 'step_up_reps', 'more_reps', 'consolidate', 'no_data', 'unsupported'] as const) {
      expect(reasonText({ ...base, code }).length).toBeGreaterThan(10);
    }
  });
});
