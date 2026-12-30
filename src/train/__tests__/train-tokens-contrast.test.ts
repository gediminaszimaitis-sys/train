import { contrastRatio } from '@/theme/contrast';
import { tokens } from '@/theme/tokens';
import { mixHex, trainColors, trainPairRatio, trainPairs } from '@/train/theme/train-tokens';

describe('mixHex', () => {
  it('mixes two colours and keeps the format', () => {
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(mixHex('#102030', '#102030', 0.3)).toBe('#102030');
    expect(mixHex('#FF0000', '#0000FF', 0)).toBe('#FF0000');
  });
});

describe.each(['light', 'dark'] as const)('%s theme: TRAIN colours reach their contrast', (name) => {
  const t = tokens[name];
  it.each(trainPairs(t).map((p) => [p.label, p] as const))('%s', (_l, p) => {
    expect(trainPairRatio(p)).toBeGreaterThanOrEqual(p.min);
  });

  it('every colour is a #RRGGBB value', () => {
    const x = trainColors(t);
    const all = [x.timer.bg, x.timer.text, x.setDone.text, x.setDone.bg, x.record.bg, x.record.text, x.record.icon, x.chartLine,
      x.muscle.low, x.muscle.mid, x.muscle.high, x.muscle.lagging, x.muscle.empty, x.muscle.outline, x.pain.text, x.pain.bg, x.suggestion.text,
      x.suggestion.bg, x.cardio.bg, x.cardio.text, x.cardio.mark];
    for (const c of all) expect(c).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('the three muscle steps differ from each other clearly, and the outlines grow 1 / 2 / 3 (a second cue besides colour)', () => {
    const { muscle: m } = trainColors(t);
    expect(contrastRatio(m.low, m.mid)).toBeGreaterThan(1.15);
    expect(contrastRatio(m.mid, m.high)).toBeGreaterThan(1.15);
    expect([m.lowWidth, m.midWidth, m.highWidth]).toEqual([1, 2, 3]);
  });

  it('light theme: lime is not used by any of TRAIN\'s extra colours (it is only the main button background)', () => {
    if (name === 'light') expect(JSON.stringify(trainColors(t)).toUpperCase()).not.toContain(t.color.accent.toUpperCase());
  });
});
