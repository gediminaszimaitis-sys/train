// TR-1.7 PR 2: the step-by-step texts of exercises (table train_exercise_info) from the catalogue data.
//   node scripts/make-info-sql.mjs            write the migrations and their check scripts (only before they are applied anywhere)
//   node scripts/make-info-sql.mjs --check    fail if the files differ from what the data would give (run by `npm run check`)
// English steps: the catalogue's own text (data/train/katalogas/free-exercise-db.json), review = 'source'.
// Lithuanian steps: data/train/katalogas/aprasymai-lt.txt, our own short wording, review = 'machine' (not yet read by the owner).
// Batch 1 = the owner's 62: the catalogue entries they are the same as or borrow from. Part 1 goes to the owner's exercises
// (works as soon as catalogue step 1 is applied); part 2 goes to the 8 new exercises they borrow from (needs catalogue step 2).
// Batch 2 (TR-1.7 PR 2 continued) = every other catalogue exercise that has steps: PARTS migrations of PART_SIZE exercises each,
// in a fixed order (category, then name), Lithuanian texts in data/train/katalogas/aprasymai-lt-2.txt. A part whose
// exercises are not all translated yet is simply not generated. Part inserts use "on conflict do nothing": an existing row (also one the owner has
// corrected) is never touched, and running a part twice changes nothing. One common check script covers all parts and batch 1.
// Applied migrations are never edited.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { build, loadData } from './make-catalogue-sql.mjs';

export const TABLE_VERSION = '20261221120000_train_exercise_info';
export const BORROWED_VERSION = '20261221130000_train_exercise_info_borrowed';
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;

export function readLt(read = (p) => readFileSync(p, 'utf8')) {
  const out = new Map();
  for (const line of read('data/train/katalogas/aprasymai-lt.txt').split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf('|');
    const name = line.slice(0, i);
    if (out.has(name)) throw new Error(`aprasymai-lt.txt: ${name} repeats`);
    out.set(name, line.slice(i + 1).split('¶').map((s) => s.trim()).filter(Boolean));
  }
  return out;
}

/** Info rows of batch 1: [exercise id, source entry, held by one of the 62 (true) or by a new exercise (false)]. */
export function batch1(data, b) {
  const byId = new Map(data.source.map((e) => [e.id, e]));
  const lt = readLt();
  const ours = new Set(b.ourRows.map((r) => r.id));
  const rows = [];
  for (const [sourceId, exId] of b.holder) {
    const wanted = Object.values(data.mapping).some((m) => m.source_id === sourceId);
    if (!wanted) continue;
    const e = byId.get(sourceId);
    const steps = lt.get(e.name);
    if (!steps) throw new Error(`aprasymai-lt.txt has no text for ${e.name}`);
    if (!e.instructions.length) throw new Error(`${e.name}: the source has no steps`);
    rows.push({ exId, name: e.name, en: e.instructions, lt: steps, ofOurs: ours.has(exId) });
  }
  for (const name of lt.keys()) if (!rows.some((r) => r.name === name)) throw new Error(`aprasymai-lt.txt: ${name} is not in batch 1`);
  rows.sort((x, y) => x.name.localeCompare(y.name));
  return rows;
}

const rowsSql = (rows) =>
  rows
    .flatMap((r) => [
      [r.exId, 'en', r.en, 'source'],
      [r.exId, 'lt', r.lt, 'machine'],
    ])
    .map(([id, lang, steps, review]) => `  (md5('info:' || '${id}' || ':${lang}')::uuid, '${id}', '${lang}', ${q(JSON.stringify(steps))}::jsonb, '${review}')`)
    .join(',\n');

