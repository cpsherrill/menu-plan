/* A small static file server for the browser tests. It serves public/ the way any
   static host would, with one deliberate difference: /firebase-config.js is always
   404, even when the file exists on this machine. The tests therefore see exactly
   what a clean checkout serves, and can never load a real deployment config.

   Run directly:  node tests/tools/static-server.js   (PORT and HOST are optional) */

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extname, join, normalize, sep } from 'node:path';

export const PUBLIC_DIR = fileURLToPath(new URL('../../public', import.meta.url));
export const DEFAULT_PORT = 43117;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/* Files that exist in public/ on a developer's machine but are not part of the repository. */
const NEVER_SERVED = new Set(['/firebase-config.js']);

function send(res, status, type, body, head) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(head ? undefined : body);
}
const notFound = (res, head) => send(res, 404, 'text/plain; charset=utf-8', 'Not found', head);

export function createStaticServer({ root = PUBLIC_DIR } = {}) {
  return http.createServer(async (req, res) => {
    const head = req.method === 'HEAD';
    if (req.method !== 'GET' && !head) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (err) {
      send(res, 400, 'text/plain; charset=utf-8', 'Bad request', head);
      return;
    }
    if (pathname.endsWith('/')) pathname += 'index.html';
    if (NEVER_SERVED.has(pathname.toLowerCase()) || pathname.includes('\0')) { notFound(res, head); return; }

    /* Resolve inside root and refuse anything that escapes it or is a dotfile. */
    const file = normalize(join(root, pathname));
    const inside = file.startsWith(root + sep);
    const hidden = pathname.split('/').some((part) => part.startsWith('.'));
    if (!inside || hidden) { notFound(res, head); return; }

    try {
      const info = await stat(file);
      if (!info.isFile()) { notFound(res, head); return; }
      const body = await readFile(file);
      send(res, 200, TYPES[extname(file).toLowerCase()] || 'application/octet-stream', body, head);
    } catch (err) {
      notFound(res, head);
    }
  });
}

/* Starts a server and resolves with it once it is listening. Port 0 picks a free port. */
export function listen({ port = DEFAULT_PORT, host = '127.0.0.1', root } = {}) {
  return new Promise((resolve, reject) => {
    const server = createStaticServer({ root });
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || DEFAULT_PORT);
  const host = process.env.HOST || '127.0.0.1';
  listen({ port, host }).then(
    () => console.log(`Serving public/ at http://${host}:${port}/?demo`),
    (err) => {
      console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Stop whatever is using it, or set PORT.` : String(err));
      process.exit(1);
    },
  );
}
