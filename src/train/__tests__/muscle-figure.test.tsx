import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react-native';

import { tokens } from '@/theme/tokens';
import { figureColors, weekColors } from '../theme/figure-colors';
import { MuscleFigure } from '../components/muscle-figure';
import { ALL_REGIONS, contrast, figureFor, MUSCLE_REGIONS, weekFigureFor, weekLevel } from '../domain/muscle-figure';
import { trainLt as lt } from '../i18n/lt';

/** The muscle codes the database accepts: the last `check (muscle in (...))` among the migrations. */
function databaseMuscles(): string[] {
  const dir = join(__dirname, '../../../supabase/migrations');
  let last: string[] = [];
  for (const f of readdirSync(dir).sort()) {
    const sql = readFileSync(join(dir, f), 'utf8');
    for (const m of sql.matchAll(/add constraint train_exercise_muscles_muscle_check check \(muscle in \(([^)]*)\)\)/g)) last = [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  }
  return last;
}

describe('muscle figure: which region each muscle lights up', () => {
  it('every muscle code of the database is either drawn or told in words (a new code fails this test)', () => {
    const db = databaseMuscles();
    expect(db.length).toBe(20);
    expect(Object.keys(MUSCLE_REGIONS).sort()).toEqual([...db].sort());
    for (const code of db) expect(lt.muscles).toHaveProperty(code);
  });

  it('front, side and rear deltoids use the one deltoid region in the view where they are seen', () => {
    expect(figureFor([{ muscle: 'front_delt', share: 1 }])).toMatchObject({ front: [{ slug: 'deltoids', level: 'main' }], back: [], hasDeltoid: true });
    expect(figureFor([{ muscle: 'rear_delt', share: 1 }])).toMatchObject({ front: [], back: [{ slug: 'deltoids', level: 'main' }] });
    const side = figureFor([{ muscle: 'side_delt', share: 1 }]);
    expect(side.front).toEqual([{ slug: 'deltoids', level: 'main' }]);
    expect(side.back).toEqual([{ slug: 'deltoids', level: 'main' }]);
  });

  it('where two muscles share a region the stronger one is drawn, whatever the order', () => {
    const a = figureFor([{ muscle: 'front_delt', share: 0.5 }, { muscle: 'side_delt', share: 1 }]);
    const b = figureFor([{ muscle: 'side_delt', share: 1 }, { muscle: 'front_delt', share: 0.5 }]);
    expect(a.front).toEqual([{ slug: 'deltoids', level: 'main' }]);
    expect(b.front).toEqual(a.front);
  });

  it('hip flexors and abductors have no region: told in words, not drawn; unknown codes too', () => {
    const f = figureFor([{ muscle: 'hip_flexors', share: 1 }, { muscle: 'abductors', share: 0.5 }, { muscle: 'martian', share: 1 }, { muscle: 'quads', share: 1 }]);
    expect(f.noRegion).toEqual(['hip_flexors', 'abductors', 'martian']);
    expect(f.front).toEqual([{ slug: 'quadriceps', level: 'main' }]);
    expect(f.back).toEqual([]);
  });

  it('bench press: chest main; triceps and front deltoids help (hand case)', () => {
    const f = figureFor([{ muscle: 'chest', share: 1 }, { muscle: 'triceps', share: 0.5 }, { muscle: 'front_delt', share: 0.5 }]);
    expect(f.front).toEqual([{ slug: 'chest', level: 'main' }, { slug: 'triceps', level: 'helping' }, { slug: 'deltoids', level: 'helping' }]);
    expect(f.back).toEqual([{ slug: 'triceps', level: 'helping' }]);
  });
});

describe('the package regions', () => {
  it('ALL_REGIONS lists every region the package draws, and every region we map to exists', () => {
    const dir = join(__dirname, '../../../node_modules/react-native-body-highlighter/dist/assets');
    const drawn = new Set<string>();
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/slug: "([a-z-]+)"/g)) drawn.add(m[1]);
    expect([...drawn].sort()).toEqual([...ALL_REGIONS].sort());
    for (const r of Object.values(MUSCLE_REGIONS)) for (const slug of [...(r?.front ?? []), ...(r?.back ?? [])]) expect(drawn.has(slug)).toBe(true);
  });
});

