// Writes src/train/data/database.types.ts from the LOCAL Supabase database (`npx supabase start` first).
// The local database is built from supabase/migrations, so the types always match the migrations.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const out = 'src/train/data/database.types.ts';
const types = execFileSync('npx', ['supabase', 'gen', 'types', 'typescript', '--local', '--schema', 'public'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
});
writeFileSync(out, types);
console.log(`Written ${out}`);
