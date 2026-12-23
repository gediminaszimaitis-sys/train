// Checks a data copy (JSON) on this computer and turns it into SQL that restores it. Nothing is sent anywhere: the file is read
// from disk, the result is printed or written to disk.
//
//   node scripts/backup-tool.mjs check <copy.json>
//   node scripts/backup-tool.mjs sql <copy.json> --user <user id> [--out restore.sql]
//
// "sql" is for an EMPTY database (or the same one: every row is added only if it is not there yet, so running it twice adds
// nothing). It is run by a person with database access (psql), not by the app. Real copies stay out of git (use private/).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const TABLES = [
  'train_exercises', 'train_exercise_muscles', 'train_exercise_aliases', 'train_exercise_settings', 'train_routines',
  'train_routine_exercises', 'train_imports', 'train_workouts', 'train_workout_exercises', 'train_sets', 'train_cardio',
];
// Parents first. Each of them is inserted by one statement with a conflict rule, so a second run adds nothing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const checksumOf = (tables) => 'sha1:' + createHash('sha1').update(JSON.stringify(tables)).digest('hex');
const countOf = (table, rows) => {
  const key = table === 'train_imports' ? 'undone_at' : 'deleted_at';
  return { total: rows.length, deleted: rows.filter((r) => r[key] !== null && r[key] !== undefined).length };
};

/** Everything that makes the file unusable or suspicious, as plain sentences (Lithuanian). Empty = the file is whole. */
export function problemsOf(file) {
  const out = [];
  if (!file || file.format !== 'train-backup') return ['Tai nėra TRAIN duomenų kopija (trūksta format: train-backup).'];
  if (![1, 2].includes(file.version)) out.push(`Nežinoma kopijos versija: ${file.version}.`);
  if (!file.tables || typeof file.tables !== 'object') return [...out, 'Trūksta lentelių.'];
  for (const t of TABLES) {
    if (!Array.isArray(file.tables[t])) { out.push(`Trūksta lentelės ${t}.`); continue; }
    const c = countOf(t, file.tables[t]);
    const w = file.row_counts?.[t];
    if (!w) out.push(`Trūksta eilučių skaičiaus lentelei ${t}.`);
    else if (w.total !== c.total || w.deleted !== c.deleted) out.push(`${t}: faile ${c.total} eil. (ištrintų ${c.deleted}), kopijos antraštėje ${w.total} (${w.deleted}).`);
  }
  if (out.length) return out;
  if (file.version >= 2) {
    if (!file.checksum) out.push('Trūksta kontrolinės sumos.');
    else if (file.checksum !== checksumOf(file.tables)) out.push('Kontrolinė suma nesutampa: failas pakeistas arba sugadintas.');
  }
  const ids = (t) => new Set(file.tables[t].map((r) => r.id));
  const need = (child, col, parent, label) => {
    const have = ids(parent);
    const missing = file.tables[child].filter((r) => r[col] !== null && r[col] !== undefined && !have.has(r[col])).length;
    if (missing) out.push(`${label}: ${missing} eil. rodo į įrašą, kurio faile nėra.`);
  };
  need('train_workout_exercises', 'workout_id', 'train_workouts', 'Pratimai treniruotėse');
  need('train_sets', 'workout_exercise_id', 'train_workout_exercises', 'Serijos');
  need('train_cardio', 'workout_id', 'train_workouts', 'Kardio treniruotėse');
  need('train_routine_exercises', 'routine_id', 'train_routines', 'Rutinų pratimai');
  need('train_workouts', 'import_id', 'train_imports', 'Treniruotės ir importai');
  need('train_cardio', 'import_id', 'train_imports', 'Kardio ir importai');
  // exercises the file points at: its own, or a catalogue one that the file names (version 2)
  const known = new Set([...file.tables.train_exercises.map((r) => r.id), ...(file.shared_exercises ?? []).map((r) => r.id)]);
  if (file.version >= 2) {
    for (const [t, label] of [['train_workout_exercises', 'Treniruočių pratimai'], ['train_cardio', 'Kardio'], ['train_routine_exercises', 'Rutinų pratimai'], ['train_exercise_settings', 'Pratimų nustatymai']]) {
      const missing = file.tables[t].filter((r) => r.exercise_id && !known.has(r.exercise_id)).length;
      if (missing) out.push(`${label}: ${missing} eil. rodo į pratimą, kurio faile nėra.`);
    }
  }
  return out;
}

