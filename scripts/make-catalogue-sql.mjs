// TR-1.7: builds the exercise catalogue migrations from the data files in data/train/katalogas/.
//   node scripts/make-catalogue-sql.mjs            write the migrations and their check scripts (only before they are applied anywhere)
//   node scripts/make-catalogue-sql.mjs --check    fail if the files on disk differ from what the data would give (run by `npm run check`)
//   node scripts/make-catalogue-sql.mjs --report   print counts and the machine-made guesses, for reading
//
// Inputs (all in git; images are not):
//   data/train/pratimai.csv                  the owner's 62 exercises (their ids never change)
//   data/train/katalogas/free-exercise-db.json  copy of the source (see SOURCE.md there)
//   data/train/katalogas/susiejimas.json     for each of the 62: same as a source exercise / borrows its text / no match
//   data/train/katalogas/vertimai-lt.txt     Lithuanian name and synonyms of each source exercise that is imported (machine made, "neperžiūrėta")
// Outputs:
//   supabase/migrations/20261221100000_train_catalogue_schema.sql      columns, muscles, the 62 get their catalogue facts
//   supabase/migrations/20261221110000_train_catalogue_exercises.sql   the other source exercises (apply only when the screens can show ~900)
//   supabase/manual/<version>_<name>.check.sql                         one query each, "viskas_gerai" is true when all is well
// A source exercise is imported as its own exercise unless an exercise of the 62 is the SAME (movement, equipment and load kind all match).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { parseCatalogue, uuidV5 } from './make-exercise-seed.mjs';

export const SCHEMA_VERSION = '20261221100000_train_catalogue_schema';
export const EXERCISES_VERSION = '20261221110000_train_catalogue_exercises';
const SOURCE = 'free-exercise-db';
const SOURCE_LICENSE = 'Unlicense (data); images not used';
const SOURCE_VERSION = 'a304abf2afcf2d2e89db658431f2a1ae52b5ebf1';

export const MUSCLES = [
  'abductors', 'abs', 'adductors', 'back', 'biceps', 'calves', 'chest', 'forearms', 'front_delt', 'glutes', 'hamstrings', 'hip_flexors',
  'lower_back', 'neck', 'obliques', 'quads', 'rear_delt', 'side_delt', 'traps', 'triceps',
];
export const MOVEMENTS = [
  'squat', 'hinge', 'lunge', 'press', 'row', 'pulldown', 'curl', 'leg_curl', 'triceps_ext', 'leg_ext', 'fly', 'raise', 'core', 'calf',
  'shrug', 'carry', 'jump', 'olympic', 'stretch', 'cardio', 'other',
];
const CATEGORIES = { strength: 'strength', stretching: 'stretching', plyometrics: 'plyometrics', powerlifting: 'powerlifting', cardio: 'cardio', 'olympic weightlifting': 'olympic_weightlifting', strongman: 'strongman' };
const EQUIPMENT = {
  'body only': 'bodyweight', barbell: 'barbell', other: 'other', dumbbell: 'dumbbell', cable: 'cable', machine: 'machine', kettlebells: 'kettlebell',
  bands: 'band', 'medicine ball': 'medicine_ball', 'exercise ball': 'exercise_ball', 'foam roll': 'foam_roll', 'e-z curl bar': 'ez_bar',
};
const MUSCLE_OF = {
  abdominals: 'abs', abductors: 'abductors', adductors: 'adductors', biceps: 'biceps', calves: 'calves', chest: 'chest', forearms: 'forearms',
  glutes: 'glutes', hamstrings: 'hamstrings', lats: 'back', 'lower back': 'lower_back', 'middle back': 'back', neck: 'neck',
  quadriceps: 'quads', traps: 'traps', triceps: 'triceps',
};
const STEP_OF = { barbell: 2.5, ez_bar: 2.5, dumbbell: 2.5, kettlebell: 4, machine: 5, cable: 2.5 };

const q = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replaceAll("'", "''")}'`);
const exerciseId = (sourceId) => uuidV5(`source:${SOURCE}:${sourceId}`);

