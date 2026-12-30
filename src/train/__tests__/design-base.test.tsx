import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react-native';

import { TRAIN_ICONS, TrainIcon, type TrainIconName } from '@/train/components/train-icon';
import { TrainDesignScreen } from '@/train/components/design-screen';
import { trainLt } from '@/train/i18n/lt';

const ROOT = join(__dirname, '../../..');
const walk = (dir: string, out: string[] = []): string[] => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
};

describe('the pieces taken over from EAT', () => {
  it('TRAIN never shows the "sample data" banner of the shared Screen: no screen sets `sampleData`', () => {
    const users = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'app'))]
      .filter((f) => !f.includes('__tests__') && !f.endsWith('src/components/screen.tsx') && !f.endsWith('sample-data-banner.tsx') && !f.includes('/i18n/'))
      .filter((f) => /\bsampleData\b/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(ROOT.length + 1));
    expect(users).toEqual([]);
  });

  it('every TRAIN-only icon is imported from its own file (the package root would pull in all icons)', () => {
    const src = readFileSync(join(ROOT, 'src/train/components/train-icon.tsx'), 'utf8');
    const imports = [...src.matchAll(/from '(lucide-react-native[^']*)'/g)].map((m) => m[1]);
    expect(imports.length).toBe(Object.keys(TRAIN_ICONS).length);
    expect(imports.every((i) => /^lucide-react-native\/icons\/[a-z0-9-]+$/.test(i))).toBe(true);
  });

  it('every TRAIN-only icon renders; with a label it is an image for screen readers, without one it is hidden decoration', async () => {
    for (const n of Object.keys(TRAIN_ICONS) as TrainIconName[]) {
      await render(<TrainIcon name={n} label={`i-${n}`} />);
      expect(screen.getByLabelText(`i-${n}`)).toBeTruthy();
    }
    await render(<TrainIcon name="kardio" />);
    expect(JSON.stringify(screen.toJSON())).toContain('"aria-hidden":true');
  });
});

describe('/train/dizainas', () => {
  it('shows every base pair and every TRAIN pair as passing, in both themes, with all the samples', async () => {
    await render(<TrainDesignScreen />);
    expect(screen.getByText(trainLt.design.title)).toBeTruthy();
    expect(screen.queryByText(trainLt.design.fail)).toBeNull();
    expect(screen.getAllByText(trainLt.design.pass).length).toBeGreaterThan(60);
    for (const t of [trainLt.design.sampleTimer, trainLt.design.sampleSetDone, trainLt.design.sampleRecord, trainLt.design.sampleCardio, trainLt.design.samplePain, trainLt.design.sampleSuggestion]) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getByTestId('muscle-levels')).toBeTruthy();
  });
});
