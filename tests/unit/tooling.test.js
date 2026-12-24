/* The test tooling is code too: the static server that the browser tests trust to
   hide the real config, and the live smoke script, checked here against a local
   stand-in so that no test ever talks to a real site or project. */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { listen, PUBLIC_DIR } from '../tools/static-server.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const close = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
const originOf = (server) => 'http://127.0.0.1:' + server.address().port;

/* A request whose path is sent exactly as written, without the tidying fetch() does. */
function rawGet(server, path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path, method }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('static test server', () => {
  let server;
  before(async () => { server = await listen({ port: 0 }); });
  after(() => close(server));

  test('serves the app shell at / and at /index.html, query string or not', async () => {
    for (const path of ['/', '/index.html', '/?demo', '/index.html?demo=1']) {
      const res = await rawGet(server, path);
      assert.equal(res.status, 200, path);
      assert.match(res.headers['content-type'], /^text\/html/);
      assert.match(res.body, /<title>Menu Plan<\/title>/);
    }
  });

  test('serves scripts and styles with the right content types', async () => {
    for (const file of ['app.js', 'search.js', 'store.js', 'demo-data.js']) {
      const res = await rawGet(server, '/' + file);
      assert.equal(res.status, 200, file);
      assert.match(res.headers['content-type'], /^text\/javascript/, 'module scripts need a JavaScript content type');
      assert.equal(res.body, readFileSync(join(PUBLIC_DIR, file), 'utf8'));
    }
    const css = await rawGet(server, '/styles.css');
    assert.match(css.headers['content-type'], /^text\/css/);
  });

  test('never serves firebase-config.js, whether or not it exists on this machine', async () => {
    for (const path of ['/firebase-config.js', '/firebase-config.js?x=1', '/Firebase-Config.js', '/./firebase-config.js', '/%66irebase-config.js', '/x/../firebase-config.js']) {
      const res = await rawGet(server, path);
      assert.equal(res.status, 404, path);
      assert.equal(res.body, 'Not found');
    }
  });

  test('never serves firebase-config.js from a folder that really has one', async () => {
    /* A stand-in folder, so the check does not depend on this machine having the real file. */
    const { mkdtempSync, writeFileSync, rmSync, realpathSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'menu-plan-server-')));
    writeFileSync(join(dir, 'firebase-config.js'), 'export const firebaseConfig = { marker: "must-not-be-served" };');
    writeFileSync(join(dir, 'other.js'), 'export default 1;');
    const fake = await listen({ port: 0, root: dir });
    try {
      assert.equal(existsSync(join(dir, 'firebase-config.js')), true);
      assert.equal((await rawGet(fake, '/other.js')).status, 200);
      const res = await rawGet(fake, '/firebase-config.js');
      assert.equal(res.status, 404);
      assert.doesNotMatch(res.body, /must-not-be-served/);
    } finally {
      await close(fake);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('answers 404 for files that do not exist', async () => {
    for (const path of ['/nope.js', '/recipes', '/public/app.js', '/favicon.ico']) {
      assert.equal((await rawGet(server, path)).status, 404, path);
    }
  });

  test('does not serve anything outside public/', async () => {
    for (const path of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/..%2f..%2f..%2fetc/passwd', '/%2e%2e%2f%2e%2e%2ffirestore.rules', '//etc/passwd']) {
      const res = await rawGet(server, path);
      assert.equal(res.status, 404, path);
      assert.doesNotMatch(res.body, /menu-plan|root:/);
    }
  });

  test('does not serve dotfiles or malformed paths', async () => {
    assert.equal((await rawGet(server, '/.gitignore')).status, 404);
    assert.equal((await rawGet(server, '/%00')).status, 404);
    assert.equal((await rawGet(server, '/%E0%A4%A')).status, 400);
  });

  test('answers HEAD without a body and refuses other methods', async () => {
    const head = await rawGet(server, '/app.js', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal((await rawGet(server, '/app.js', 'POST')).status, 405);
    assert.equal((await rawGet(server, '/app.js', 'DELETE')).status, 405);
  });

  test('tells the browser not to cache, so an edited file is always the one under test', async () => {
    assert.equal((await rawGet(server, '/app.js')).headers['cache-control'], 'no-cache');
  });
});

/* ---------- the smoke script ---------- */

function runSmoke(env) {
  return new Promise((resolve, reject) => {
    const clean = { ...process.env };
    for (const key of Object.keys(clean)) if (key.startsWith('SMOKE_')) delete clean[key];
    const child = spawn(process.execPath, [join(root, 'tests/smoke/smoke.js')], { env: { ...clean, ...env } });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out }));
  });
}