/** Movement type from the English name and the source category (a machine guess; the alternatives screen uses it). */
export function movementOf(name, category) {
  const n = name.toLowerCase();
  if (category === 'cardio') return 'cardio';
  if (category === 'stretching') return 'stretch';
  if (category === 'olympic_weightlifting') return 'olympic';
  if (category === 'plyometrics') return /throw|slam|push|press|pass/.test(n) ? 'other' : 'jump';
  if (category === 'strongman') return /carry|walk|drag|push|yoke|farmer/.test(n) ? 'carry' : 'other';
  const rules = [
    ['olympic', /\bclean\b|snatch|jerk/],
    ['triceps_ext', /tricep|skull ?crusher|pushdown|jm press|tate press|body-up/],
    ['leg_ext', /leg extension/],
    ['leg_curl', /leg curl|hamstring curl|glute.?ham/],
    ['calf', /calf|heel raise|toe raise|donkey/],
    ['shrug', /shrug/],
    ['lunge', /lunge|split squat|step.?up|step mill/],
    ['squat', /squat|leg press|sissy|wall sit/],
    ['hinge', /deadlift|good morning|pull.?through|hip thrust|glute bridge|hip bridge|hip raise|hip lift|hyperextension|back extension|swing|rack pull|glute kickback|one-legged cable kickback|butt lift|pelvic tilt/],
    ['pulldown', /pulldown|pull-?ups?|pullup|\bchin\b|chin-?up|chins|muscle up|climb|pullover/],
    ['row', /\brows?\b|face pull|high pull|upright|pull apart|shotgun|pull-in|bench pull/],
    ['curl', /curl/],
    ['fly', /\bfl(y|ye|yes)\b|flyes|crossover|butterfly|pec deck/],
    ['core', /crunch|sit-?up|plank|leg raise|knee raise|knee\/hip|twist|rollout|ab roller|\babs?\b|side bend|wood chop|pallof|dead bug|flutter|jackknife|vacuum|mountain|cocoon|scissor|superman|v-up|side bridge|bottoms up|hanging pike|leg lift|leg pull|oblique|reverse crunch|tuck/],
    ['raise', /raise|lateral|scaption|around the world|halo|windmill/],
    ['press', /press|push-?up|pushups|bench|dip\b|dips|thruster|jerk|floor press|svend|chest/],
  ];
  for (const [m, re] of rules) if (re.test(n)) return m;
  return 'other';
}

/** Front / side / rear deltoid from the English name. The source only says "shoulders", so every use of it is marked for review. */
export function deltOf(name) {
  const n = name.toLowerCase();
  if (/rear|reverse fl|face pull|back fl|pull apart|bent over.*(lateral|raise)|rear delt/.test(n)) return 'rear_delt';
  if (/lateral|side raise|upright|scaption|around the world|cuban|laterals|deltoid raise|one-arm side/.test(n)) return 'side_delt';
  return 'front_delt';
}

const BODYWEIGHT_NAME = /pull-?up|pullup|chin|dip\b|dips|muscle up|inverted row|hang|rope climb|ab roller|raise|crawl|push-?up|sit-?up|crunch|plank|squat jump/;

/** kind and load kind of a source exercise (never `assisted`: that is the owner's call). */
export function kindOf(e, equipment) {
  if (e.category === 'cardio') return { kind: 'cardio', loadKind: 'none' };
  if (e.category === 'stretching') return { kind: 'time', loadKind: 'bodyweight' };
  const kind = e.force === 'static' ? 'time' : 'strength';
  let loadKind;
  if (equipment === 'dumbbell' || equipment === 'kettlebell') loadKind = 'per_hand';
  else if (equipment === 'bodyweight' || equipment === 'exercise_ball' || equipment === 'foam_roll') loadKind = 'bodyweight';
  else if (equipment === 'other' && BODYWEIGHT_NAME.test(e.name.toLowerCase())) loadKind = 'bodyweight';
  else loadKind = 'external';
  return { kind, loadKind };
}

/** Our muscles of a source exercise: first main muscle share 1, every other 0.5; the deltoid split is a guess (review = true). */
export function musclesOf(e) {
  if (e.category === 'cardio') return [];
  const out = [];
  const add = (src, share) => {
    const m = src === 'shoulders' ? deltOf(e.name) : MUSCLE_OF[src];
    if (!m) throw new Error(`${e.id}: unknown muscle ${src}`);
    if (!out.some((x) => x.muscle === m)) out.push({ muscle: m, share, review: src === 'shoulders' });
  };
  e.primaryMuscles.forEach((m, i) => add(m, i === 0 ? 1 : 0.5));
  e.secondaryMuscles.forEach((m) => add(m, 0.5));
  if (out.length === 0) throw new Error(`${e.id}: no muscles`);
  if (out[0].share !== 1) throw new Error(`${e.id}: first muscle is not the main one`);
  return out;
}

