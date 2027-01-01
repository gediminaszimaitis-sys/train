// TRAIN Worker. Everything is served as static files by Cloudflare Workers Static Assets, except /media/*, which comes through here
// (`run_worker_first` in wrangler.jsonc) for two reasons the static layer does not cover:
//  1. a file that does not exist must be 404. The app-wide single-page fallback would answer 200 with index.html, and a video
//     element then "loads" a web page;
//  2. iPhone Safari plays a video only when the server answers a Range request with 206 and Content-Range.
// The media files are small (a few tens of kB each), so the file is read whole and cut here.

const MAX_BYTES = 8 * 1024 * 1024;

/** `bytes=a-b`, `bytes=a-` or `bytes=-n` against a file of `size` bytes. null: no usable range (send everything); 'bad': not satisfiable. */
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header ?? '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') {
    const n = Number(m[2]);
    if (n === 0) return 'bad';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return 'bad';
  return { start, end };
}

async function media(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const asset = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
  const type = asset.headers.get('Content-Type') ?? '';
  // A missing file comes back as the single-page fallback (index.html, 200): that is "not found" here.
  if (!asset.ok || type.startsWith('text/html')) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const body = new Uint8Array(await asset.arrayBuffer());
  if (body.byteLength > MAX_BYTES) return new Response('Too large', { status: 413 });
  const headers = new Headers({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': asset.headers.get('Cache-Control') ?? 'public, max-age=0, must-revalidate' });
  const etag = asset.headers.get('ETag');
  if (etag) headers.set('ETag', etag);
  const range = parseRange(request.headers.get('Range'), body.byteLength);
  if (range === 'bad') {
    headers.set('Content-Range', `bytes */${body.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  if (range === null) {
    headers.set('Content-Length', String(body.byteLength));
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
  }
  const part = body.subarray(range.start, range.end + 1);
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${body.byteLength}`);
  headers.set('Content-Length', String(part.byteLength));
  return new Response(request.method === 'HEAD' ? null : part, { status: 206, headers });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/media/')) return media(request, env);
    return env.ASSETS.fetch(request);
  },
};
