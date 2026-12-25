// TEMPORARY (branch claude/flaky-diagnosis only): counts runs and failures per test and project from a Playwright JSON report,
// and sorts the failures of the diagnosis spec by hypothesis. Usage: node scripts/flaky-summary.mjs <report.json> [label]
import { readFileSync } from 'node:fs';

const [file, label = ''] = process.argv.slice(2);
let report;
try { report = JSON.parse(readFileSync(file, 'utf8')); } catch { console.log(`${label}: no report (${file})`); process.exit(0); }
const rows = new Map();
const classes = new Map();
const notes = [];
const walk = (suite) => {
  for (const s of suite.suites ?? []) walk(s);
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      const key = `${spec.file} :: ${spec.title} [${t.projectName}]`;
      const r = rows.get(key) ?? { runs: 0, failed: 0, errors: new Map() };
      const last = t.results[t.results.length - 1];
      r.runs++;
      if (!last || last.status !== 'passed') {
        r.failed++;
        const msg = ((last?.errors ?? []).map((x) => (x.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n')[0]).join(' || ') || last?.status || '?').slice(0, 260);
        const loc = last?.errors?.[0]?.location ? ` @ line ${last.errors[0].location.line}` : '';
        r.errors.set(msg + loc, (r.errors.get(msg + loc) ?? 0) + 1);
      }
      for (const a of t.annotations ?? []) {
        if (a.type !== 'diag') continue;
        try {
          const d = JSON.parse(a.description);
          if (d.ok === false || d.atMs !== undefined) notes.push(`${t.projectName} :: ${spec.title.slice(0, 40)}: ${a.description.slice(0, 1500)}`);
          if (d.class) classes.set(`${t.projectName}: ${d.class}`, (classes.get(`${t.projectName}: ${d.class}`) ?? 0) + 1);
        } catch { /* not ours */ }
      }
      rows.set(key, r);
    }
  }
};
for (const s of report.suites ?? []) walk(s);
console.log(`\n### ${label}\n\n| test | runs | failed |\n|---|---|---|`);
for (const [k, r] of rows) console.log(`| ${k} | ${r.runs} | ${r.failed} |`);
for (const [k, r] of rows) for (const [m, n] of r.errors) console.log(`- ${k}: ${n} x ${m}`);
if (classes.size) {
  console.log('\nDiagnosis of the failures of "starting a workout" (hypothesis: count):');
  for (const [k, n] of classes) console.log(`- ${k}: ${n}`);
}

if (notes.length) {
  console.log('\nNotes of the failed runs (max 6):');
  for (const n of notes.slice(0, 6)) console.log('- ' + n);
}
