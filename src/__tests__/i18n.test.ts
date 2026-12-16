import { lt } from '@/i18n/lt';
import { trainLt } from '@/train/i18n/lt';

it.each([
  ['shared', lt],
  ['train', trainLt],
])('%s texts have no empty strings', (_name, texts) => {
  const walk = (v: unknown): string[] =>
    typeof v === 'string' ? [v] : Object.values(v as object).flatMap(walk);
  const all = walk(texts);
  expect(all.length).toBeGreaterThan(0);
  for (const s of all) expect(s.trim().length).toBeGreaterThan(0);
});
