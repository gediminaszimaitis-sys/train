/**
 * The muscle figure (K8): which parts of the drawn body an exercise's muscles light up. Pure: no React, no storage.
 *
 * The drawing comes from the `react-native-body-highlighter` package; its regions are named by `slug`. Our muscle codes and its
 * regions do not match one to one: the figure has ONE deltoid region (front, side and rear deltoids all use it, in the view
 * where that part is visible), and has none for hip flexors and abductors. Those are told in words, never guessed onto the drawing.
 */
import type { ThemeName } from '@/theme/colors';

export type FigureSlug =
  | 'abs' | 'adductors' | 'biceps' | 'calves' | 'chest' | 'deltoids' | 'forearm' | 'gluteal' | 'hamstring' | 'lower-back'
  | 'neck' | 'obliques' | 'quadriceps' | 'trapezius' | 'triceps' | 'upper-back';
/** Every region the drawing has (the package's own list), so the ones that are not marked can be painted neutral. */
export const ALL_REGIONS = [
  'abs', 'adductors', 'ankles', 'biceps', 'calves', 'chest', 'deltoids', 'feet', 'forearm', 'gluteal', 'hair', 'hamstring', 'hands', 'head',
  'knees', 'lower-back', 'neck', 'obliques', 'quadriceps', 'tibialis', 'trapezius', 'triceps', 'upper-back',
] as const;

export type FigureSide = 'front' | 'back';
export type FigureLevel = 'main' | 'helping';
export type FigurePart = { slug: FigureSlug; level: FigureLevel };

type Regions = { front?: FigureSlug[]; back?: FigureSlug[] };

/** Every muscle code of the database check (`train_exercise_muscles`), and where it is drawn. `null`: the drawing has no such region. */
export const MUSCLE_REGIONS: Record<string, Regions | null> = {
  chest: { front: ['chest'] },
  back: { back: ['upper-back'] },
  traps: { front: ['trapezius'], back: ['trapezius'] },
  lower_back: { back: ['lower-back'] },
  biceps: { front: ['biceps'] },
  triceps: { front: ['triceps'], back: ['triceps'] },
  forearms: { front: ['forearm'], back: ['forearm'] },
  front_delt: { front: ['deltoids'] },
  side_delt: { front: ['deltoids'], back: ['deltoids'] },
  rear_delt: { back: ['deltoids'] },
  abs: { front: ['abs'] },
  obliques: { front: ['obliques'] },
  quads: { front: ['quadriceps'] },
  hamstrings: { back: ['hamstring'] },
  glutes: { back: ['gluteal'] },
  calves: { front: ['calves'], back: ['calves'] },
  adductors: { front: ['adductors'], back: ['adductors'] },
  neck: { front: ['neck'], back: ['neck'] },
  hip_flexors: null,
  abductors: null,
};

export const DELT_CODES = ['front_delt', 'side_delt', 'rear_delt'];

export type MuscleInput = { muscle: string; share: number };
export type Figure = {
  front: FigurePart[];
  back: FigurePart[];
  /** Muscle codes that have no region on the drawing (or are unknown): told in words. */
  noRegion: string[];
  /** Some of the muscles are deltoids: the drawing cannot tell which part, the text does. */
  hasDeltoid: boolean;
};

/** Share 1 is a main muscle, anything less helps. Where two muscles use one region, the stronger one is drawn. */
export function figureFor(muscles: MuscleInput[]): Figure {
  const out: Figure = { front: [], back: [], noRegion: [], hasDeltoid: false };
  for (const m of muscles) {
    const level: FigureLevel = m.share >= 1 ? 'main' : 'helping';
    if (DELT_CODES.includes(m.muscle)) out.hasDeltoid = true;
    const r = MUSCLE_REGIONS[m.muscle];
    if (!r) {
      if (!out.noRegion.includes(m.muscle)) out.noRegion.push(m.muscle);
      continue;
    }
    for (const side of ['front', 'back'] as const) {
      for (const slug of r[side] ?? []) {
        const have = out[side].find((p) => p.slug === slug);
        if (!have) out[side].push({ slug, level });
        else if (level === 'main') have.level = 'main';
      }
    }
  }
  return out;
}

export type FigureColors = { main: string; helping: string; empty: string; outline: string; mainStroke: string; helpingStroke: string; mainWidth: number; helpingWidth: number };

/**
 * The figure's own colours (the theme has no such shades). Main: the strong shade with a thick outline; helping: a paler shade with a
 * thin outline, so the two differ in more than colour. A test keeps both at least 3:1 against the card in both themes.
 */
export const FIGURE_COLORS: Record<ThemeName, FigureColors & { surface: string }> = {
  light: { surface: '#FFFFFF', main: '#0F3D22', helping: '#3F9C68', empty: '#E3E7EC', outline: '#8A94A3', mainStroke: '#0F3D22', helpingStroke: '#2A7A4D', mainWidth: 3, helpingWidth: 1 },
  dark: { surface: '#1A2028', main: '#8FE0B1', helping: '#3F8F63', empty: '#2B343F', outline: '#66727F', mainStroke: '#CFF5DF', helpingStroke: '#2F7A4F', mainWidth: 3, helpingWidth: 1 },
};

/** WCAG contrast ratio of two #RRGGBB colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string): number => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
