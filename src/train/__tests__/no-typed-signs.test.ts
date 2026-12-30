import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// TR-UI.1 PR 3: no sign is typed into any text (⚠ ✓ ✗ ℹ ⏳ ⓘ): the sign is an icon (Notice / Icon) that goes with the words. Not covered:
// the plain text of a workout that is copied out (`workoutText`: it is pasted elsewhere, where there is no icon) and the developer test
// page `saugyklos-bandymas` (a fixture the e2e tests read).
const ROOT = join(__dirname, '../../..');
const SIGNS = /[⚠✓✗ℹ⏳ⓘ]/u;
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '__tests__' ? [] : files(join(dir, e.name))) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : []));

describe('no typed signs', () => {
  it('the components and screens have none', () => {
    const bad = [...files(join(ROOT, 'src')), ...files(join(ROOT, 'app'))]
      .filter((f) => !f.endsWith('saugyklos-bandymas.tsx') && !f.endsWith('src/components/notice.tsx') && !f.includes('/i18n/'))
      .filter((f) => SIGNS.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(ROOT.length + 1));
    expect(bad).toEqual([]);
  });
  it('the texts have none, except the copied-out workout text', () => {
    const lines = readFileSync(join(ROOT, 'src/train/i18n/lt.ts'), 'utf8').split('\n');
    const start = lines.findIndex((l) => /^\s+workoutText: \{/.test(l));
    const bad = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => SIGNS.test(l) && !(start >= 0 && i >= start && i < start + 40 && /pain: '⚠ skausmas'/.test(l)));
    expect(bad.map((b) => `${b.i + 1}: ${b.l.trim().slice(0, 60)}`)).toEqual([]);
    expect(readFileSync(join(ROOT, 'src/i18n/lt.ts'), 'utf8')).not.toMatch(SIGNS);
  });
});