export function loadData(read = (p) => readFileSync(p, 'utf8')) {
  const ours = parseCatalogue(read('data/train/pratimai.csv'));
  const source = JSON.parse(read('data/train/katalogas/free-exercise-db.json'));
  const mapping = JSON.parse(read('data/train/katalogas/susiejimas.json'));
  const translations = new Map();
  for (const line of read('data/train/katalogas/vertimai-lt.txt').split('\n')) {
    if (!line.trim()) continue;
    const [name, lt, syn = ''] = line.split('|');
    if (translations.has(name)) throw new Error(`vertimai-lt.txt: ${name} repeats`);
    translations.set(name, { lt: lt.trim(), synonyms: syn.split(';').map((s) => s.trim()).filter(Boolean) });
  }
  return { ours, source, mapping, translations };
}

export function build(data) {
  const { ours, source, mapping, translations } = data;
  const byId = new Map(source.map((e) => [e.id, e]));
  if (byId.size !== source.length) throw new Error('source ids repeat');

  // ---- mapping rules
  const holder = new Map(); // source id -> exercise id that "owns" it (one of the 62 when same, else the imported one)
  const ourRows = ours.map((r) => {
    const m = mapping[r.hevy];
    if (!m) throw new Error(`susiejimas.json has no row for ${r.hevy}`);
    if (m.mode !== 'none' && !byId.has(m.source_id)) throw new Error(`${r.hevy}: source id ${m.source_id} is not in the source`);
    const id = uuidV5('exercise:' + r.hevy);
    if (m.mode === 'same') {
      if (holder.has(m.source_id)) throw new Error(`${r.hevy}: source ${m.source_id} is already linked to another exercise`);
      holder.set(m.source_id, id);
    }
    return { ...r, id, map: m };
  });
  if (Object.keys(mapping).length !== ours.length) throw new Error('susiejimas.json has rows that are not in pratimai.csv');
  const imported = source.filter((e) => !holder.has(e.id));
  for (const e of imported) holder.set(e.id, exerciseId(e.id));

  // ---- the 62
  const hevyNames = new Set(ours.map((r) => r.hevy.toLowerCase()));
  const ourUpdates = ourRows.map((r) => {
    const s = r.map.mode === 'same' ? byId.get(r.map.source_id) : null;
    const category = s ? CATEGORIES[s.category] : r.kind === 'cardio' ? 'cardio' : 'strength';
    const equipment = r.hevy === 'EZ Bar Biceps Curl' ? 'ez_bar' : r.equipment;
    const alias = s && s.name.toLowerCase() !== r.hevy.toLowerCase() ? s.name : null;
    const infoFrom = r.map.mode === 'info_from' ? holder.get(r.map.source_id) : null;
    return {
      id: r.id, nameEn: r.hevy, equipment, category, level: s ? s.level : null, movement: movementOf(r.hevy, category),
      sourceId: s ? s.id : null, alias, infoFrom,
    };
  });

  // ---- the imported ones
  const usedEn = new Set(hevyNames);
  const usedLt = new Set(ours.map((r) => r.nameLt.toLowerCase()));
  const newRows = imported.map((e) => {
    const tr = translations.get(e.name);
    if (!tr) throw new Error(`vertimai-lt.txt has no name for ${e.name}`);
    if (usedEn.has(e.name.toLowerCase())) throw new Error(`English name repeats: ${e.name}`);
    usedEn.add(e.name.toLowerCase());
    if (usedLt.has(tr.lt.toLowerCase())) throw new Error(`Lithuanian name repeats: ${tr.lt} (${e.name})`);
    usedLt.add(tr.lt.toLowerCase());
    const equipment = EQUIPMENT[e.equipment];
    if (!equipment) throw new Error(`${e.id}: unknown equipment ${e.equipment}`);
    const category = CATEGORIES[e.category];
    if (!category) throw new Error(`${e.id}: unknown category ${e.category}`);
    const { kind, loadKind } = kindOf(e, equipment);
    const step = kind === 'cardio' || kind === 'time' || loadKind === 'bodyweight' ? null : (STEP_OF[equipment] ?? null);
    return {
      id: exerciseId(e.id), sourceId: e.id, nameEn: e.name, nameLt: tr.lt, kind, loadKind, equipment, step, category, level: e.level,
      movement: movementOf(e.name, category), muscles: musclesOf(e), synonyms: tr.synonyms,
    };
  });
  for (const name of translations.keys()) if (!imported.some((e) => e.name === name)) throw new Error(`vertimai-lt.txt: ${name} is not an imported source exercise`);

  // ---- catalogue aliases (never one that is a Hevy name, nor the name of another exercise)
  const hevy = new Set(ours.map((r) => r.hevy.toLowerCase()));
  const names = new Map(); // lower name -> exercise id (English and Lithuanian names)
  for (const r of ourRows) {
    names.set(r.hevy.toLowerCase(), r.id);
    names.set(r.nameLt.toLowerCase(), r.id);
  }
  for (const r of newRows) {
    names.set(r.nameEn.toLowerCase(), r.id);
    names.set(r.nameLt.toLowerCase(), r.id);
  }
  const aliasOwner = new Map();
  const aliases = [];
  const problems = [];
  const addAlias = (exId, text) => {
    const k = text.toLowerCase();
    if (names.get(k) === exId) return; // same as its own name: not needed
    if (hevy.has(k)) problems.push(`"${text}" is a Hevy name of another exercise`);
    else if (names.has(k)) problems.push(`"${text}" is the name of another exercise`);
    else if (aliasOwner.has(k)) problems.push(`"${text}" belongs to two exercises`);
    else {
      aliasOwner.set(k, exId);
      aliases.push({ id: exId, text });
    }
  };
  for (const u of ourUpdates) if (u.alias) addAlias(u.id, u.alias);
  for (const r of newRows) for (const s of r.synonyms) addAlias(r.id, s);
  if (problems.length) throw new Error(`catalogue aliases:\n${problems.join('\n')}`);

  return { ourRows, ourUpdates, newRows, aliases, holder, importedCount: imported.length, sourceCount: source.length };
}

