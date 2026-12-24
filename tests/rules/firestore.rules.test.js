/* firestore.rules, tested against the Firestore emulator.

   Run with `npm run test:rules`, which starts the emulator (it needs Java) and runs this
   file inside it. The project id starts with demo-, so nothing here can reach a real project.

   The rule under test: only a signed-in user whose verified, lowercased email is in the
   `emails` array of config/access may read or write recipes, weeks and photos. The same
   people may read config, and nobody may write it. A photo must also look like a photo. */

import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';

const PROJECT_ID = 'demo-menu-plan';
const MEMBER_EMAIL = 'cook@example.com';
const OTHER_MEMBER_EMAIL = 'baker@example.com';
const documentId = firebase.firestore.FieldPath.documentId();

/* The emulator's address: from the environment when started by `firebase emulators:exec`,
   otherwise the fixed port in firebase.json, for an emulator started by hand. */
function emulatorAddress() {
  const fromEnv = process.env.FIRESTORE_EMULATOR_HOST;
  if (fromEnv) {
    const url = new URL('http://' + fromEnv);
    return { host: url.hostname, port: Number(url.port) };
  }
  const config = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));
  return { host: config.emulators.firestore.host, port: config.emulators.firestore.port };
}

let env;

before(async () => {
  const address = emulatorAddress();
  try {
    env = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), ...address },
    });
  } catch (err) {
    throw new Error(`Could not reach the Firestore emulator at ${address.host}:${address.port}. Run these tests with "npm run test:rules". (${err.message})`);
  }
});

after(async () => {
  if (env) await env.cleanup();
});

/* ---------- data ---------- */

const SEED = {
  'config/access': { emails: [MEMBER_EMAIL, OTHER_MEMBER_EMAIL] },
  'recipes/soup': { title: 'Tomato soup', tags: ['Soup'], ingredients: ['2 cans tomatoes'], origin: 'app', legacy: null },
  'recipes/bread': { title: 'Flatbread', tags: ['Baking'], ingredients: ['2 cups flour'], origin: 'app', legacy: null },
  'weeks/2026-05-04': { days: [], also: [], lunch: { categories: [], picks: {} } },
  'weeks/2026-05-11': { days: [], also: ['Bread'], lunch: { categories: [], picks: {} } },
  'photos/soup': { data: 'AAAA', type: 'image/jpeg', w: 4, h: 3 },
};
const PHOTO = { data: 'QUJD', type: 'image/jpeg', w: 1600, h: 1200 };

/* Writes documents with the rules switched off, as the Firebase console or an admin script would. */
async function adminWrite(docs) {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [path, data] of Object.entries(docs)) {
      if (data === null) await db.doc(path).delete(); else await db.doc(path).set(data);
    }
  });
}

/* Everything in the collections the app uses, read with the rules switched off. */
async function adminReadAll() {
  const all = {};
  await env.withSecurityRulesDisabled(async (context) => {
    for (const name of ['config', 'recipes', 'weeks', 'photos']) {
      const snap = await context.firestore().collection(name).get();
      snap.forEach((doc) => { all[name + '/' + doc.id] = doc.data(); });
    }
  });
  return all;
}

/* Reads a document with the rules switched off. Returns its data, or null when it does not exist. */
async function adminRead(path) {
  let data;
  await env.withSecurityRulesDisabled(async (context) => {
    const snap = await context.firestore().doc(path).get();
    data = snap.exists ? snap.data() : null;
  });
  return data;
}

beforeEach(async () => {
  await env.clearFirestore();
  await adminWrite(SEED);
});

/* ---------- who is asking ---------- */

/* A new client each time, so nothing a client saw earlier can colour a later answer. */
const signedIn = (uid, token) => env.authenticatedContext(uid, token).firestore();

