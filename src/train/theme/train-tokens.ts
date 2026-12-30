// TRAIN's extra colours: derived from the shared design tokens (src/theme/tokens.ts, the same file as in EAT) and from nothing else.
// No colour literal is written here: every colour is a token or a mix of two tokens, so the light and the dark theme follow the base and the
// contrast test (train-tokens-contrast) can hold every pair to the same rules as the base (text 4.5:1, graphics 3:1).
// Lime is only the background of the main button: it is not used for any of these.
import { contrastRatio } from '@/theme/contrast';
import type { Tokens } from '@/theme/tokens';

/** `ratio` of `b` mixed into `a` (both #RRGGBB). */
export function mixHex(a: string, b: string, ratio: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const out = [1, 3, 5].map((i) => Math.round(ch(a, i) * (1 - ratio) + ch(b, i) * ratio));
  return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export type MuscleLevels = { low: string; mid: string; high: string; lagging: string; lowWidth: number; midWidth: number; highWidth: number };

export type TrainColors = {
  /** The rest timer: the black of the toast with its light text, the same in both themes. */
  timer: { bg: string; text: string };
  /** A finished set: the "verified" pair (always with the tick icon and the word). */
  setDone: { text: string; bg: string };
  /** A personal best: soft lime background, dark/light text, a trophy icon and the word. */
  record: { bg: string; text: string; icon: string };
  /** The line of a progress chart (a graphic: 3:1 against the card and the background). */
  chartLine: string;
  /** The muscle figure: three steps of one hue, each 3:1 against the card, with outlines 1/2/3 wide as a second cue; "lagging" is a dashed outline. */
  muscle: MuscleLevels & { empty: string; outline: string };
  /** Pain: the error pair; the words and the icon always go with it. */
  pain: { text: string; bg: string };
  /** The advisor's suggestion bar. */
  suggestion: { text: string; bg: string };
  /** The cardio card: a soft background with the teal of the "carbs" hue for its mark. */
  cardio: { bg: string; text: string; mark: string };
};

export function trainColors(t: Tokens): TrainColors {
  const { color: c, macro: m, state: s } = t;
  const base = m.carbs.fill;
  const dark = t.name === 'dark';
  return {
    timer: { bg: c.ink, text: c.onInk },
    setDone: { text: s.verified.text, bg: s.verified.bg },
    record: { bg: c.accentSoft, text: c.text, icon: c.primary },
    chartLine: m.protein.fill,
    muscle: dark
      ? { low: mixHex(base, c.surface, 0.35), mid: base, high: mixHex(base, c.text, 0.85), lagging: c.over, lowWidth: 1, midWidth: 2, highWidth: 3, empty: mixHex(c.surface, c.text, 0.18), outline: c.lineStrong }
      : { low: base, mid: mixHex(base, c.text, 0.35), high: mixHex(base, c.text, 0.7), lagging: c.over, lowWidth: 1, midWidth: 2, highWidth: 3, empty: mixHex(c.surface, c.text, 0.1), outline: c.lineStrong },
    pain: { text: s.error.text, bg: s.error.bg },
    suggestion: { text: s.estimated.text, bg: s.estimated.bg },
    cardio: { bg: c.accentSoft, text: m.carbs.text, mark: m.carbs.fill },
  };
}

export type TrainPair = { label: string; fg: string; bg: string; min: number; kind: 'text' | 'graphic' };

/** Every colour pair of TRAIN's extra colours with the contrast it must reach (one list for the test and for /train/dizainas). */
export function trainPairs(t: Tokens): TrainPair[] {
  const x = trainColors(t);
  const { color: c } = t;
  const out: TrainPair[] = [];
  const text = (label: string, fg: string, bg: string) => out.push({ label, fg, bg, min: 4.5, kind: 'text' });
  const graphic = (label: string, fg: string, bg: string) => out.push({ label, fg, bg, min: 3, kind: 'graphic' });
  text('timer text / timer', x.timer.text, x.timer.bg);
  text('set done / its background', x.setDone.text, x.setDone.bg);
  text('set done / surface', x.setDone.text, c.surface);
  text('record text / record', x.record.text, x.record.bg);
  graphic('record icon / record', x.record.icon, x.record.bg);
  graphic('chart line / surface', x.chartLine, c.surface);
  graphic('chart line / bg', x.chartLine, c.bg);
  for (const k of ['low', 'mid', 'high'] as const) {
    graphic(`muscle ${k} / surface`, x.muscle[k], c.surface);
    graphic(`muscle ${k} / bg`, x.muscle[k], c.bg);
  }
  graphic('muscle lagging / surface', x.muscle.lagging, c.surface);
  graphic('muscle lagging / empty', x.muscle.lagging, x.muscle.empty);
  graphic('muscle outline / surface', x.muscle.outline, c.surface);
  text('pain / its background', x.pain.text, x.pain.bg);
  text('pain / surface', x.pain.text, c.surface);
  text('suggestion / its background', x.suggestion.text, x.suggestion.bg);
  text('suggestion / surface', x.suggestion.text, c.surface);
  text('cardio text / cardio', x.cardio.text, x.cardio.bg);
  graphic('cardio mark / cardio', x.cardio.mark, x.cardio.bg);
  graphic('cardio mark / surface', x.cardio.mark, c.surface);
  return out;
}

export const trainPairRatio = (p: TrainPair): number => contrastRatio(p.fg, p.bg);
