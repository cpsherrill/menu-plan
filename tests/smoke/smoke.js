/* Live smoke test for a deployed Menu Plan. Optional, read-only, never run in CI.

     SMOKE_URL=https://your-site.example SMOKE_PROJECT_ID=your-project npm run smoke

   It checks that the site answers with the app, that the app's files load, and that
   Firestore refuses to show recipes or the access list to someone who is not signed in.
   It only ever sends anonymous GET requests. */

const url = (process.env.SMOKE_URL || '').trim();
const projectId = (process.env.SMOKE_PROJECT_ID || '').trim();
/* Overridable so the script itself can be tested against a local stand-in. */
const firestoreOrigin = (process.env.SMOKE_FIRESTORE_ORIGIN || 'https://firestore.googleapis.com').replace(/\/+$/, '');

const USAGE = `Menu Plan live smoke test

Checks a deployed site from the outside. Set two environment variables:

  SMOKE_URL          the address of the deployed site, for example https://your-site.example
  SMOKE_PROJECT_ID   the Firebase project id behind it, for example your-project

Then run:

  SMOKE_URL=https://your-site.example SMOKE_PROJECT_ID=your-project npm run smoke

Nothing was checked this time.`;

if (!url && !projectId) {
  console.log(USAGE);
  process.exit(0);
}
if (!url || !projectId) {
  console.error(`Smoke test not run: ${url ? 'SMOKE_PROJECT_ID' : 'SMOKE_URL'} is not set. Both are needed.`);
  process.exit(1);
}

let base;
try {
  base = new URL(url.endsWith('/') ? url : url + '/');
  if (base.protocol !== 'https:' && base.protocol !== 'http:') throw new Error('not http');
} catch (err) {
  console.error('Smoke test not run: SMOKE_URL is not a web address.');
  process.exit(1);
}
if (!/^[a-z0-9][a-z0-9-]*$/i.test(projectId)) {
  console.error('Smoke test not run: SMOKE_PROJECT_ID does not look like a project id.');
  process.exit(1);
}

const TIMEOUT_MS = 15000;
const get = (target) => fetch(target, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: '*/*' } });

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check('the site answers 200 with the Menu Plan page', async () => {
  const res = await get(base);
  expect(res.status === 200, `expected 200, got ${res.status}`);
  expect(/text\/html/i.test(res.headers.get('content-type') || ''), 'the page is not served as HTML');
  const html = await res.text();
  const title = (/<title>([^<]*)<\/title>/i.exec(html) || [])[1];
  expect(title === 'Menu Plan', `expected the title "Menu Plan", got ${JSON.stringify(title)}`);
  expect(/<script[^>]+type="module"[^>]+src="app\.js"/i.test(html), 'the page does not load app.js');
  expect(/<main[^>]+id="app"/i.test(html), 'the page has no #app element');
  expect(/<meta[^>]+name="robots"[^>]+noindex/i.test(html), 'the page does not ask search engines to stay away');
});

for (const [file, type] of [['app.js', /javascript/i], ['search.js', /javascript/i], ['store.js', /javascript/i], ['week.js', /javascript/i], ['photo.js', /javascript/i], ['demo-data.js', /javascript/i], ['styles.css', /text\/css/i]]) {
  check(`${file} loads`, async () => {
    const res = await get(new URL(file, base));
    expect(res.status === 200, `expected 200, got ${res.status}`);
    expect(type.test(res.headers.get('content-type') || ''), `unexpected content type ${res.headers.get('content-type')}`);
    expect((await res.text()).trim().length > 100, 'the file is empty or nearly empty');
  });
}

check('firebase-config.js is deployed and names this project', async () => {
  const res = await get(new URL('firebase-config.js', base));
  expect(res.status === 200, `expected 200, got ${res.status}. Without it the site runs on demo data`);
  expect(/javascript/i.test(res.headers.get('content-type') || ''), 'not served as JavaScript');
  expect((await res.text()).includes(projectId), 'the deployed config does not mention SMOKE_PROJECT_ID');
});

check('the example config is not deployed', async () => {
  const res = await get(new URL('firebase-config.example.js', base));
  expect(res.status === 404, `expected 404, got ${res.status}`);
});

const documents = `${firestoreOrigin}/v1/projects/${projectId}/databases/(default)/documents/`;
for (const path of ['recipes', 'weeks', 'photos', 'config/access']) {
  check(`Firestore refuses an anonymous read of ${path}`, async () => {
    const res = await get(documents + path + (path.includes('/') ? '' : '?pageSize=1'));
    const body = await res.text();
    expect(res.status !== 200, 'the read was ALLOWED. The security rules are not protecting this data');
    expect(res.status !== 404, 'got 404: no such project or database. Check SMOKE_PROJECT_ID');
    expect(res.status === 403, `expected 403, got ${res.status}`);
    expect(/PERMISSION_DENIED/.test(body), 'the refusal is not a permission error');
  });
}

let failed = 0;
console.log(`Smoke test of ${base.origin} (project ${projectId})\n`);
for (const { name, fn } of checks) {
  try {
    await fn();
    console.log('  ok    ' + name);
  } catch (err) {
    failed += 1;
    const reason = err && err.name === 'TimeoutError' ? `no answer within ${TIMEOUT_MS / 1000} seconds` : (err && err.cause && err.cause.code) || (err && err.message) || String(err);
    console.log('  FAIL  ' + name + '\n        ' + reason);
  }
}
console.log(failed ? `\n${failed} of ${checks.length} checks failed.` : `\nAll ${checks.length} checks passed.`);
process.exit(failed ? 1 : 0);