// ------------------------------------------------------------------------------------------------ SQL

const SCHEMA_HEAD = `-- TR-1.7: exercise catalogue, step 1 of 2: the columns, the wider muscle list, and the catalogue facts of the owner's 62 exercises.
-- Nothing is deleted or renamed. The 62 keep their ids, their Lithuanian names, their Hevy names and their muscles; history,
-- routines and the Hevy import are not touched. A shared exercise now also has an English name (for the 62: the Hevy name).
--   source / source_id        the catalogue entry an exercise is the SAME as (same movement, equipment and load kind), else 'own'
--   info_from                 an exercise whose description and muscles this one only BORROWS ("aprašymas iš panašaus pratimo");
--                             it is filled in by step 2, because the target may be a new exercise
--   name_review               'machine' = the Lithuanian name is machine made and not yet read by the owner
--   category, level, movement the catalogue's own words; movement is a guess made from the name (used by alternatives)
--   train_exercise_muscles.needs_review  the source only says "shoulders"; the split into front/side/rear delt is a guess
-- Source: yuhonas/free-exercise-db at the commit in source_version (see data/train/katalogas/SOURCE.md). Images are not used.

alter table public.train_exercises
  add column name_en text check (name_en is null or btrim(name_en) <> ''),
  add column source text not null default 'own' check (source in ('own', '${SOURCE}')),
  add column source_id text check (source_id is null or btrim(source_id) <> ''),
  add column source_license text,
  add column source_version text,
  add column name_review text not null default 'reviewed' check (name_review in ('machine', 'reviewed')),
  add column category text check (category in ('strength', 'stretching', 'plyometrics', 'powerlifting', 'cardio', 'olympic_weightlifting', 'strongman')),
  add column level text check (level in ('beginner', 'intermediate', 'expert')),
  add column movement text check (movement in (${MOVEMENTS.map(q).join(', ')})),
  add column info_from uuid references public.train_exercises (id),
  add constraint train_exercises_info_from_other check (info_from is null or info_from <> id),
  add constraint train_exercises_source_pair check ((source = 'own') = (source_id is null)),
  add constraint train_exercises_own_source check (user_id is null or source = 'own'); -- only shared exercises can be linked to the catalogue

-- A catalogue entry belongs to at most one exercise.
create unique index train_exercises_one_source on public.train_exercises (source, source_id) where source_id is not null;
create index train_exercises_info_from on public.train_exercises (info_from) where info_from is not null;

alter table public.train_exercise_muscles drop constraint train_exercise_muscles_muscle_check;
alter table public.train_exercise_muscles add constraint train_exercise_muscles_muscle_check check (muscle in (
  ${MUSCLES.map(q).join(', ')}));
alter table public.train_exercise_muscles add column needs_review boolean not null default false;

alter table public.train_exercise_aliases drop constraint train_exercise_aliases_source_check;
alter table public.train_exercise_aliases add constraint train_exercise_aliases_source_check check (source in ('hevy', 'manual', 'catalogue'));
`;