/* The usual callers make one client each and keep it for the whole run. */
const clients = new Map();
const kept = (name, make) => () => {
  if (!clients.has(name)) clients.set(name, make());
  return clients.get(name);
};
const signedOut = kept('signed out', () => env.unauthenticatedContext().firestore());
const member = kept('member', () => signedIn('uid-member', { email: MEMBER_EMAIL, email_verified: true }));
const stranger = kept('stranger', () => signedIn('uid-stranger', { email: 'stranger@example.com', email_verified: true }));
const unverifiedMember = kept('unverified member', () => signedIn('uid-unverified', { email: MEMBER_EMAIL, email_verified: false }));

/* ---------- what they ask for ---------- */

const DATA_READS = {
  'get a recipe': (db) => db.doc('recipes/soup').get(),
  'get a recipe that does not exist': (db) => db.doc('recipes/nothing-here').get(),
  'list the recipes': (db) => db.collection('recipes').get(),
  'get a week': (db) => db.doc('weeks/2026-05-11').get(),
  'list the weeks': (db) => db.collection('weeks').get(),
  'query the earlier weeks, as the menu does': (db) => db.collection('weeks')
    .where(documentId, '>=', '2025-05-05').where(documentId, '<', '2026-05-11').get(),
  'get a photo': (db) => db.doc('photos/soup').get(),
  'get a photo that does not exist': (db) => db.doc('photos/bread').get(),
  'list the photos': (db) => db.collection('photos').get(),
};

const DATA_WRITES = {
  'create a recipe with a generated id': (db) => db.collection('recipes').add({ title: 'New recipe' }),
  'create a recipe with a chosen id': (db) => db.doc('recipes/new-recipe').set({ title: 'New recipe' }),
  'overwrite a recipe': (db) => db.doc('recipes/soup').set({ title: 'Replaced' }),
  'update a recipe': (db) => db.doc('recipes/soup').update({ notes: 'Edited' }),
  'delete a recipe': (db) => db.doc('recipes/soup').delete(),
  'create a week': (db) => db.doc('weeks/2026-05-18').set({ days: [], also: [], lunch: { categories: [], picks: {} } }),
  'overwrite a week': (db) => db.doc('weeks/2026-05-11').set({ days: [], also: ['Changed'], lunch: { categories: [], picks: {} } }),
  'update a week': (db) => db.doc('weeks/2026-05-11').update({ also: ['Changed'] }),
  'delete a week': (db) => db.doc('weeks/2026-05-11').delete(),
  'add a photo': (db) => db.doc('photos/bread').set(PHOTO),
  'replace a photo': (db) => db.doc('photos/soup').set(PHOTO),
  'delete a photo': (db) => db.doc('photos/soup').delete(),
  'save a photo and its summary on the recipe together, as the app does': (db) => {
    const batch = db.batch();
    batch.set(db.doc('photos/bread'), PHOTO);
    batch.update(db.doc('recipes/bread'), { photo: { w: 1600, h: 1200, v: 1, thumb: '' } });
    return batch.commit();
  },
  'delete a recipe and its photo together, as the app does': (db) => {
    const batch = db.batch();
    batch.delete(db.doc('recipes/soup'));
    batch.delete(db.doc('photos/soup'));
    return batch.commit();
  },
};

const CONFIG_READS = {
  'get the access list': (db) => db.doc('config/access').get(),
  'list the config collection': (db) => db.collection('config').get(),
};

const CONFIG_WRITES = {
  'replace the access list': (db) => db.doc('config/access').set({ emails: ['intruder@example.com'] }),
  'add an address to the access list': (db) => db.doc('config/access').update({ emails: firebase.firestore.FieldValue.arrayUnion('intruder@example.com') }),
  'empty the access list': (db) => db.doc('config/access').update({ emails: [] }),
  'delete the access list': (db) => db.doc('config/access').delete(),
  'create another config document': (db) => db.doc('config/other').set({ anything: true }),
};

const EVERYTHING = { ...DATA_READS, ...DATA_WRITES, ...CONFIG_READS, ...CONFIG_WRITES };

/* One test per request, each asserting that the request is refused and nothing changed. */
function refusesAll(requests, actor) {
  for (const [name, request] of Object.entries(requests)) {
    test(`cannot ${name}`, async () => {
      await assertFails(request(actor()));
      await assertSeedUntouched();
    });
  }
}

