// TR-1.7 PR 2 continued: checks of the step-text data (no database needed). Run by `npm run check`.
//   - the parts cover every catalogue exercise with steps that batch 1 does not hold, once, in a fixed order
//   - each Lithuanian text has exactly as many steps as the English one (so every safety remark can be traced) and is not a summary
//   - the glossary (terminai-lt.txt) is kept: no forbidden variants, no English words left over
//   - the part migrations only insert, never touch an existing text, and do not hold batch 1
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { build, loadData } from './make-catalogue-sql.mjs';
import { batch1, batch2, outputs, PART_COUNT, PART_SIZE, PART_VERSIONS, partName } from './make-info-sql.mjs';

const data = loadData();
const b = build(data);
const parts = batch2(data, b);
const written = outputs(data);
const b1 = batch1(data, b);

const glossary = readFileSync('data/train/katalogas/terminai-lt.txt', 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => {
    const [en, use, banned] = l.split('|');
    return { en, use, banned: (banned ?? '').split(';').filter(Boolean) };
  });
const word = (w) => new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu');
const ENGLISH_LEFTOVER = ['the', 'and', 'your', 'with', 'until', 'then', 'from', 'that', 'this', 'you', 'hold', 'keep', 'arms', 'legs', 'bar', 'back', 'slowly', 'repeat'].map(word);

describe('the parts', () => {
  it('cover all other catalogue exercises with steps, once, in parts of at most PART_SIZE', () => {
    const flat = parts.flat();
    assert.equal(parts.length, PART_COUNT);
    for (const p of parts) assert.ok(p.length <= PART_SIZE);
    assert.equal(new Set(flat.map((e) => e.exId)).size, flat.length);
    assert.equal(new Set(flat.map((e) => e.name)).size, flat.length);
    const have = new Set(b1.map((r) => r.exId));
    for (const e of flat) assert.ok(!have.has(e.exId), `${e.name} is in batch 1`);
    assert.equal(flat.length + b1.length, data.source.filter((e) => e.instructions?.length).length);
  });

  it('are ordered strength first, then by name (so a part never changes when another is added)', () => {
    const flat = parts.flat();
    assert.equal(flat[0].category, 'strength');
    assert.equal(flat.at(-1).category, 'cardio');
  });
});

describe('the written Lithuanian texts', () => {
  const done = written.parts;
  it('a part exists once all of its exercises are translated, and no text belongs to nothing', () => {
    for (const { n, rows } of done) assert.equal(rows.length, parts[n - 1].length, `part ${n}`);
    const known = new Set(parts.flat().map((e) => e.name));
    for (const name of written.pool.keys()) assert.ok(known.has(name), name);
  });

  for (const { n, rows } of done) {
    it(`part ${n}: the same number of steps as the English text, no stray separators, not a summary`, () => {
      let en = 0;
      let lt = 0;
      for (const r of rows) {
        assert.equal(r.lt.length, r.en.length, `${r.name}: ${r.lt.length} Lithuanian steps, ${r.en.length} English`);
        for (const s of r.lt) assert.ok(!s.includes('|') && !s.includes('¶') && s.length > 3, `${r.name}: ${s}`);
        const e = r.en.join(' ').length;
        const l = r.lt.join(' ').length;
        assert.ok(l >= e * 0.4, `${r.name}: the Lithuanian text is far shorter than the English (${l} / ${e})`);
        en += e;
        lt += l;
      }
      assert.ok(lt >= en * 0.65, `part ${n}: Lithuanian ${lt} characters against English ${en}`);
    });

    it(`part ${n}: the glossary is kept and no English is left`, () => {
      const bad = [];
      for (const r of rows) {
        const text = r.lt.join(' ');
        for (const g of glossary) for (const v of g.banned) if (word(v).test(text)) bad.push(`${r.name}: "${v}" (use "${g.use}")`);
        for (const re of ENGLISH_LEFTOVER) if (re.test(text)) bad.push(`${r.name}: English word ${re}`);
      }
      assert.deepEqual(bad, []);
    });
  }

  it('batch 1 keeps the glossary too', () => {
    const bad = [];
    for (const r of b1) for (const g of glossary) for (const v of g.banned) if (word(v).test(r.lt.join(' '))) bad.push(`${r.name}: "${v}"`);
    assert.deepEqual(bad, []);
  });
});

describe('the part migrations', () => {
  it('only insert, never overwrite, and hold no text of batch 1', () => {
    const batch1Ids = new Set(b1.map((r) => r.exId));
    for (const { n, rows } of written.parts) {
      const sql = written.files[`supabase/migrations/${PART_VERSIONS[n - 1]}_${partName(n)}.sql`];
      assert.match(sql, /on conflict \(exercise_id, lang\) do nothing;\n$/);
      const code = sql.slice(0, sql.indexOf('values\n')) + sql.slice(sql.lastIndexOf('\non conflict')); // the statement itself, without the texts
      assert.doesNotMatch(code.replace(/^--.*$/gm, ''), /\b(update|delete|drop|alter|truncate)\b/i);
      assert.equal((sql.match(/md5\('info:'/g) ?? []).length, rows.length * 2);
      for (const id of batch1Ids) assert.ok(!sql.includes(id), `part ${n} holds a batch 1 exercise`);
      assert.ok(sql.length < 400_000, `part ${n} is ${sql.length} characters`);
    }
  });

  it('the common check names every part, both languages and the 53 earlier texts', () => {
    const sql = written.files['supabase/manual/train_exercise_info_texts.check.sql'];
    for (const { n } of written.parts) assert.match(sql, new RegExp(`dalis_${n}`));
    assert.match(sql, /seni_53_nepakite/);
    assert.match(sql, /en_ir_lt_kiekvienam/);
    assert.equal((sql.match(/::uuid, '(en|lt)', '[0-9a-f]{32}'/g) ?? []).length, b1.length * 2);
  });
});