function schemaSql(b) {
  const vals = b.ourUpdates.map((u) => {
    return `  (${q(u.id)}::uuid, ${q(u.nameEn)}, ${q(u.equipment)}, ${q(u.category)}, ${q(u.level)}, ${q(u.movement)}, ${q(u.sourceId)})`;
  });
  const al = b.aliases.filter((a) => b.ourUpdates.some((u) => u.id === a.id));
  return `${SCHEMA_HEAD}
-- The owner's 62: English name (the Hevy name), catalogue facts, and the link where the catalogue entry is the same exercise.
update public.train_exercises e set
  name_en = v.name_en,
  equipment = v.equipment,
  category = v.category,
  level = v.level,
  movement = v.movement,
  source = case when v.source_id is null then 'own' else '${SOURCE}' end,
  source_id = v.source_id,
  source_license = case when v.source_id is null then null else '${SOURCE_LICENSE}' end,
  source_version = case when v.source_id is null then null else '${SOURCE_VERSION}' end
from (values
${vals.join(',\n')}
) as v (id, name_en, equipment, category, level, movement, source_id)
where e.id = v.id and e.user_id is null;

-- Every shared exercise has an English name, and no two have the same.
alter table public.train_exercises add constraint train_exercises_shared_name_en check (user_id is not null or name_en is not null);
create unique index train_exercises_shared_name_en_unique on public.train_exercises (lower(name_en)) where user_id is null;

-- The catalogue's own name of an exercise, when it differs from the Hevy name (search finds it; the Hevy import does not use it).
insert into public.train_exercise_aliases (id, user_id, source, external_name, exercise_id) values
${al.map((a) => `  (${q(uuidV5('alias:catalogue:' + a.id + ':' + a.text.toLowerCase()))}, null, 'catalogue', ${q(a.text)}, ${q(a.id)})`).join(',\n')};
`;
}

function exercisesSql(b) {
  const rows = b.newRows.map((r) => {
    const o = {
      i: r.id, e: r.nameEn, l: r.nameLt, k: r.kind, d: r.loadKind, q: r.equipment, s: r.step, x: r.sourceId, c: r.category, v: r.level, m: r.movement,
      u: r.muscles.map((m) => (m.review ? [m.muscle, m.share, true] : [m.muscle, m.share])),
    };
    const a = b.aliases.filter((x) => x.id === r.id).map((x) => x.text);
    if (a.length) o.a = a;
    return JSON.stringify(o);
  });
  const infos = b.ourUpdates.filter((u) => u.infoFrom).map((u) => `  (${q(u.id)}::uuid, ${q(u.infoFrom)}::uuid)`);
  const json = `[\n${rows.join(',\n')}\n]`.replaceAll("'", "''");
  return `-- TR-1.7: exercise catalogue, step 2 of 2: ${b.importedCount} exercises of the catalogue that are not the same as one of the owner's 62.
-- Apply it only when the exercise list and the picker can show about ${62 + b.importedCount} exercises (they are not virtualised yet).
-- Every exercise here is shared (user_id null), has a machine-made Lithuanian name (name_review = 'machine'), and its
-- movement, load kind and equipment are guesses made from the catalogue's fields. The deltoid split is marked needs_review.
-- Short keys of the data below: i id, e English name, l Lithuanian name, k kind, d load kind, q equipment, s step_kg,
-- x catalogue id, c category, v level, m movement, u muscles [name, share, needs review], a other names.
-- Muscle and alias ids are derived from the exercise id, so a run of this file anywhere gives the same ids.
-- At the end the owner's exercises that only BORROW a description (info_from) are pointed at the exercise that has it.

with src as (
  select * from jsonb_to_recordset('${json}'::jsonb)
    as t (i uuid, e text, l text, k text, d text, q text, s numeric, x text, c text, v text, m text, u jsonb, a jsonb)
), ins as (
  insert into public.train_exercises
    (id, user_id, name_lt, name_en, kind, load_kind, equipment, step_kg, source, source_id, source_license, source_version, name_review, category, level, movement)
  select i, null, l, e, k, d, q, s, '${SOURCE}', x, '${SOURCE_LICENSE}', '${SOURCE_VERSION}', 'machine', c, v, m from src
  returning id
), mus as (
  insert into public.train_exercise_muscles (id, user_id, exercise_id, muscle, share, needs_review)
  select md5('muscle:' || s.i || ':' || (m.v ->> 0))::uuid, null, s.i, m.v ->> 0, (m.v ->> 1)::numeric, coalesce((m.v ->> 2)::boolean, false)
  from src s cross join lateral jsonb_array_elements(s.u) as m (v)
  where exists (select 1 from ins where ins.id = s.i)
  returning id
)
insert into public.train_exercise_aliases (id, user_id, source, external_name, exercise_id)
select md5('alias:catalogue:' || s.i || ':' || lower(a.v))::uuid, null, 'catalogue', a.v, s.i
from src s cross join lateral jsonb_array_elements_text(coalesce(s.a, '[]'::jsonb)) as a (v)
where exists (select 1 from ins where ins.id = s.i);

update public.train_exercises e set info_from = v.info_from
from (values
${infos.join(',\n')}
) as v (id, info_from)
where e.id = v.id and e.user_id is null;
`;
}

