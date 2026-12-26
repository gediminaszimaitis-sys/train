// "What would the weight rule have suggested?" over a whole history (TR-2.2). READ-ONLY: it only reads a CSV file and prints.
// The file is the app's own CSV export (Settings -> copy -> CSV). Run on your own computer; the real history is never put in git
// (keep the file in the ignored folder `private/`).
//   node scripts/suggest-history.mjs private/train-treniruotes-2026-12-14.csv [--today 2026-12-26] [--exercise "Štangos"] [--last 8] [--rep-min 10] [--rep-max 12]
import { readFileSync } from 'node:fs';

import { loadDomain } from './load-domain.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
if (!file) {
  console.error('Usage: node scripts/suggest-history.mjs <export.csv> [--today YYYY-MM-DD] [--exercise text] [--last N] [--rep-min N] [--rep-max N]');
  process.exit(2);
}
const today = opt('today', new Date().toISOString().slice(0, 10));
const only = opt('exercise', '').toLowerCase();
const last = Number(opt('last', '8'));
const num = (v) => (v === undefined ? null : Number(v));

const { sessionsFromExportCsv, replayExercise } = await loadDomain('suggestion-replay');
const { reasonText } = await loadDomain('suggestion-text');
const { parseCsv } = await loadDomain('csv');

// the catalogue gives each exercise's kind, how it is loaded and its equipment step; an exercise that is not there (an own one) has no step
const cat = parseCsv(readFileSync('data/train/pratimai.csv', 'utf8').replace(/^\uFEFF/, ''));
const [h, ...rows] = cat.rows;
const idx = (n) => h.indexOf(n);
const catalogue = new Map(rows.map((r) => [r[idx('name_lt')], { kind: r[idx('kind')], loadKind: r[idx('load_kind')], stepKg: r[idx('step_kg')] === '' ? null : Number(r[idx('step_kg')]) }]));

const read = sessionsFromExportCsv(readFileSync(file, 'utf8'));
if ('error' in read) {
  console.error(`Cannot read the file: ${read.error}`);
  process.exit(1);
}
const kg = (n) => (n === null ? '–' : String(n).replace('.', ','));
const counts = new Map();
let followed = 0;
let compared = 0;
for (const [name, sessions] of [...read.sessions].sort((a, b) => a[0].localeCompare(b[0], 'lt'))) {
  if (only && !name.toLowerCase().includes(only)) continue;
  const c = catalogue.get(name) ?? { kind: 'strength', loadKind: 'external', stepKg: null };
  const rowsOut = replayExercise({ name, ...c }, sessions, read.allDates, today, { repMin: num(opt('rep-min')), repMax: num(opt('rep-max')) });
  for (const r of rowsOut) {
    counts.set(r.suggestion.code, (counts.get(r.suggestion.code) ?? 0) + 1);
    if (r.followed !== null) { compared++; if (r.followed) followed++; }
  }
  console.log(`\n${name}  (${c.loadKind}, žingsnis ${c.stepKg === null ? 'nežinomas' : kg(c.stepKg) + ' kg'}, ${sessions.length} treniruočių)`);
  for (const r of rowsOut.slice(-last)) {
    const s = r.suggestion;
    const said = s.reps.length ? `${kg(s.weight)} kg × ${s.reps.join('/')}` : '(nesiūloma)';
    const did = r.next ? `kitą kartą ${r.next.date}: ${kg(r.next.weight)} kg × ${r.next.reps.join('/')} ${r.followed === null ? '' : r.followed ? '✓ pagal siūlymą' : '✗ kitaip'}` : 'DABAR (kitos treniruotės dar nėra)';
    console.log(`  ${r.date}: padaryta ${kg(r.done.weight)} kg × ${r.done.reps.join('/')} (RPE ${r.done.rpe.map((x) => (x === null ? '–' : kg(x))).join('/')}) → [${s.code}] siūloma ${said}; ${did}`);
    console.log(`      ${reasonText(s)}`);
  }
}
console.log('\nSuvestinė (kiek kartų kuri taisyklės eilutė pasirinkta, visos treniruotės):');
for (const [code, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${code}: ${n}`);
if (compared) console.log(`Kitos treniruotės atitiko siūlymą: ${followed} iš ${compared} (${Math.round((followed / compared) * 100)} %)`);
