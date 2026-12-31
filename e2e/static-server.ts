import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
};

/** Serves a private copy of dist/ like Cloudflare does (single-page fallback), so a test can "deploy" a new version into it. */
export async function serveCopyOfDist(source = "dist") {
  const dir = mkdtempSync(join(tmpdir(), "train-dist-"));
  cpSync(source, dir, { recursive: true });
  const server: Server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
    // Cloudflare Workers Static Assets redirects /index.html to "/" (307); a cached redirect breaks later page loads.
    if (path === '/index.html') {
      res.writeHead(307, { Location: '/' });
      res.end();
      return;
    }
    // It also rewrites "@" in file paths to "%40" with a 307, which the font and icon files from node_modules rely on.
    const rawPath = (req.url ?? '/').split('?')[0];
    if (rawPath.includes('@')) {
      res.writeHead(307, { Location: rawPath.replaceAll('@', '%40') });
      res.end();
      return;
    }
    const safe = normalize(path).replace(/^(\.\.[/\\])+/, "");
    let file = join(dir, safe);
    let body: Buffer;
    try {
      body = readFileSync(file);
    } catch {
      file = join(dir, "index.html");
      body = readFileSync(file);
    }
    res.writeHead(200, {
      "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(body);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  return {
    url: `http://localhost:${port}`,
    /** Pretends a new build was published: new version.json and a changed sw.js. */
    publishNewVersion(version: string) {
      const old = (
        JSON.parse(readFileSync(join(dir, "version.json"), "utf8")) as {
          version: string;
        }
      ).version;
      writeFileSync(
        join(dir, "version.json"),
        JSON.stringify({ version }) + "\n",
      );
      writeFileSync(
        join(dir, "sw.js"),
        readFileSync(join(dir, "sw.js"), "utf8").split(old).join(version),
      );
      return old;
    },
    /** Puts a file into the served copy (a path such as "icons/icon-192.png"). */
    writeFile(path: string, data: Buffer) {
      writeFileSync(join(dir, path), data);
    },
    async close() {
      await new Promise<void>((r) => server.close(() => r()));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