function counts(b) {
  const muscleRows = b.newRows.reduce((n, r) => n + r.muscles.length, 0);
  const newAliases = b.aliases.filter((a) => b.newRows.some((r) => r.id === a.id)).length;
  const ourAliases = b.aliases.length - newAliases;
  return {
    ours: b.ourUpdates.length,
    same: b.ourUpdates.filter((u) => u.sourceId).length,
    info: b.ourUpdates.filter((u) => u.infoFrom).length,
    imported: b.newRows.length,
    muscleRows,
    reviewRows: b.newRows.reduce((n, r) => n + r.muscles.filter((m) => m.review).length, 0),
    newAliases,
    ourAliases,
    cardio: b.newRows.filter((r) => r.kind === 'cardio').length,
  };
}

function checkSchema(b, c) {
  const ids = b.ourUpdates.map((u) => q(u.id)).join(', ');
  const parts = [
    ['stulpeliai', `(select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'train_exercises' and column_name in ('name_en', 'source', 'source_id', 'source_license', 'source_version', 'name_review', 'category', 'level', 'movement', 'info_from'))`, 10],
    ['raumenu_sarasas', `(select count(*) from pg_constraint where conname = 'train_exercise_muscles_muscle_check' and pg_get_constraintdef(oid) like '%neck%' and pg_get_constraintdef(oid) like '%adductors%' and pg_get_constraintdef(oid) like '%abductors%')`, 1],
    ['raumenu_zyma', `(select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'train_exercise_muscles' and column_name = 'needs_review')`, 1],
    ['slapyvardziu_saltinis', `(select count(*) from pg_constraint where conname = 'train_exercise_aliases_source_check' and pg_get_constraintdef(oid) like '%catalogue%')`, 1],
    ['mano_62_su_pavadinimu', `(select count(*) from public.train_exercises where user_id is null and name_en is not null and id in (${ids}))`, c.ours],
    ['susieti_su_saltiniu', `(select count(*) from public.train_exercises where user_id is null and source = '${SOURCE}' and id in (${ids}))`, c.same],
    ['katalogo_slapyvardziai', `(select count(*) from public.train_exercise_aliases where source = 'catalogue' and exercise_id in (${ids}))`, c.ourAliases],
    ['istorijos_eilute', `(select count(*) from supabase_migrations.schema_migrations where version = '${SCHEMA_VERSION.slice(0, 14)}')`, 1],
  ];
  return checkQuery(SCHEMA_VERSION, parts);
}

function checkExercises(b, c) {
  const ids = b.ourUpdates.filter((u) => u.infoFrom).map((u) => q(u.id)).join(', ');
  const parts = [
    ['nauji_pratimai', `(select count(*) from public.train_exercises where user_id is null and source = '${SOURCE}' and name_review = 'machine')`, c.imported],
    ['visi_saltinio_pratimai', `(select count(*) from public.train_exercises where user_id is null and source = '${SOURCE}')`, c.imported + c.same],
    ['raumenu_eilutes', `(select count(*) from public.train_exercise_muscles m join public.train_exercises e on e.id = m.exercise_id where e.name_review = 'machine' and m.deleted_at is null)`, c.muscleRows],
    ['raumenys_perziurai', `(select count(*) from public.train_exercise_muscles where needs_review and deleted_at is null)`, c.reviewRows],
    ['naujiems_slapyvardziai', `(select count(*) from public.train_exercise_aliases a join public.train_exercises e on e.id = a.exercise_id where a.source = 'catalogue' and e.name_review = 'machine')`, c.newAliases],
    ['aprasymas_is_panasaus', `(select count(*) from public.train_exercises where info_from is not null and id in (${ids}))`, c.info],
    ['istorijos_eilute', `(select count(*) from supabase_migrations.schema_migrations where version = '${EXERCISES_VERSION.slice(0, 14)}')`, 1],
  ];
  return checkQuery(EXERCISES_VERSION, parts);
}

