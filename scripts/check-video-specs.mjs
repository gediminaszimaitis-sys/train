// Checks the exercise video descriptions in data/train/video/*.json: every one belongs to a catalogue exercise, has the fields the tools
// and the app need, a reference link field (may be empty) and the "checked by the owner" mark, and its loop is well formed.
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

import { parseCatalogue } from './make-exercise-seed.mjs';

const DIR = 'data/train/video';
const catalogue = parseCatalogue(readFileSync('data/train/pratimai.csv', 'utf8'));
const SOURCES = ['text', 'decision'];
const problems = [];

for (const file of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  const where = `${DIR}/${file}`;
  const bad = (msg) => problems.push(`${where}: ${msg}`);
  let spec;
  try {
    spec = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
  } catch (e) {
    bad(`not valid JSON (${e.message})`);
    continue;
  }
  if (spec.slug !== basename(file, '.json') || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(spec.slug ?? '')) bad('slug must equal the file name (lower case, dashes)');
  if (!catalogue.some((r) => r.hevy === spec.exercise)) bad(`exercise "${spec.exercise}" is not in data/train/pratimai.csv`);
  if (typeof spec.reference_url !== 'string') bad('reference_url must be a string (empty until the owner gives a link)');
  else if (spec.reference_url !== '' && !/^https:\/\//.test(spec.reference_url)) bad('reference_url must be empty or an https link');
  if (typeof spec.checked_by_owner !== 'boolean') bad('checked_by_owner must be true or false');
  if (!Array.isArray(spec.extra_references) || spec.extra_references.some((u) => typeof u !== 'string' || !/^https:\/\//.test(u))) bad('extra_references must be a list of https links (may be empty)');
  if (!Number.isInteger(spec.fps) || spec.fps < 12 || spec.fps > 60) bad('fps must be a whole number from 12 to 60');
  if (!Array.isArray(spec.phases) || spec.phases.length < 2) bad('phases must list the parts of one repetition');
  else {
    let total = 0;
    for (const p of spec.phases) {
      if (!(p.s > 0)) bad(`phase ${p.name}: s must be positive`);
      total += p.s;
      if (p.to !== undefined && !['top', 'bottom'].includes(p.to)) bad(`phase ${p.name}: "to" must be top or bottom`);
    }
    if (total < 2 || total > 4) bad(`one repetition lasts ${total.toFixed(2)} s; it must be 2 to 4 s`);
    if (Math.abs(total * spec.fps - Math.round(total * spec.fps)) > 1e-6) bad('the loop length must be a whole number of frames');
  }
  for (const cam of ['side', 'angle']) if (!spec.cameras?.[cam]) bad(`camera "${cam}" is missing`);
  for (const [name, p] of Object.entries(spec.params ?? {})) {
    if (p.value === undefined || !SOURCES.includes(p.source) || typeof p.note !== 'string' || !p.note) bad(`param ${name} needs value, source (${SOURCES.join('/')}) and note`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('video specs: ok');
