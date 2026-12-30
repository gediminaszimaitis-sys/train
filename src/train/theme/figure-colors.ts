import type { Tokens } from '@/theme/tokens';

import { trainColors } from './train-tokens';

/**
 * The muscle figures' colours, from the theme (no colour of their own): the exercise card's figure (main muscles strong with a thick outline,
 * helping ones paler with a thin one) and the week's figure (three levels, outlines 1 / 2 / 3, a dashed outline for "lagging").
 */
export function figureColors(t: Tokens) {
  const m = trainColors(t).muscle;
  return {
    surface: t.color.surface,
    main: m.high,
    mainStroke: m.high,
    mainWidth: m.highWidth,
    helping: m.low,
    helpingStroke: m.low,
    helpingWidth: m.lowWidth,
    empty: m.empty,
    outline: m.outline,
    caption: t.color.textMuted,
  };
}

export const weekColors = (t: Tokens) => trainColors(t).muscle;