export function summaryLines(file) {
  const lines = TABLES.map((t) => `${t.padEnd(26)} ${String(file.tables[t].length).padStart(6)}  (ištrintų ${countOf(t, file.tables[t]).deleted})`);
  lines.push(`Telefone likusių treniruočių (į SQL neįtraukiamos): ${(file.phone_workouts ?? []).length}`);
  return lines;
}

const lit = (rows) => {
  let tag = 'train_json';
  const text = JSON.stringify(rows);
  while (text.includes(`$${tag}$`)) tag += 'x';
  return `$${tag}$${text}$${tag}$::jsonb`;
};

/** SQL that puts the file's rows under `userId`. Needs the user to exist already (sign up first). Adds only what is missing. */
export function restoreSql(file, userId) {
  if (!UUID.test(userId)) throw new Error('Naudotojo ID turi būti UUID.');
  const own = (rows) => rows.map((r) => (r.user_id === null || r.user_id === undefined ? r : { ...r, user_id: userId }));
  const out = [
    '-- TRAIN: duomenų kopijos atkūrimas. Kiekviena eilutė pridedama tik jei jos dar nėra; paleidus dar kartą nieko nepadaugėja.',
    'begin;',
    "select set_config('train.save', 'on', true), set_config('train.save_routine', 'on', true);",
    `do $$ begin if not exists (select 1 from auth.users where id = '${userId}') then raise exception 'Naudotojo ${userId} nėra: pirma užsiregistruokite'; end if; end $$;`,
  ];
  for (const t of TABLES) {
    const rows = own(file.tables[t]);
    if (rows.length === 0) continue;
    // Exercises of the catalogue (user_id null) are not in the file's tables: the database brings them.
    out.push(`insert into public.${t} select * from jsonb_populate_recordset(null::public.${t}, ${lit(rows)}) on conflict do nothing;`);
  }
  if (file.profile) out.push(`insert into public.train_profiles select * from jsonb_populate_record(null::public.train_profiles, ${lit(own([file.profile])[0])}) on conflict do nothing;`);
  out.push('commit;');
  return out.join('\n') + '\n';
}

function main(argv) {
  const [cmd, path, ...rest] = argv;
  if (!['check', 'sql'].includes(cmd) || !path) {
    console.error('Naudojimas:\n  node scripts/backup-tool.mjs check <kopija.json>\n  node scripts/backup-tool.mjs sql <kopija.json> --user <naudotojo id> [--out restore.sql]');
    return 2;
  }
  let file;
  try {
    file = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    console.error('Failo nepavyko perskaityti kaip JSON.');
    return 1;
  }
  const problems = problemsOf(file);
  if (problems.length) {
    console.error('✗ Kopija netinkama:');
    for (const p of problems) console.error('  - ' + p);
    return 1;
  }
  if (cmd === 'check') {
    console.log(`✓ Kopija tvarkinga (versija ${file.version}, sukurta ${file.created_at}, DB versija ${file.schema_version ?? '?'}).`);
    for (const l of summaryLines(file)) console.log('  ' + l);
    if (file.version < 2) console.log('  Pastaba: versija 1 neturi kontrolinės sumos ir pratimų pavadinimų.');
    return 0;
  }
  const u = rest.indexOf('--user');
  const o = rest.indexOf('--out');
  if (u < 0 || !rest[u + 1]) {
    console.error('Trūksta --user <naudotojo id>.');
    return 2;
  }
  const sql = restoreSql(file, rest[u + 1]);
  if (o >= 0 && rest[o + 1]) {
    writeFileSync(rest[o + 1], sql);
    console.log(`✓ SQL įrašytas: ${rest[o + 1]} (${sql.length} simbolių). Tikri duomenys – nekelkite į git (naudokite private/).`);
  } else process.stdout.write(sql);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