describe('muscle figure colours', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`${theme}: main and helping are each at least 3:1 against the card, differ from each other, and differ in outline too`, () => {
      const c = figureColors(tokens[theme]);
      expect(contrast(c.main, c.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(c.helping, c.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(c.main, c.helping)).toBeGreaterThanOrEqual(1.5);
      expect(c.mainWidth).toBeGreaterThan(c.helpingWidth);
      expect(contrast(c.outline, c.surface)).toBeGreaterThanOrEqual(3);
    });
  }
});

describe('MuscleFigure', () => {
  it('draws the front and the back, and gives a screen reader one Lithuanian sentence naming the muscles', async () => {
    await render(<MuscleFigure muscles={[{ muscle: 'chest', share: 1 }, { muscle: 'triceps', share: 0.5 }]} />);
    expect(screen.getByTestId('muscle-figure-front', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('muscle-figure-back', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText(lt.card.figureLabel('Krūtinė', 'Tricepsas'))).toBeTruthy();
    expect(screen.queryByText(lt.card.figureFront)).toBeNull(); // the drawing and its captions are hidden from a screen reader: the sentence says it all
    expect(screen.getByText(lt.card.figureFront, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText(lt.card.figureBack, { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('weekly figure: levels', () => {
  it('0 / 1-4 / 5-9 / 10+ sets, the boundaries and the fractions (helping muscles count half)', () => {
    const cases: [number, string][] = [[0, 'none'], [0.5, 'low'], [1, 'low'], [4, 'low'], [4.5, 'low'], [5, 'mid'], [9, 'mid'], [9.5, 'mid'], [10, 'high'], [24, 'high']];
    for (const [sets, level] of cases) expect([sets, weekLevel(sets)]).toEqual([sets, level]);
  });

  it('the higher level wins where muscles share a region, and "lagging" follows any of them', () => {
    const f = weekFigureFor([
      { muscle: 'front_delt', sets: 12, lagging: false },
      { muscle: 'side_delt', sets: 3, lagging: true },
      { muscle: 'rear_delt', sets: 6, lagging: false },
    ]);
    expect(f.front).toEqual([{ slug: 'deltoids', level: 'high', lagging: true }]); // front + side
    expect(f.back).toEqual([{ slug: 'deltoids', level: 'mid', lagging: true }]); // side (3, low) + rear (6, mid)
    expect(f.hasDeltoid).toBe(true);
  });

  it('a lagging muscle with no sets last week is still marked (level none, dashed)', () => {
    expect(weekFigureFor([{ muscle: 'chest', sets: 0, lagging: true }]).front).toEqual([{ slug: 'chest', level: 'none', lagging: true }]);
  });

  it('muscles without a region are listed with their level, not drawn', () => {
    const f = weekFigureFor([{ muscle: 'hip_flexors', sets: 7, lagging: false }, { muscle: 'abductors', sets: 0, lagging: false }]);
    expect(f.noRegion).toEqual([{ muscle: 'hip_flexors', level: 'mid', sets: 7 }, { muscle: 'abductors', level: 'none', sets: 0 }]);
    expect(f.front).toEqual([]);
  });
});

describe('weekly figure colours', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`${theme}: the three levels are each at least 3:1 against the card, differ from each other, and have outlines 1 / 2 / 3 wide`, () => {
      const w = weekColors(tokens[theme]);
      const bg = tokens[theme].color.surface;
      for (const c of [w.low, w.mid, w.high]) expect(contrast(c, bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(w.low, w.mid)).toBeGreaterThanOrEqual(1.5);
      expect(contrast(w.mid, w.high)).toBeGreaterThanOrEqual(1.5);
      expect([w.lowWidth, w.midWidth, w.highWidth]).toEqual([1, 2, 3]);
      expect(contrast(w.lagging, figureColors(tokens[theme]).empty)).toBeGreaterThanOrEqual(3); // the dashed outline against a region that is not marked
    });
  }
});
