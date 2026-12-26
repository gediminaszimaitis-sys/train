// Loads the TypeScript domain modules into plain node tests (no build tool needed): each file is transpiled with the
// TypeScript compiler into a temporary folder and the relative imports are pointed at the emitted .mjs files.
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

export async function loadDomain(name) {
  const src = 'src/train/domain';
  const out = mkdtempSync(join(tmpdir(), 'train-domain-'));
  for (const f of readdirSync(src).filter((x) => x.endsWith('.ts'))) {
    const js = ts.transpileModule(readFileSync(join(src, f), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText.replace(/from '(\.\/[^']+)'/g, "from '$1.mjs'").replace(/from '\.\.\/i18n\/lt'/g, "from './i18n-lt.mjs'");
    writeFileSync(join(out, f.replace(/\.ts$/, '.mjs')), js);
  }
  // the Lithuanian texts that some domain files import
  writeFileSync(join(out, 'i18n-lt.mjs'), ts.transpileModule(readFileSync('src/train/i18n/lt.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return import(pathToFileURL(join(out, `${name}.mjs`)).href);
}
