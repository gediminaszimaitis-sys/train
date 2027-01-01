/** @jest-environment node */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

// Exercise videos must never get into the service worker's cache (TR-1.11): not in its file list, and not answered by its fetch handler.
function buildDist() {
  const dist = mkdtempSync(join(tmpdir(), 'train-dist-'));
  mkdirSync(join(dist, 'media', 'exercises'), { recursive: true });
  mkdirSync(join(dist, '_expo', 'static'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<html></html>');
  writeFileSync(join(dist, '_expo', 'static', 'app.js'), 'console.log(1)');
  writeFileSync(join(dist, 'media', 'exercises', 'bench-press-barbell-light.mp4'), 'not a real video');
  execFileSync('node', ['scripts/postbuild-web.mjs', dist], { stdio: 'pipe' });
  return dist;
}

describe('videos and the service worker', () => {
  const dist = buildDist();
  const sw = readFileSync(join(dist, 'sw.js'), 'utf8');

  it('does not list any media file for the cache, but still lists the app files', () => {
    const files: string[] = JSON.parse(/const FILES = (\[.*\]);/.exec(sw)![1]);
    expect(files.some((f) => f.startsWith('/media/'))).toBe(false);
    expect(files).toContain('/_expo/static/app.js');
  });

  it('a new video does not make a new app version', () => {
    const version = (d: string) => JSON.parse(readFileSync(join(d, 'version.json'), 'utf8')).version;
    const v1 = version(dist);
    writeFileSync(join(dist, 'media', 'exercises', 'bench-press-barbell-light.mp4'), 'another video');
    execFileSync('node', ['scripts/postbuild-web.mjs', dist], { stdio: 'pipe' });
    expect(version(dist)).toBe(v1);
  });

  it('leaves /media/ requests to the browser and handles the others', () => {
    let handler: ((e: unknown) => void) | undefined;
    const self = { location: { origin: 'https://x.test' }, addEventListener: (type: string, fn: (e: unknown) => void) => type === 'fetch' && (handler = fn) };
    const caches = { open: async () => ({ match: async () => undefined }), keys: async () => [] };
    vm.runInNewContext(sw, { self, caches, fetch: async () => ({}), URL });
    const ask = (path: string) => {
      const calls: unknown[] = [];
      handler!({ request: { method: 'GET', url: 'https://x.test' + path, mode: 'no-cors' }, respondWith: (p: unknown) => calls.push(p) });
      return calls.length;
    };
    expect(ask('/media/exercises/bench-press-barbell-light.mp4')).toBe(0);
    expect(ask('/_expo/static/app.js')).toBe(1);
  });
});
