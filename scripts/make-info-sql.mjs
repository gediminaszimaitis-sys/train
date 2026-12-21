// TR-1.7 PR 2: the step-by-step texts of exercises (table train_exercise_info) from the catalogue data.
//   node scripts/make-info-sql.mjs            write the migrations and their check scripts (only before they are applied anywhere)
//   node scripts/make-info-sql.mjs --check    fail if the files differ from what the data would give (run by `npm run check`)
// English steps: the catalogue's own text (data/train/katalogas/free-exercise-db.json), review = 'source'.
// Lithuanian steps: data/train/katalogas/aprasymai-lt.txt, our own short wording, review = 'machine' (not yet read by the owner).
// Batch 1 = the owner's 62: the catalogue entries they are the same as or borrow from. Part 1 goes to the owner's exercises
// (works as soon as catalogue step 1 is applied); part 2 goes to the 8 new exercises they borrow from (needs catalogue step 2).
// More batches (the other exercises) are added later as new files; applied migrations are never edited.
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

export function outputs(data = loadData()) {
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
  const { files, rows } = outputs();
  if (process.argv[2] === '--check') {
    const bad = Object.entries(files).filter(([p, t]) => !existsSync(p) || readFileSync(p, 'utf8') !== t).map(([p]) => p);
    if (bad.length) {
      console.error(`These files do not match the data: ${bad.join(', ')}\nRun: node scripts/make-info-sql.mjs (only before the migrations are applied anywhere)`);
      process.exit(1);
    }
    console.log(`Info files match the data: ${rows.length} exercises, English and Lithuanian`);
  } else {
    for (const [p, t] of Object.entries(files)) writeFileSync(p, t);
    console.log(`Written: ${Object.keys(files).join(', ')}`);
  }
}