function checkQuery(version, parts) {
  const cols = parts.map(([name, expr], i) => `  ${expr} as ${name}${','}`).join('\n');
  const all = parts.map(([, expr, want]) => `    ${expr} = ${want}`).join('\n    and');
  return `-- TRAIN: check after ${version}. Run in the Supabase SQL Editor; it returns ONE row.
-- Everything is fine when "viskas_gerai" is true. It only reads: it changes nothing. (Generated by scripts/make-catalogue-sql.mjs.)
select
${cols}
  (
${all}
  ) as viskas_gerai;
`;
}

// ------------------------------------------------------------------------------------------------ documents

const MUSCLE_LT = {
  abductors: 'Šlaunų atitraukiamieji', abs: 'Pilvo presas', adductors: 'Šlaunų pritraukiamieji', back: 'Nugara', biceps: 'Bicepsas', calves: 'Blauzdos',
  chest: 'Krūtinė', forearms: 'Dilbiai', front_delt: 'Pečiai (deltai)', glutes: 'Sėdmenys', hamstrings: 'Užpakalinė šlaunų dalis', hip_flexors: 'Klubo lenkiamieji',
  lower_back: 'Apatinė nugaros dalis', neck: 'Kaklas', obliques: 'Įstrižieji pilvo raumenys', quads: 'Keturgalvis', rear_delt: 'Pečiai (deltai)',
  side_delt: 'Pečiai (deltai)', traps: 'Trapecijos', triceps: 'Tricepsas',
};
const MODE_LT = {
  same: '**Tas pats** – šaltinio pratimas atskirai neimportuojamas',
  info_from: '**Pasiskolina aprašymą** – šaltinio pratimas importuojamas atskirai (aprašymas iš panašaus pratimo)',
  none: 'Be atitikmens – lieka savas',
};

function mappingDoc(data, b) {
  const byId = new Map(data.source.map((e) => [e.id, e]));
  const rows = b.ourRows.map((r) => {
    const m = r.map;
    const s = m.source_id ? byId.get(m.source_id) : null;
    const target = m.mode === 'info_from' ? (b.ourRows.find((o) => o.map.mode === 'same' && o.map.source_id === m.source_id)?.hevy ?? null) : null;
    const where = s ? `${s.name} (${EQUIPMENT[s.equipment]}${s.category === 'cardio' ? ', kardio' : ''})` : '–';
    const note = [m.note, target ? `Aprašymas bus iš savininko pratimo „${target}“` : ''].filter(Boolean).join('. ');
    return `| ${r.hevy} | ${r.nameLt} | ${r.equipment ?? 'nėra'} / ${r.loadKind} | ${m.mode === 'same' ? 'tas pats' : m.mode === 'info_from' ? 'pasiskolina' : 'be atitikmens'} | ${where} | ${note} |`;
  });
  const n = (mode) => b.ourRows.filter((r) => r.map.mode === mode).length;
  return `# TR-1.7 Savininko 62 pratimų susiejimas su katalogu

Sugeneruota \`scripts/make-catalogue-sql.mjs\` iš \`data/train/katalogas/susiejimas.json\`; ranka nekeisti. Šaltinis: yuhonas/free-exercise-db, commit \`${SOURCE_VERSION.slice(0, 12)}\`.

## Taisyklė

Savininko pratimas ir šaltinio pratimas yra **tas pats** tik kai sutampa visi trys: **judesys**, **įranga** (štanga, EZ štanga, hantelis, treniruoklis, lynas, guma, kūno svoris, pagalba) ir **krūvio rūšis**. Tik tada šaltinio pratimas atskirai neimportuojamas, o mūsų pratimas gauna nuorodą \`source_id\`. Šaltinio ID gali priklausyti tik vienam mūsų pratimui.

Kitu atveju (pvz. rumuniška trauka su hanteliais ↔ su štanga, prisitraukimai treniruokliu ↔ su guma) šaltinio pratimas importuojamas **kaip atskiras pratimas**, o mūsų pratimas jo aprašymą ir raumenis tik pasiskolina (\`info_from\`) ir bus pažymėtas „aprašymas iš panašaus pratimo“. Savininko pratimų pavadinimai, raumenys, ID ir Hevy pavadinimai nekeičiami.

Santrauka: tas pats – **${n('same')}**, pasiskolina – **${n('info_from')}**, be atitikmens – **${n('none')}**.

| Hevy pavadinimas | Lietuviškas pavadinimas | Įranga / krūvis | Sprendimas | Šaltinio pratimas (įranga) | Pastaba |
| --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

Dėmesio: **Preacher Curl (Barbell)** laikomas tuo pačiu, nes šaltinio laukas „įranga“ yra \`barbell\`, nors aprašymo tekste minima EZ štanga. Jei savininkas jį atlieka tiesia štanga, tai tas pats; jei EZ – pasakyti, ir jis taps „pasiskolina“.
`;
}

