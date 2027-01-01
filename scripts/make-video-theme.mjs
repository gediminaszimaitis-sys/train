// Writes tools/exercise-video/theme.json: the colours the exercise videos use (the card background and the muscle colours of both themes),
// taken from the app's own tokens so that a video and the muscle figure beside it match. `--check` fails when the file is out of date.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

const OUT = 'tools/exercise-video/theme.json';

async function load() {
  const dir = mkdtempSync(join(tmpdir(), 'train-theme-'));
  const files = { tokens: 'src/theme/tokens.ts', contrast: 'src/theme/contrast.ts', 'train-tokens': 'src/train/theme/train-tokens.ts' };
  for (const [name, path] of Object.entries(files)) {
    const js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } })
      .outputText.replace(/from '@\/theme\/(\w+)'/g, "from './$1.mjs'").replace(/from '\.\/train-tokens'/g, "from './train-tokens.mjs'");
    writeFileSync(join(dir, `${name}.mjs`), js);
  }
  const t = await import(pathToFileURL(join(dir, 'tokens.mjs')).href);
  const tt = await import(pathToFileURL(join(dir, 'train-tokens.mjs')).href);
  return { tokens: t.tokens, trainColors: tt.trainColors };
}

export async function buildTheme() {
  const { tokens, trainColors } = await load();
  const out = {};
  for (const name of ['light', 'dark']) {
    const t = tokens[name];
    const m = trainColors(t).muscle;
    // surface = the card the video sits on; figure = the neutral body; main/helping = the muscle colours of the card's figure
    out[name] = { surface: t.color.surface, bg: t.color.bg, figure: m.empty, main: m.high, helping: m.low, outline: m.outline };
  }
  return JSON.stringify(out, null, 2) + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = await buildTheme();
  if (process.argv.includes('--check')) {
    let now = '';
    try { now = readFileSync(OUT, 'utf8'); } catch { /* missing */ }
    if (now !== text) { console.error(`${OUT} is out of date: run node scripts/make-video-theme.mjs`); process.exit(1); }
    console.log('video theme: ok');
  } else {
    writeFileSync(OUT, text);
    console.log(`wrote ${OUT}`);
  }
}
