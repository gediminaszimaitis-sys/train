// After `expo export`: writes dist/version.json and dist/sw.js (service worker with the list of files to keep on the phone).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dist = process.argv[2] ?? 'dist';
// index.html is stored as "/": Cloudflare redirects /index.html to "/", and a cached redirect breaks page loads.
const SKIP = new Set(['sw.js', '_headers', 'version.json', 'metadata.json', 'index.html']);
// Exercise videos (media/...) are never kept by the service worker: they are large, they are only fetched when a card opens, and a
// service worker answering video Range requests is unreliable on iPhone. Without them the card shows the muscle figure.
const SKIP_PREFIXES = ['media/'];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(dist)
  .map((p) => relative(dist, p).split(sep).join('/'))
  .filter((f) => !SKIP.has(f) && !SKIP_PREFIXES.some((p) => f.startsWith(p)))
  .sort();

const hash = createHash('sha256');
for (const f of files) {
  hash.update(f);
  hash.update(readFileSync(join(dist, f)));
}
const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8');
hash.update(template); // a changed service worker is a new version too
const version = hash.digest('hex').slice(0, 12);

const urls = ['/', ...files.map((f) => '/' + f)];
writeFileSync(join(dist, 'version.json'), JSON.stringify({ version }) + '\n');
writeFileSync(join(dist, 'sw.js'), template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify([...urls, '/version.json'])));
console.log(`postbuild-web: version ${version}, ${urls.length + 1} files precached`);