function reviewDoc(b) {
  const groups = new Map();
  const infoTargets = new Set(b.ourUpdates.filter((u) => u.infoFrom).map((u) => u.infoFrom));
  const push = (key, r) => groups.set(key, [...(groups.get(key) ?? []), r]);
  for (const r of b.newRows) {
    if (infoTargets.has(r.id)) push('1. Pratimai, iš kurių savininko pratimai skolinasi aprašymą', r);
    else {
      const main = r.muscles[0]?.muscle;
      push(`2. ${main ? MUSCLE_LT[main] : 'Kardio'}`, r);
    }
  }
  const sections = [...groups.entries()].sort((x, y) => x[0].localeCompare(y[0], 'lt')).map(([title, list]) => {
    const lines = list.sort((x, y) => x.nameLt.localeCompare(y.nameLt, 'lt')).map((r) => `| [ ] | ${r.nameEn} | ${r.nameLt} | ${r.equipment} |`);
    return `### ${title} (${list.length})\n\n| Peržiūrėta | Angliškas | Lietuviškas (mašinos) | Įranga |\n| --- | --- | --- | --- |\n${lines.join('\n')}`;
  });
  return `# TR-1.7 Lietuviškų pavadinimų peržiūros sąrašas

Sugeneruota \`scripts/make-catalogue-sql.mjs\`; ranka nekeisti (taisymai – \`data/train/katalogas/vertimai-lt.txt\`, tada perkurti). Visus ${b.newRows.length} pavadinimus parašė mašina; jie pažymėti \`name_review = machine\` ir nepatikrinti. Savininko 62 pratimų pavadinimai – jo paties (\`reviewed\`) ir čia nerodomi.

Tvarka: pirma pratimai, iš kurių savininko pratimai skolinasi aprašymą, toliau – pagal pagrindinį raumenį. Sporto terminai verčiami pagal vartoseną, ne žodis į žodį; neaiškius „strongman“, olimpinio kėlimo ir svarmenų pavadinimus verta peržiūrėti atidžiau.

${sections.join('\n\n')}
`;
}

export function outputs(data) {
  const b = build(data);
  const c = counts(b);
  return {
    files: {
      [`supabase/migrations/${SCHEMA_VERSION}.sql`]: schemaSql(b),
      [`supabase/migrations/${EXERCISES_VERSION}.sql`]: exercisesSql(b),
      [`supabase/manual/${SCHEMA_VERSION}.check.sql`]: checkSchema(b, c),
      [`supabase/manual/${EXERCISES_VERSION}.check.sql`]: checkExercises(b, c),
      'docs/train/TR-1.7-susiejimas.md': mappingDoc(data, b),
      'docs/train/TR-1.7-vertimu-perziura.md': reviewDoc(b),
    },
    b,
    c,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { files, b, c } = outputs(loadData());
  const mode = process.argv[2];
  if (mode === '--check') {
    const bad = Object.entries(files).filter(([p, text]) => !existsSync(p) || readFileSync(p, 'utf8') !== text).map(([p]) => p);
    if (bad.length) {
      console.error(`These files do not match the catalogue data: ${bad.join(', ')}\nRun: node scripts/make-catalogue-sql.mjs (only before the migrations are applied anywhere)`);
      process.exit(1);
    }
    console.log(`Catalogue files match the data: ${c.imported} new exercises, ${c.same} of the 62 linked, ${c.info} borrow a description`);
  } else if (mode === '--report') {
    console.log(JSON.stringify(c, null, 1));
    const by = (f) => Object.entries(b.newRows.reduce((m, r) => ((m[f(r)] = (m[f(r)] ?? 0) + 1), m), {})).sort((x, y) => y[1] - x[1]);
    console.log('movement', by((r) => r.movement));
    console.log('kind/load', by((r) => `${r.kind}/${r.loadKind}`));
    console.log('equipment', by((r) => r.equipment));
    console.log('category', by((r) => r.category));
    console.log('bytes', Object.fromEntries(Object.entries(files).map(([p, t]) => [p.split('/').pop(), t.length])));
  } else {
    for (const [p, text] of Object.entries(files)) writeFileSync(p, text);
    console.log(`Written: ${Object.keys(files).join(', ')}`);
  }
}