const TABLE_SQL = `-- TR-1.7 PR 2: step-by-step texts of exercises, one row per exercise and language ('en', 'lt'), shared by everybody.
-- English = the catalogue's own steps (review 'source'); Lithuanian = our own short wording (review 'machine' until the owner
-- has read it). An exercise that only borrows a description (train_exercises.info_from) has no row of its own: the phone reads
-- the row of the exercise it borrows from. Rows are written by migrations only; the app can read them, nothing else.
-- This part holds the owner's exercises that are the same as a catalogue entry; part 2 holds the new exercises they borrow from.

create table public.train_exercise_info (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.train_exercises (id) on delete cascade,
  lang text not null check (lang in ('en', 'lt')),
  steps jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 40),
  review text not null check (review in ('source', 'machine', 'reviewed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exercise_id, lang)
);
create trigger train_exercise_info_updated before update on public.train_exercise_info for each row execute function public.train_set_updated_at();
alter table public.train_exercise_info enable row level security;
revoke all on public.train_exercise_info from anon, authenticated, public;
grant select on public.train_exercise_info to authenticated;
grant all on public.train_exercise_info to service_role;
create policy train_exercise_info_select on public.train_exercise_info for select to authenticated using (true);

`;

// 842 exercises in 6 parts of at most ~240 KB of SQL (the owner pasted 233 KB and 254 KB scripts into the SQL Editor without trouble).
// Part 1 is applied; the sizes are fixed (not computed from the texts) so that no part changes when a text is corrected.
export const PART_SIZES = [141, 144, 145, 131, 181, 100];
export const PART_COUNT = PART_SIZES.length;
export const PART_VERSIONS = ['20261229100000', '20261229110000', '20261229120000', '20261229130000', '20261229140000', '20261229150000'];
export const partName = (n) => `train_exercise_info_part${n}`;
export const POOL_FILE = 'data/train/katalogas/aprasymai-lt-2.txt';
const CATEGORY_ORDER = ['strength', 'powerlifting', 'olympic weightlifting', 'strongman', 'plyometrics', 'stretching', 'cardio'];

