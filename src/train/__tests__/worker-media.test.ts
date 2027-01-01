import worker, { parseRange } from '../../../worker/index.js';

const FILE = new Uint8Array(Array.from({ length: 100 }, (_, i) => i));
const html = () => new Response('<html></html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const mp4 = () => new Response(FILE, { status: 200, headers: { 'Content-Type': 'video/mp4', ETag: '"x"' } });
const env = (asset: () => Response) => ({ ASSETS: { fetch: jest.fn(async () => asset()) } });
const get = (path: string, init?: RequestInit) => new Request(`https://train.test${path}`, init);

describe('Range header', () => {
  it('reads the three forms and refuses what the file cannot satisfy', () => {
    expect(parseRange('bytes=0-1', 100)).toEqual({ start: 0, end: 1 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange('bytes=100-', 100)).toBe('bad');
    expect(parseRange('bytes=5-2', 100)).toBe('bad');
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange('items=0-1', 100)).toBeNull();
  });
});

describe('/media/ through the Worker', () => {
  it('a missing file (the app fallback page) is 404, not 200 with a web page', async () => {
    const res = await worker.fetch(get('/media/exercises/nope.mp4'), env(html));
    expect(res.status).toBe(404);
  });

  it('an existing file is sent whole with its type and Accept-Ranges', async () => {
    const res = await worker.fetch(get('/media/exercises/a.mp4'), env(mp4));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('video/mp4');
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect((await res.arrayBuffer()).byteLength).toBe(100);
  });

  it('a Range request gets 206 with Content-Range and only those bytes (what iPhone Safari needs)', async () => {
    const res = await worker.fetch(get('/media/exercises/a.mp4', { headers: { Range: 'bytes=10-19' } }), env(mp4));
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe('bytes 10-19/100');
    expect(res.headers.get('Content-Type')).toBe('video/mp4');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it('a Range past the end is 416', async () => {
    const res = await worker.fetch(get('/media/exercises/a.mp4', { headers: { Range: 'bytes=500-' } }), env(mp4));
    expect(res.status).toBe(416);
    expect(res.headers.get('Content-Range')).toBe('bytes */100');
  });

  it('HEAD has headers and no body; other methods are refused', async () => {
    const head = await worker.fetch(get('/media/exercises/a.mp4', { method: 'HEAD' }), env(mp4));
    expect(head.status).toBe(200);
    expect(head.headers.get('Content-Length')).toBe('100');
    expect(await head.text()).toBe('');
    expect((await worker.fetch(get('/media/exercises/a.mp4', { method: 'POST' }), env(mp4))).status).toBe(405);
  });

  it('everything outside /media/ goes to the static files untouched', async () => {
    const e = env(html);
    const res = await worker.fetch(get('/train/istorija'), e);
    expect(res.status).toBe(200);
    expect(e.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });
});