/* Nothing was added, changed or removed. */
async function assertSeedUntouched() {
  assert.deepEqual(await adminReadAll(), SEED);
}

/* ---------- the tests ---------- */

describe('someone who is not signed in', () => {
  refusesAll(EVERYTHING, signedOut);
});

describe('someone signed in whose address is not on the list', () => {
  refusesAll(EVERYTHING, stranger);
});

describe('someone on the list whose address has not been verified', () => {
  refusesAll(EVERYTHING, unverifiedMember);

  test('is refused when the token says nothing about verification at all', async () => {
    const db = signedIn('uid-no-claim', { email: MEMBER_EMAIL });
    await assertFails(db.doc('recipes/soup').get());
    await assertFails(db.doc('recipes/soup').update({ notes: 'Edited' }));
    await assertFails(db.doc('config/access').get());
  });

  test('is refused when the verified claim is a string, not true', async () => {
    const db = signedIn('uid-string-claim', { email: MEMBER_EMAIL, email_verified: 'true' });
    await assertFails(db.doc('recipes/soup').get());
    await assertFails(db.collection('recipes').get());
  });
});

describe('someone signed in without an email address', () => {
  test('is refused everything, whether anonymous or signed in by phone', async () => {
    const anonymous = signedIn('uid-anonymous', { firebase: { sign_in_provider: 'anonymous' } });
    const phone = signedIn('uid-phone', { phone_number: '+15555550100', email_verified: true });
    for (const db of [anonymous, phone]) {
      await assertFails(db.doc('recipes/soup').get());
      await assertFails(db.collection('weeks').get());
      await assertFails(db.doc('recipes/new-recipe').set({ title: 'New recipe' }));
      await assertFails(db.doc('config/access').get());
    }
    await assertSeedUntouched();
  });
});