/** Every catalogue exercise with steps that batch 1 does not hold, in the fixed order, cut into PART_COUNT parts. */
export function batch2(data, b) {
  const have = new Set(batch1(data, b).map((r) => r.name));
  const all = data.source
    .filter((e) => e.instructions?.length && !have.has(e.name))
    .map((e) => {
      const exId = b.holder.get(e.id);
      if (!exId) throw new Error(`${e.name}: no exercise holds this source entry`);
      return { exId, name: e.name, en: e.instructions.filter((x) => x.trim()), category: e.category }; // a blank step in the source is dropped
    });
  const rank = (c) => {
    const i = CATEGORY_ORDER.indexOf(c);
    if (i < 0) throw new Error(`unknown category ${c}`);
    return i;
  };
  all.sort((x, y) => rank(x.category) - rank(y.category) || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  const total = PART_SIZES.reduce((a, b) => a + b, 0);
  if (all.length !== total) throw new Error(`${all.length} exercises, but the parts hold ${total}`);
  let from = 0;
  return PART_SIZES.map((n) => all.slice(from, (from += n)));
}

/** The Lithuanian texts written so far (one file for all parts: English name | steps separated by ¶), by English name. */
export function readPool(read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')) {
  const lt = new Map();
  for (const line of read(POOL_FILE).split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf('|');
    const name = line.slice(0, i);
    if (lt.has(name)) throw new Error(`${POOL_FILE}: ${name} repeats`);
    lt.set(name, line.slice(i + 1).split('¶').map((x) => x.trim()).filter(Boolean));
  }
  return lt;
}

/** The rows of a part, or null while some of its exercises have no Lithuanian text yet (a part is made whole or not at all). */
export function readPart(exercises, pool) {
  if (!exercises.every((e) => pool.get(e.name)?.length)) return null;
  return exercises.map((e) => {
    const steps = pool.get(e.name);
    if (steps.length > 40) throw new Error(`${e.name}: over 40 steps`);
    return { ...e, lt: steps };
  });
}

const stepsHash = (steps) => createHash('md5').update(steps.join('¶')).digest('hex');

export function outputs(data = loadData()) {
  const o = outputsBase(data);
  const b = build(data);
  const exercises = batch2(data, b);
  const pool = readPool();
  const known = new Set(exercises.flat().map((e) => e.name));
  for (const name of pool.keys()) if (!known.has(name)) throw new Error(`${POOL_FILE}: ${name} is not an exercise of the parts`);
  const parts = [];
  for (let n = 1; n <= PART_COUNT; n++) {
    const rows = readPart(exercises[n - 1], pool);
    if (rows) parts.push({ n, rows });
  }
  const files = { ...o.files };
  for (const { n, rows } of parts) {
    const version = `${PART_VERSIONS[n - 1]}_${partName(n)}`;
    files[`supabase/migrations/${version}.sql`] = `-- TR-1.7 PR 2 continued: step texts, part ${n} of ${PART_COUNT} (${rows.length} exercises, English = the catalogue's own steps, Lithuanian = our translation, review 'machine').
-- Needs the catalogue (20261221110000_train_catalogue_exercises) and the table (20261221120000_train_exercise_info).
-- A text that already exists (also one the owner has corrected) is left as it is, so running this twice changes nothing.

insert into public.train_exercise_info (id, exercise_id, lang, steps, review) values
${rowsSql(rows)}
on conflict (exercise_id, lang) do nothing;
`;
  }
  if (parts.length > 0) {
    const ids = (list) => list.map((r) => `'${r.exId}'`).join(', ');
    const all = parts.flatMap((p) => p.rows);
    const old = o.rows.flatMap((r) => [[r.exId, 'en', stepsHash(r.en)], [r.exId, 'lt', stepsHash(r.lt)]]);
    const cols = [
      ...parts.map(({ n, rows }) => [`dalis_${n}`, `(select count(*) from public.train_exercise_info where exercise_id in (${ids(rows)}))`, rows.length * 2]),
      ['en_ir_lt_kiekvienam', `(select count(*) from (select exercise_id from public.train_exercise_info where exercise_id in (${ids(all)}) group by exercise_id having count(distinct lang) = 2) x)`, all.length],
      ['lt_nepatikrinti', `(select count(*) from public.train_exercise_info where exercise_id in (${ids(all)}) and lang = 'lt' and review = 'machine')`, all.length],
      ['istorijos_eilutes', `(select count(*) from supabase_migrations.schema_migrations where version in (${parts.map((p) => `'${PART_VERSIONS[p.n - 1]}'`).join(', ')}))`, parts.length],
      [
        'seni_53_nepakite',
        `(select count(*) from (values\n${old.map(([id, lang, h]) => `      ('${id}'::uuid, '${lang}', '${h}')`).join(',\n')}\n    ) as v (id, lang, h)\n    join public.train_exercise_info i on i.exercise_id = v.id and i.lang = v.lang\n    where md5((select string_agg(t.s, '¶' order by t.o) from jsonb_array_elements_text(i.steps) with ordinality as t (s, o))) = v.h)`,
        old.length,
      ],
    ];
    files['supabase/manual/train_exercise_info_texts.check.sql'] = `-- TRAIN: check of the step texts (parts ${parts.map((p) => p.n).join(', ')} of ${PART_COUNT}). Run in the Supabase SQL Editor after the parts; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true. It only reads: it changes nothing. (Generated by scripts/make-info-sql.mjs.)
--   dalis_N                 the rows of each part: English and Lithuanian text for each exercise (2 per exercise)
--   en_ir_lt_kiekvienam     exercises that have both an English and a Lithuanian text
--   lt_nepatikrinti         Lithuanian texts still marked "machine" (all of them until you read them)
--   seni_53_nepakite        the first 53 texts (batch 1), both languages, are exactly as they were made (106 = unchanged).
--                           If you corrected one of them on purpose, this is lower and viskas_gerai is false: that is expected.
select r.*,
  (
${cols.map(([n, , w]) => `    r.${n} = ${w}`).join('\n    and ')}
  ) as viskas_gerai
from (
  select
${cols.map(([n, e]) => `  ${e} as ${n}`).join(',\n')}
) as r;
`;
  }
  return { files, rows: o.rows, parts, exercises, pool };
}

function outputsBase(data = loadData()) {
  const b = build(data);
  const rows = batch1(data, b);
  const mine = rows.filter((r) => r.ofOurs);
  const borrowed = rows.filter((r) => !r.ofOurs);
  const head = (n) => `insert into public.train_exercise_info (id, exercise_id, lang, steps, review) values\n`;
  const part1 = `${TABLE_SQL}${head()}${rowsSql(mine)};\n`;
  const part2 = `-- TR-1.7 PR 2, part 2: the texts of the new exercises that the owner's exercises borrow a description from.
-- Needs catalogue step 2 (20261221110000_train_catalogue_exercises) to be applied first.

${head()}${rowsSql(borrowed)};
`;
  const check = (version, parts) => {
    const cols = parts.map(([n, e]) => `  ${e} as ${n},`).join('\n');
    const all = parts.map(([, e, w]) => `    ${e} = ${w}`).join('\n    and');
    return `-- TRAIN: check after ${version}. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true. It only reads: it changes nothing. (Generated by scripts/make-info-sql.mjs.)
select
${cols}
  (
${all}
  ) as viskas_gerai;
`;
  };
  const ids = (list) => list.map((r) => `'${r.exId}'`).join(', ');
  const c1 = [
    ['lentele', `(select count(*) from pg_tables where schemaname = 'public' and tablename = 'train_exercise_info' and rowsecurity)`, 1],
    ['anon_teises', `(select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_exercise_info' and grantee in ('anon', 'PUBLIC'))`, 0],
    ['rasymo_teises', `(select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'train_exercise_info' and grantee = 'authenticated' and privilege_type <> 'SELECT')`, 0],
    ['tekstai', `(select count(*) from public.train_exercise_info where exercise_id in (${ids(mine)}))`, mine.length * 2],
    ['istorijos_eilute', `(select count(*) from supabase_migrations.schema_migrations where version = '${TABLE_VERSION.slice(0, 14)}')`, 1],
  ];
  const c2 = [
    ['skolinami_tekstai', `(select count(*) from public.train_exercise_info where exercise_id in (${ids(borrowed)}))`, borrowed.length * 2],
    ['istorijos_eilute', `(select count(*) from supabase_migrations.schema_migrations where version = '${BORROWED_VERSION.slice(0, 14)}')`, 1],
  ];
  return {
    files: {
      [`supabase/migrations/${TABLE_VERSION}.sql`]: part1,
      [`supabase/migrations/${BORROWED_VERSION}.sql`]: part2,
      [`supabase/manual/${TABLE_VERSION}.check.sql`]: check(TABLE_VERSION, c1),
      [`supabase/manual/${BORROWED_VERSION}.check.sql`]: check(BORROWED_VERSION, c2),
    },
    rows,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { files, rows, parts } = outputs();
  if (process.argv[2] === '--check') {
    const bad = Object.entries(files).filter(([p, t]) => !existsSync(p) || readFileSync(p, 'utf8') !== t).map(([p]) => p);
    for (const { n } of parts) {
      const d = `supabase/manual/${PART_VERSIONS[n - 1]}_${partName(n)}.dashboard.sql`;
      const m = `supabase/migrations/${PART_VERSIONS[n - 1]}_${partName(n)}.sql`;
      if (!existsSync(d) || !readFileSync(d, 'utf8').includes(readFileSync(m, 'utf8').trimEnd())) bad.push(d);
    }
    if (bad.length) {
      console.error(`These files do not match the data: ${bad.join(', ')}\nRun: node scripts/make-info-sql.mjs (only before the migrations are applied anywhere)`);
      process.exit(1);
    }
    console.log(`Info files match the data: ${rows.length} exercises in batch 1, ${parts.reduce((a, p) => a + p.rows.length, 0)} in ${parts.length} of ${PART_COUNT} parts, English and Lithuanian`);
  } else {
    for (const [p, t] of Object.entries(files)) writeFileSync(p, t);
    for (const { n } of parts) execFileSync('node', ['scripts/make-dashboard-sql.mjs', `supabase/migrations/${PART_VERSIONS[n - 1]}_${partName(n)}.sql`], { stdio: 'inherit' });
    console.log(`Written: ${Object.keys(files).join(', ')}`);
  }
}