/* A stand-in for a deployed site and for the Firestore REST API, on one local port. */
function fakeDeployment(overrides = {}) {
  const site = {
    title: 'Menu Plan',
    configProject: 'demo-smoke',
    serveExample: false,
    firestoreStatus: 403,
    ...overrides,
  };
  const denied = JSON.stringify({ error: { code: 403, message: 'Missing or insufficient permissions.', status: 'PERMISSION_DENIED' } });
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const reply = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    if (pathname.startsWith('/v1/projects/')) {
      site.firestoreRequests.push(decodeURIComponent(pathname));
      if (!pathname.startsWith('/v1/projects/demo-smoke/databases/(default)/documents/')) return reply(404, 'application/json', '{}');
      if (site.firestoreStatus === 200) return reply(200, 'application/json', JSON.stringify({ documents: [] }));
      return reply(site.firestoreStatus, 'application/json', site.firestoreStatus === 403 ? denied : '{}');
    }
    if (pathname === '/') {
      return reply(200, 'text/html; charset=utf-8', readFileSync(join(PUBLIC_DIR, 'index.html'), 'utf8').replace('<title>Menu Plan</title>', `<title>${site.title}</title>`));
    }
    if (pathname === '/firebase-config.js') {
      if (!site.configProject) return reply(404, 'text/plain', 'Not found');
      return reply(200, 'text/javascript', `export const firebaseConfig = { apiKey: "test-key", projectId: "${site.configProject}" };`);
    }
    if (pathname === '/firebase-config.example.js' && !site.serveExample) return reply(404, 'text/plain', 'Not found');
    const file = join(PUBLIC_DIR, pathname);
    if (/^\/[\w.-]+\.(js|css)$/.test(pathname) && existsSync(file)) {
      return reply(200, pathname.endsWith('.css') ? 'text/css' : 'text/javascript', readFileSync(file));
    }
    return reply(404, 'text/plain', 'Not found');
  });
  site.firestoreRequests = [];
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, site })));
}

describe('live smoke script', () => {
  async function smokeAgainst(overrides) {
    const { server, site } = await fakeDeployment(overrides);
    try {
      const origin = originOf(server);
      const result = await runSmoke({ SMOKE_URL: origin, SMOKE_PROJECT_ID: 'demo-smoke', SMOKE_FIRESTORE_ORIGIN: origin });
      return { ...result, site };
    } finally {
      await close(server);
    }
  }

  test('with no variables set it explains itself and exits 0 without checking anything', async () => {
    const { code, out } = await runSmoke({});
    assert.equal(code, 0);
    assert.match(out, /SMOKE_URL/);
    assert.match(out, /SMOKE_PROJECT_ID/);
    assert.match(out, /npm run smoke/);
    assert.match(out, /Nothing was checked/);
  });

  test('with only one variable set it fails, so a half-configured run cannot look like a pass', async () => {
    const onlyUrl = await runSmoke({ SMOKE_URL: 'http://127.0.0.1:9' });
    assert.equal(onlyUrl.code, 1);
    assert.match(onlyUrl.out, /SMOKE_PROJECT_ID is not set/);
    const onlyProject = await runSmoke({ SMOKE_PROJECT_ID: 'demo-smoke' });
    assert.equal(onlyProject.code, 1);
    assert.match(onlyProject.out, /SMOKE_URL is not set/);
  });

  test('rejects values that are not an address or a project id', async () => {
    assert.equal((await runSmoke({ SMOKE_URL: 'not a url', SMOKE_PROJECT_ID: 'demo-smoke' })).code, 1);
    assert.equal((await runSmoke({ SMOKE_URL: 'http://127.0.0.1:9', SMOKE_PROJECT_ID: 'a/../b' })).code, 1);
  });

  test('passes against a healthy deployment whose data is locked down', async () => {
    const { code, out, site } = await smokeAgainst({});
    assert.equal(code, 0, out);
    assert.match(out, /All 14 checks passed/);
    assert.doesNotMatch(out, /FAIL/);
    assert.deepEqual(site.firestoreRequests, [
      '/v1/projects/demo-smoke/databases/(default)/documents/recipes',
      '/v1/projects/demo-smoke/databases/(default)/documents/weeks',
      '/v1/projects/demo-smoke/databases/(default)/documents/photos',
      '/v1/projects/demo-smoke/databases/(default)/documents/config/access',
    ]);
  });

  test('fails loudly when Firestore lets an anonymous reader in', async () => {
    const { code, out } = await smokeAgainst({ firestoreStatus: 200 });
    assert.equal(code, 1);
    assert.match(out, /FAIL {2}Firestore refuses an anonymous read of recipes/);
    assert.match(out, /FAIL {2}Firestore refuses an anonymous read of config\/access/);
    assert.match(out, /read was ALLOWED/);
    assert.match(out, /4 of 14 checks failed/);
  });

  test('fails when the project id is wrong', async () => {
    const { code, out } = await smokeAgainst({ firestoreStatus: 404 });
    assert.equal(code, 1);
    assert.match(out, /Check SMOKE_PROJECT_ID/);
  });

  test('fails when the page is not Menu Plan', async () => {
    const { code, out } = await smokeAgainst({ title: 'Welcome to nginx' });
    assert.equal(code, 1);
    assert.match(out, /FAIL {2}the site answers 200 with the Menu Plan page/);
    assert.match(out, /1 of 14 checks failed/);
  });

  test('fails when the deployed config is missing, belongs to another project, or the example leaked', async () => {
    const missing = await smokeAgainst({ configProject: null });
    assert.equal(missing.code, 1);
    assert.match(missing.out, /FAIL {2}firebase-config\.js is deployed/);
    const other = await smokeAgainst({ configProject: 'demo-other' });
    assert.equal(other.code, 1);
    assert.match(other.out, /does not mention SMOKE_PROJECT_ID/);
    const leaked = await smokeAgainst({ serveExample: true });
    assert.equal(leaked.code, 1);
    assert.match(leaked.out, /FAIL {2}the example config is not deployed/);
  });

  test('fails with a short reason when the site cannot be reached', async () => {
    const { server } = await fakeDeployment();
    const origin = originOf(server);
    await close(server);
    const { code, out } = await runSmoke({ SMOKE_URL: origin, SMOKE_PROJECT_ID: 'demo-smoke', SMOKE_FIRESTORE_ORIGIN: origin });
    assert.equal(code, 1);
    assert.match(out, /14 of 14 checks failed/);
    assert.doesNotMatch(out, /\n\s+at /, 'no stack traces');
  });
});