describe('someone on the list, with a verified address', () => {
  for (const [name, request] of Object.entries({ ...DATA_READS, ...CONFIG_READS })) {
    test(`can ${name}`, async () => {
      await assertSucceeds(request(member()));
    });
  }

  for (const [name, request] of Object.entries(DATA_WRITES)) {
    test(`can ${name}`, async () => {
      await assertSucceeds(request(member()));
    });
  }

  test('reads back what is stored', async () => {
    const db = member();
    assert.deepEqual((await db.doc('recipes/soup').get()).data(), SEED['recipes/soup']);
    assert.deepEqual((await db.collection('recipes').get()).docs.map((d) => d.id).sort(), ['bread', 'soup']);
    assert.deepEqual((await db.doc('weeks/2026-05-11').get()).data(), SEED['weeks/2026-05-11']);
    assert.equal((await db.doc('recipes/nothing-here').get()).exists, false);
    const earlier = await db.collection('weeks').where(documentId, '>=', '2025-05-05').where(documentId, '<', '2026-05-11').get();
    assert.deepEqual(earlier.docs.map((d) => d.id), ['2026-05-04']);
  });

  test('writes really land', async () => {
    const db = member();
    await assertSucceeds(db.doc('recipes/new-recipe').set({ title: 'New recipe' }));
    await assertSucceeds(db.doc('recipes/soup').update({ notes: 'Edited' }));
    await assertSucceeds(db.doc('recipes/bread').delete());
    await assertSucceeds(db.doc('weeks/2026-05-11').set({ days: [], also: ['Changed'], lunch: { categories: [], picks: {} } }));
    assert.deepEqual(await adminRead('recipes/new-recipe'), { title: 'New recipe' });
    assert.deepEqual(await adminRead('recipes/soup'), { ...SEED['recipes/soup'], notes: 'Edited' });
    assert.equal(await adminRead('recipes/bread'), null);
    assert.deepEqual((await adminRead('weeks/2026-05-11')).also, ['Changed']);
  });

  test('every address on the list gets in, not only the first', async () => {
    const db = signedIn('uid-other-member', { email: OTHER_MEMBER_EMAIL, email_verified: true });
    await assertSucceeds(db.doc('recipes/soup').get());
    await assertSucceeds(db.doc('weeks/2026-05-18').set({ days: [] }));
  });

  test('can read the access list, which is how the app knows the sign-in worked', async () => {
    const snap = await assertSucceeds(member().doc('config/access').get());
    assert.deepEqual(snap.data(), SEED['config/access']);
  });

  describe('but even they', () => {
    refusesAll(CONFIG_WRITES, member);
  });

  describe('saving a photo', () => {
    const save = (photo) => member().doc('photos/bread').set(photo);

    test('accepts JPEG, PNG and WebP', async () => {
      for (const type of ['image/jpeg', 'image/png', 'image/webp']) await assertSucceeds(save({ ...PHOTO, type }));
    });

    test('accepts a large photo that still fits in a document', async () => {
      await assertSucceeds(save({ ...PHOTO, data: 'A'.repeat(900000) }));
    });

    test('refuses one too large to store', async () => {
      await assertFails(save({ ...PHOTO, data: 'A'.repeat(950001) }));
      assert.equal(await adminRead('photos/bread'), null);
    });

    test('refuses anything that is not a photo', async () => {
      const wrong = [
        { ...PHOTO, type: 'image/svg+xml' },
        { ...PHOTO, type: 'text/html' },
        { ...PHOTO, data: 12345 },
        { ...PHOTO, w: 0 },
        { ...PHOTO, h: -3 },
        { ...PHOTO, w: '1600' },
        { type: 'image/jpeg', w: 1600, h: 1200 },
        { data: 'QUJD', w: 1600, h: 1200 },
        { data: 'QUJD', type: 'image/jpeg' },
      ];
      for (const photo of wrong) await assertFails(save(photo));
      assert.equal(await adminRead('photos/bread'), null);
    });

    test('an update may not turn a photo into something else', async () => {
      await assertFails(member().doc('photos/soup').update({ type: 'text/html' }));
      await assertFails(member().doc('photos/soup').update({ data: 'A'.repeat(950001) }));
      await assertSucceeds(member().doc('photos/soup').update({ w: 8, h: 6 }));
      assert.deepEqual(await adminRead('photos/soup'), { ...SEED['photos/soup'], w: 8, h: 6 });
    });

    test('a photo that is refused takes the recipe change in the same batch with it', async () => {
      const db = member();
      const batch = db.batch();
      batch.set(db.doc('photos/bread'), { ...PHOTO, type: 'text/html' });
      batch.update(db.doc('recipes/bread'), { photo: { w: 1600, h: 1200, v: 1, thumb: '' } });
      await assertFails(batch.commit());
      await assertSeedUntouched();
    });
  });
});

describe('upper and lower case in addresses', () => {
  test('a token address with capitals matches its lowercase entry on the list', async () => {
    for (const email of ['Cook@Example.com', 'COOK@EXAMPLE.COM', 'cOoK@eXaMpLe.CoM']) {
      const db = signedIn('uid-capitals', { email, email_verified: true });
      await assertSucceeds(db.doc('recipes/soup').get());
      await assertSucceeds(db.doc('recipes/soup').update({ notes: 'Edited by ' + email }));
      await assertFails(db.doc('config/access').set({ emails: [] }));
    }
  });

  test('a list entry with capitals never matches: the list must be kept in lowercase', async () => {
    await adminWrite({ 'config/access': { emails: ['Mixed@Example.com'] } });
    for (const email of ['mixed@example.com', 'Mixed@Example.com', 'MIXED@EXAMPLE.COM']) {
      const db = signedIn('uid-mixed', { email, email_verified: true });
      await assertFails(db.doc('recipes/soup').get());
      await assertFails(db.doc('recipes/soup').update({ notes: 'Edited' }));
    }
  });

  test('an address must match a whole entry, not part of one', async () => {
    for (const email of ['ook@example.com', 'cook@example.org', 'cook@mail.example.com', 'cook@example.com.example.net', 'xcook@example.com', 'cook+tag@example.com', ' cook@example.com']) {
      const db = signedIn('uid-near-miss', { email, email_verified: true });
      await assertFails(db.doc('recipes/soup').get());
      await assertFails(db.doc('config/access').get());
    }
  });
});

