/* Puts the app into Firebase mode against a fake SDK, entirely inside the browser test.

   The app loads firebase-config.js and then the Firebase SDK from gstatic.com. Here both
   are answered by the test: a config with placeholder values, and the three small
   stand-in modules in this folder. No request reaches Google or any real project. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MODULES = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'];
const source = Object.fromEntries(MODULES.map((name) => [name, readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8')]));

export const FAKE_CONFIG = {
  apiKey: 'fake-api-key-for-tests',
  authDomain: 'demo-menu-plan.example.com',
  projectId: 'demo-menu-plan',
  appId: '1:000000000000:web:0000000000000000000000',
};

export const COOK = { uid: 'uid-cook', displayName: 'Test Cook', email: 'cook@example.com', photoURL: '', emailVerified: true };
export const STRANGER = { uid: 'uid-stranger', displayName: 'A Stranger', email: 'stranger@example.com', photoURL: '', emailVerified: true };

export const RECIPES = {
  'recipes/r-lentil-soup': {
    title: 'Lentil soup', tags: ['Soup', 'Dinner'], quick: false, minutes: 45, servings: '6', source: 'Imported card', sourceUrl: '',
    ingredients: ['1 cup lentils', '1 onion'], steps: ['Simmer.'], notes: '',
    origin: 'import', legacy: { card: 12 }, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  },
  'recipes/r-apple-cake': {
    title: 'Apple cake', tags: ['Baking'], quick: null, minutes: null, servings: '', source: '', sourceUrl: '',
    ingredients: ['3 apples'], steps: [], notes: '', origin: 'app', legacy: null,
  },
};

/* Call before the page loads. `initial` overrides any part of the starting state. */
export async function installFakeFirebase(page, initial = {}) {
  const state = {
    user: null,
    nextSignIn: { user: COOK },
    docs: { 'config/access': { emails: [COOK.email] }, ...RECIPES },
    cached: [],
    readMode: 'ok',
    writeMode: 'ok',
    ...initial,
  };
  await page.addInitScript((start) => {
    globalThis.__firebase = {
      ...start,
      config: null,
      firestoreSettings: null,
      providerParams: null,
      signInAttempts: 0,
      nextId: 0,
      log: [],
      failLater: [],
      authListeners: new Set(),
      listeners: new Set(),
    };
  }, state);

  await page.route('**/firebase-config.js', (route) => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: 'export const firebaseConfig = ' + JSON.stringify(FAKE_CONFIG) + ';',
  }));
  await page.route(/^https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|auth|firestore)\.js$/, (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: source[name] });
  });
}

/* Reads from, or changes, the fake's state inside the page. */
export const firebaseState = (page, pick) => page.evaluate(pick, undefined);
export const writesIn = (page) => page.evaluate(() => globalThis.__firebase.log.filter((entry) => ['set', 'update', 'delete'].includes(entry.op)));
export const documents = (page) => page.evaluate(() => JSON.parse(JSON.stringify(globalThis.__firebase.docs)));