describe('when config/access is missing or unusable', () => {
  /* Each request is built only when it is about to be checked. Built all at once,
     the ones still waiting would be refused with nobody listening for the refusal. */
  const requests = (db) => [
    () => db.doc('recipes/soup').get(),
    () => db.collection('recipes').get(),
    () => db.doc('recipes/new-recipe').set({ title: 'New recipe' }),
    () => db.doc('recipes/soup').delete(),
    () => db.doc('weeks/2026-05-11').get(),
    () => db.doc('weeks/2026-05-11').set({ days: [] }),
    () => db.doc('config/access').get(),
    () => db.doc('config/access').set({ emails: [MEMBER_EMAIL] }),
  ];

  test('with no config/access document, everything is refused to everyone', async () => {
    await adminWrite({ 'config/access': null });
    const freshMember = () => signedIn('uid-member', { email: MEMBER_EMAIL, email_verified: true });
    for (const actor of [signedOut, stranger, unverifiedMember, freshMember]) {
      for (const request of requests(actor())) await assertFails(request());
    }
    assert.equal(await adminRead('config/access'), null, 'nobody can create the list from the app');
    assert.deepEqual(await adminRead('recipes/soup'), SEED['recipes/soup']);
  });

  test('with an empty list, everything is refused', async () => {
    await adminWrite({ 'config/access': { emails: [] } });
    for (const request of requests(signedIn('uid-member', { email: MEMBER_EMAIL, email_verified: true }))) await assertFails(request());
  });

  test('with a config/access document that has no emails field, everything is refused', async () => {
    await adminWrite({ 'config/access': { members: [MEMBER_EMAIL] } });
    for (const request of requests(signedIn('uid-member', { email: MEMBER_EMAIL, email_verified: true }))) await assertFails(request());
  });

  test('a list kept in a different config document does not count', async () => {
    await adminWrite({ 'config/access': null, 'config/members': { emails: [MEMBER_EMAIL] } });
    for (const request of requests(signedIn('uid-member', { email: MEMBER_EMAIL, email_verified: true }))) await assertFails(request());
  });

  test('access is granted as soon as the address is added, and lost as soon as it is removed', async () => {
    const newcomer = () => signedIn('uid-newcomer', { email: 'newcomer@example.com', email_verified: true });
    await assertFails(newcomer().doc('recipes/soup').get());
    await adminWrite({ 'config/access': { emails: [MEMBER_EMAIL, 'newcomer@example.com'] } });
    await assertSucceeds(newcomer().doc('recipes/soup').get());
    await assertSucceeds(newcomer().doc('recipes/soup').update({ notes: 'Edited' }));
    await adminWrite({ 'config/access': { emails: [MEMBER_EMAIL] } });
    await assertFails(newcomer().doc('recipes/soup').get());
    await assertFails(newcomer().doc('recipes/soup').update({ notes: 'Edited again' }));
    assert.equal((await adminRead('recipes/soup')).notes, 'Edited');
  });
});

describe('collections the rules do not name', () => {
  const paths = ['secrets/one', 'users/uid-member', 'recipe/soup', 'Recipes/soup', 'photo/soup', 'photos/soup/sizes/small', 'recipes/soup/comments/first', 'weeks/2026-05-11/days/monday', 'config/access/history/first'];

  test('are closed to everyone, including people on the list', async () => {
    await adminWrite(Object.fromEntries(paths.map((path) => [path, { present: true }])));
    for (const actor of [signedOut, stranger, member]) {
      const db = actor();
      for (const path of paths) {
        await assertFails(db.doc(path).get());
        await assertFails(db.doc(path).set({ written: true }));
        await assertFails(db.doc(path).delete());
        await assertFails(db.doc(path).parent.get());
      }
    }
    for (const path of paths) assert.deepEqual(await adminRead(path), { present: true }, path);
  });

  test('a collection group query across all "recipes" collections is refused', async () => {
    await assertFails(member().collectionGroup('recipes').get());
  });
});
