/* The app in Firebase mode: the sign-in gate, the access list, and what the data layer
   writes. The real SDK and the real project are replaced by the stand-ins in
   fake-firebase/, so these tests run offline and touch nothing real.

   These are the only browser tests that do not use ?demo. */

import { test, expect, png, photoFile } from './fixtures.js';
import { installFakeFirebase, firebaseState, writesIn, documents, COOK, STRANGER, FAKE_CONFIG } from './fake-firebase/install.js';

const signInButton = (page) => page.getByRole('button', { name: 'Sign in with Google' });

async function openSignedIn(page, app, hash = '#/', initial = {}) {
  await installFakeFirebase(page, { user: COOK, ...initial });
  await page.goto('/' + hash);
  await expect(app.mainNav).toBeVisible();
  await expect(page.locator('.loading')).toHaveCount(0);
}

test.describe('signing in', () => {
  test('a visitor who is not signed in sees the sign-in screen and nothing else', async ({ app, page }) => {
    await installFakeFirebase(page);
    await page.goto('/#/all');

    await expect(app.h1).toHaveText('Menu Plan');
    await expect(signInButton(page)).toBeVisible();
    await expect(page.getByText('Private. Only accounts on the list can open it.')).toBeVisible();
    await expect(app.mainNav).toBeHidden();
    await expect(app.demoNotice).toBeHidden();
    await expect(page.getByRole('article')).toHaveCount(0);
    /* Nothing was asked of the database on a signed-out visitor's behalf. */
    expect(await firebaseState(page, () => globalThis.__firebase.log)).toEqual([]);
    expect(await firebaseState(page, () => globalThis.__firebase.config)).toEqual(FAKE_CONFIG);
  });

  test('an account on the list gets in, and the page asked for is shown', async ({ app, page }) => {
    await installFakeFirebase(page);
    await page.goto('/#/all');
    await signInButton(page).click();

    await expect(app.h1).toHaveText('All recipes');
    await expect(app.cardTitles()).toHaveText(['Apple cake', 'Lentil soup']);
    await expect(app.mainNav).toBeVisible();
    await expect(app.demoNotice).toBeHidden();
    expect(await firebaseState(page, () => globalThis.__firebase.providerParams)).toEqual({ prompt: 'select_account' });

    await page.getByRole('button', { name: 'Account' }).click();
    await expect(page.locator('#account-name')).toHaveText('Test Cook');
    await expect(page.locator('#account-email')).toHaveText('cook@example.com');
  });

  test('someone already signed in goes straight to the app', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-lentil-soup');
    await expect(app.h1).toHaveText('Lentil soup');
    await expect(signInButton(page)).toHaveCount(0);
    expect(await firebaseState(page, () => globalThis.__firebase.signInAttempts)).toBe(0);
  });

  test('an account that is not on the list is told so, by address, and can sign out', async ({ app, page }) => {
    await installFakeFirebase(page, { nextSignIn: { user: STRANGER } });
    await page.goto('/#/all');
    await signInButton(page).click();

    await expect(app.h1).toHaveText('This Google account is not on the Menu Plan list');
    await expect(app.main).toContainText('You are signed in as stranger@example.com.');
    await expect(app.mainNav).toBeHidden();
    await expect(page.getByRole('article')).toHaveCount(0);
    /* The recipes were never requested for this account. */
    const asked = await firebaseState(page, () => globalThis.__firebase.log.map((entry) => entry.op + ' ' + entry.path));
    expect(asked).toEqual(['get config/access']);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(signInButton(page)).toBeVisible();
    await expect(app.h1).toHaveText('Menu Plan');
  });

  test('an address that has not been verified does not get in, even if it is on the list', async ({ app, page }) => {
    await installFakeFirebase(page, { nextSignIn: { user: { ...COOK, emailVerified: false } } });
    await page.goto('/');
    await signInButton(page).click();
    await expect(app.h1).toHaveText('This Google account is not on the Menu Plan list');
  });

  test('a blocked pop-up is explained', async ({ app, page }) => {
    await installFakeFirebase(page, { nextSignIn: { error: 'auth/popup-blocked' } });
    await page.goto('/');
    await signInButton(page).click();
    await expect(page.getByRole('alert')).toHaveText('The sign-in window was blocked. Allow pop-ups for this site, then try again.');
    await expect(signInButton(page)).toBeEnabled();
    await expect(app.h1).toHaveText('Menu Plan');
  });

  test('closing the pop-up is not treated as an error', async ({ page }) => {
    await installFakeFirebase(page, { nextSignIn: { error: 'auth/popup-closed-by-user' } });
    await page.goto('/');
    await signInButton(page).click();
    await expect.poll(() => firebaseState(page, () => globalThis.__firebase.signInAttempts)).toBe(1);
    await expect(signInButton(page)).toBeEnabled();
    await expect(page.locator('#gate-error')).toBeHidden();
  });

  test('any other sign-in failure asks to try again, and trying again works', async ({ app, page }) => {
    await installFakeFirebase(page, { nextSignIn: { error: 'auth/network-request-failed' } });
    await page.goto('/');
    await signInButton(page).click();
    await expect(page.getByRole('alert')).toHaveText('Sign-in did not finish. Check your connection and try again.');

    await page.evaluate((user) => { globalThis.__firebase.nextSignIn = { user }; }, COOK);
    await signInButton(page).click();
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(page.getByText('Search 2 recipes by dish or by ingredient.')).toBeVisible();
  });

  test('a returning member opens from the offline cache, without waiting for the server', async ({ app, page }) => {
    await page.addInitScript(() => localStorage.setItem('menuplan.access.uid-cook', '1'));
    await installFakeFirebase(page, { user: COOK, cached: ['config/access'] });
    await page.goto('/#/all');
    await expect(app.cardTitles()).toHaveText(['Apple cake', 'Lentil soup']);
    expect(await page.evaluate(() => localStorage.getItem('menuplan.access.uid-cook'))).toBe('1');
  });

  test('a member taken off the list is shut out on the next visit, cache or not', async ({ app, page }) => {
    await page.addInitScript(() => localStorage.setItem('menuplan.access.uid-cook', '1'));
    await installFakeFirebase(page, { user: COOK, cached: ['config/access'], docs: { 'config/access': { emails: ['someone-else@example.com'] } } });
    await page.goto('/#/all');
    await expect(app.h1).toHaveText('This Google account is not on the Menu Plan list');
    await expect(app.main).toContainText('cook@example.com');
    await expect(page.getByRole('article')).toHaveCount(0);
    await expect(app.mainNav).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('menuplan.access.uid-cook'))).toBeNull();
  });

  test('signing out stops listening to the data and returns to the sign-in screen', async ({ app, page }) => {
    await openSignedIn(page, app, '#/menu');
    await expect(app.h1).toHaveText("This week's menu");
    expect(await firebaseState(page, () => globalThis.__firebase.listeners.size)).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(signInButton(page)).toBeVisible();
    expect(await firebaseState(page, () => globalThis.__firebase.listeners.size)).toBe(0);
  });
});

test.describe('reading from Firestore', () => {
  test('asks for an offline cache shared between tabs', async ({ app, page }) => {
    await openSignedIn(page, app);
    expect(await firebaseState(page, () => globalThis.__firebase.firestoreSettings)).toEqual({
      localCache: { kind: 'persistent', tabManager: { kind: 'multiple-tabs' } },
    });
  });

  test('shows the recipes in the collection, with their document ids as addresses', async ({ app }) => {
    await openSignedIn(app.page, app, '#/all');
    await expect(app.cardTitles()).toHaveText(['Apple cake', 'Lentil soup']);
    await expect(app.card('Lentil soup').getByRole('link')).toHaveAttribute('href', '#/recipe/r-lentil-soup');
  });

  test('a recipe changed by someone else appears without a reload', async ({ app, page }) => {
    await openSignedIn(page, app, '#/all');
    await expect(app.cardTitles()).toHaveCount(2);
    await page.evaluate(async () => {
      const fs = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js');
      await fs.setDoc(fs.doc(fs.collection(null, 'recipes'), 'r-new'), { title: 'Added on another phone' });
    });
    await expect(app.cardTitles()).toHaveText(['Added on another phone', 'Apple cake', 'Lentil soup']);
  });

  test('says so when the recipes cannot be loaded', async ({ app, page }) => {
    await installFakeFirebase(page, { user: COOK, readMode: 'fail' });
    await page.goto('/#/');
    await expect(app.results.getByRole('heading', { name: 'The recipes did not load' })).toBeVisible();
    await expect(app.results).toContainText('Check your connection, then reload the page.');
  });

  test('a week nobody has planned shows empty, with lunch groups copied from the latest earlier week', async ({ app, page }) => {
    await openSignedIn(page, app, '#/menu', {
      docs: {
        'config/access': { emails: [COOK.email] },
        'weeks/2026-04-20': { days: [], also: [], lunch: { categories: [{ name: 'Carb', options: ['Old roll'] }], picks: {} } },
        'weeks/2026-05-04': { days: [], also: [], lunch: { categories: [{ name: 'Carb', options: ['Bagel'] }, { name: 'Fruit', options: ['Plum'] }], picks: { 0: { Carb: 'Bagel' } } } },
        'weeks/2026-05-18': { days: [], also: [], lunch: { categories: [{ name: 'Carb', options: ['From the future'] }], picks: {} } },
      },
    });
    await expect(app.dinners.getByText('Nothing planned')).toHaveCount(7);
    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveText(['Bagel']);
    await expect(app.lunchGroup('Fruit').getByRole('button')).toHaveText(['Plum']);
    await expect(app.lunch.locator('[aria-pressed="true"]')).toHaveCount(0);

    const queries = await firebaseState(page, () => globalThis.__firebase.log.filter((entry) => entry.op === 'query'));
    expect(queries).toEqual([{
      op: 'query',
      path: 'weeks',
      filters: [{ field: '__name__', op: '>=', value: '2025-05-05' }, { field: '__name__', op: '<', value: '2026-05-11' }],
    }]);
    /* Looking at a week writes nothing. */
    expect(await writesIn(page)).toEqual([]);
  });
});

test.describe('writing to Firestore', () => {
  test('a new recipe is written once, with its origin and server timestamps, and no id field', async ({ app, page }) => {
    await openSignedIn(page, app, '#/new');
    await app.fillRecipe({ title: 'Plum jam', tags: 'Preserves', quick: 'No', minutes: '90', ingredients: '2 lb plums\n1 lb sugar', steps: 'Boil.', notes: 'Skim it.' });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(app.status).toHaveText('Recipe saved');
    await expect(app.h1).toHaveText('Plum jam');

    const writes = await writesIn(page);
    expect(writes).toHaveLength(1);
    expect(writes[0].op).toBe('set');
    expect(writes[0].path).toMatch(/^recipes\/auto-\d+$/);
    expect(writes[0].data).toEqual({
      origin: 'app',
      legacy: null,
      title: 'Plum jam',
      tags: ['Preserves'],
      quick: false,
      minutes: 90,
      servings: '',
      source: '',
      sourceUrl: '',
      ingredients: ['2 lb plums', '1 lb sugar'],
      steps: ['Boil.'],
      notes: 'Skim it.',
      createdAt: '<server time>',
      updatedAt: '<server time>',
    });
    await expect(page).toHaveURL(new RegExp('#/recipe/' + writes[0].path.split('/')[1] + '$'));
  });

  test('an edit updates the fields on the form and leaves origin, legacy and createdAt alone', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-lentil-soup/edit');
    await app.fillRecipe({ title: 'Red lentil soup', notes: 'More cumin.' });
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(app.status).toHaveText('Changes saved');
    await expect(app.h1).toHaveText('Red lentil soup');

    const writes = await writesIn(page);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: 'update', path: 'recipes/r-lentil-soup' });
    expect(Object.keys(writes[0].data).sort()).toEqual(
      ['ingredients', 'minutes', 'notes', 'quick', 'servings', 'source', 'sourceUrl', 'steps', 'tags', 'title', 'updatedAt'],
    );
    expect(writes[0].data).toMatchObject({ title: 'Red lentil soup', notes: 'More cumin.', minutes: 45, updatedAt: '<server time>' });

    const saved = (await documents(page))['recipes/r-lentil-soup'];
    expect(saved.origin).toBe('import');
    expect(saved.legacy).toEqual({ card: 12 });
    expect(saved.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  test('deleting a recipe deletes its document and its photo, and nothing else', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-apple-cake/edit');
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await page.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(app.status).toHaveText('Deleted Apple cake');
    await expect(page.getByText('Search 1 recipe by dish or by ingredient.')).toBeVisible();

    expect(await writesIn(page)).toEqual([{ op: 'delete', path: 'recipes/r-apple-cake' }, { op: 'delete', path: 'photos/r-apple-cake' }]);
    expect(Object.keys(await documents(page)).sort()).toEqual(['config/access', 'recipes/r-lentil-soup']);
  });

  test('planning a day writes the whole week under its Monday, linking the recipe by id', async ({ app, page }) => {
    await openSignedIn(page, app, '#/menu');
    await app.planDay('Wednesday', { dinner: 'lentil soup', sides: 'Bread, apple cake' });
    await expect(app.day('Wednesday').getByRole('link')).toHaveText(['Lentil soup', 'Apple cake']);

    const writes = await writesIn(page);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: 'set', path: 'weeks/2026-05-11' });
    const week = writes[0].data;
    expect(Object.keys(week).sort()).toEqual(['also', 'days', 'lunch', 'updatedAt']);
    expect(week.days).toHaveLength(7);
    expect(week.days[2]).toEqual({
      dinner: { recipeId: 'r-lentil-soup', text: 'Lentil soup' },
      sides: [{ recipeId: null, text: 'Bread' }, { recipeId: 'r-apple-cake', text: 'Apple cake' }],
      breakfast: [],
      lunch: [],
    });
    expect(week.days[0]).toEqual({ dinner: { recipeId: null, text: '' }, sides: [], breakfast: [], lunch: [] });
    expect(week.also).toEqual([]);
    expect(week.lunch.categories.map((c) => c.name)).toEqual(['Carb', 'Protein', 'Vegetable', 'Fruit']);
    expect(week.updatedAt).toBe('<server time>');
  });

  test('the plus on a recipe writes it into the chosen day and meal of the week', async ({ app, page }) => {
    await openSignedIn(page, app, '#/all');
    await app.addToMenu('Apple cake', 'Friday', { meal: 'Breakfast' });
    await expect(app.toast).toHaveText('Added to Friday breakfast');

    const writes = await writesIn(page);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: 'set', path: 'weeks/2026-05-11' });
    expect(writes[0].data.days[4]).toEqual({
      dinner: { recipeId: null, text: '' },
      sides: [],
      breakfast: [{ recipeId: 'r-apple-cake', text: 'Apple cake' }],
      lunch: [],
    });
    expect(writes[0].data.updatedAt).toBe('<server time>');
  });

  test('a recipe added for next week is written under next Monday', async ({ app, page }) => {
    await openSignedIn(page, app, '#/all');
    await app.addToMenu('Lentil soup', 'Monday', { week: 'Next week' });

    const writes = await writesIn(page);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: 'set', path: 'weeks/2026-05-18' });
    expect(writes[0].data.days[0].dinner).toEqual({ recipeId: 'r-lentil-soup', text: 'Lentil soup' });
  });

  test('a week saved before breakfast and lunch existed still opens, and a drag rewrites it whole', async ({ app, page }) => {
    await openSignedIn(page, app, '#/menu', {
      docs: {
        'config/access': { emails: [COOK.email] },
        'recipes/r-lentil-soup': { title: 'Lentil soup' },
        'weeks/2026-05-11': {
          days: [{ dinner: { recipeId: 'r-lentil-soup', text: 'Lentil soup' }, sides: [{ recipeId: null, text: 'Bread' }] }],
          also: [],
          lunch: { categories: [], picks: {} },
        },
      },
    });
    await expect(app.day('Monday')).toContainText('Monday, May 11: Lentil soup');
    await app.drag(app.menuItem('Monday', 'Lentil soup'), app.day('Tuesday'));
    await expect(app.day('Tuesday')).toContainText('Tuesday, May 12: Lentil soup');

    const writes = await writesIn(page);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: 'set', path: 'weeks/2026-05-11' });
    expect(writes[0].data.days[0]).toEqual({ dinner: { recipeId: null, text: '' }, sides: [], breakfast: [], lunch: [] });
    expect(writes[0].data.days[1]).toEqual({
      dinner: { recipeId: 'r-lentil-soup', text: 'Lentil soup' },
      sides: [{ recipeId: null, text: 'Bread' }],
      breakfast: [],
      lunch: [],
    });
  });

  test('clearing a lunch pick rewrites the week without it', async ({ app, page }) => {
    await openSignedIn(page, app, '#/menu', {
      docs: {
        'config/access': { emails: [COOK.email] },
        'weeks/2026-05-11': { days: [], also: [], lunch: { categories: [{ name: 'Carb', options: ['Bagel', 'Roll'] }], picks: { 2: { Carb: 'Bagel' }, 4: { Carb: 'Roll' } } } },
      },
    });
    await expect(app.lunchOption('Bagel')).toHaveAttribute('aria-pressed', 'true');
    await app.lunchOption('Bagel').click();
    await expect(app.lunchOption('Bagel')).toHaveAttribute('aria-pressed', 'false');

    const writes = await writesIn(page);
    expect(writes).toHaveLength(1);
    expect(writes[0].op).toBe('set');
    expect(writes[0].data.lunch.picks).toEqual({ 4: { Carb: 'Roll' } });
  });

  test('nobody can change the access list from the app', async ({ app, page }) => {
    await openSignedIn(page, app);
    const result = await page.evaluate(async () => {
      const fs = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js');
      try {
        await fs.setDoc(fs.doc(null, 'config', 'access'), { emails: ['intruder@example.com'] });
        return 'written';
      } catch (err) {
        return err.code;
      }
    });
    expect(result).toBe('permission-denied');
    expect((await documents(page))['config/access']).toEqual({ emails: [COOK.email] });
  });
});

/* A stored photo and the recipe that points at it. */
const STORED_PHOTO = { data: png(40, 30, [40, 90, 160]).toString('base64'), type: 'image/png', w: 40, h: 30 };
const withPhoto = (extra = {}) => ({
  docs: {
    'config/access': { emails: [COOK.email] },
    'recipes/r-lentil-soup': { title: 'Lentil soup', tags: ['Soup'], ingredients: ['1 cup lentils'], steps: ['Simmer.'], photo: { w: 40, h: 30, v: 7, thumb: '', credit: 'A cookbook' } },
    'recipes/r-apple-cake': { title: 'Apple cake', tags: ['Baking'], ingredients: ['3 apples'], steps: [] },
    'photos/r-lentil-soup': STORED_PHOTO,
    ...extra,
  },
});
const photoReads = (page) => firebaseState(page, () => globalThis.__firebase.log.filter((entry) => entry.op === 'get' && entry.path.startsWith('photos/')).map((entry) => entry.path));

test.describe('photos in Firestore', () => {
  test('a recipe with a photo fetches it once, from photos under the recipe id, and shows the credit', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-lentil-soup', withPhoto());
    expect(await app.naturalSize(app.photo)).toEqual({ w: 40, h: 30 });
    await expect(page.locator('figcaption')).toHaveText('Photo: A cookbook');
    await expect(app.photoButton).toHaveText('Change photo');

    /* Another member edits the recipe: the page redraws, and the photo is not fetched again. */
    await page.evaluate(() => {
      const s = globalThis.__firebase;
      s.docs['recipes/r-lentil-soup'] = { ...s.docs['recipes/r-lentil-soup'], title: 'Red lentil soup' };
      for (const l of s.listeners) if (l.ref.path === 'recipes') l.next({ docs: Object.keys(s.docs).filter((k) => k.startsWith('recipes/')).sort().map((k) => ({ id: k.split('/')[1], data: () => s.docs[k] })) });
    });
    await expect(app.h1).toHaveText('Red lentil soup');
    expect(await app.naturalSize(app.photo)).toEqual({ w: 40, h: 30 });
    expect(await photoReads(page)).toEqual(['photos/r-lentil-soup']);
  });

  test('a recipe without a photo asks for none, and neither do the lists', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-apple-cake', withPhoto());
    await expect(app.photo).toHaveCount(0);
    await app.go('#/all');
    await expect(app.cardTitles()).toHaveText(['Apple cake', 'Lentil soup']);
    expect(await photoReads(page)).toEqual([]);
  });

  test('says so when the photo is gone or cannot be fetched, and the recipe still reads', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-lentil-soup', withPhoto({ 'photos/r-lentil-soup': undefined }));
    await expect(page.locator('#photo-missing')).toHaveText('The photo did not load. Check your connection.');
    await expect(app.h1).toHaveText('Lentil soup');
    await expect(page.getByRole('heading', { name: 'Ingredients' })).toBeVisible();
  });

  test('a new photo is written with its recipe summary in one batch', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-apple-cake');
    await app.addPhoto(photoFile(400, 300));

    const writes = await writesIn(page);
    expect(writes.map((w) => w.op + ' ' + w.path)).toEqual(['set photos/r-apple-cake', 'update recipes/r-apple-cake']);
    expect(Object.keys(writes[0].data).sort()).toEqual(['data', 'h', 'type', 'updatedAt', 'w']);
    expect(writes[0].data).toMatchObject({ type: 'image/jpeg', w: 400, h: 300, updatedAt: '<server time>' });
    expect(writes[0].data.data).toMatch(/^\/9j\/[A-Za-z0-9+/]+=*$/); /* base64 of a JPEG, with no data: prefix */

    expect(Object.keys(writes[1].data).sort()).toEqual(['photo', 'updatedAt']);
    const summary = writes[1].data.photo;
    expect(Object.keys(summary).sort()).toEqual(['h', 'thumb', 'v', 'w']);
    expect(summary).toMatchObject({ w: 400, h: 300, v: new Date('2026-05-13T16:00:00Z').getTime() });
    expect(summary.thumb).toMatch(/^data:image\/jpeg;base64,/);
    expect(summary.thumb.length).toBeLessThan(24000);

    /* The rest of the recipe is as it was, and the photo shows without being read back. */
    const docs = await documents(page);
    expect(docs['recipes/r-apple-cake']).toMatchObject({ title: 'Apple cake', origin: 'app', ingredients: ['3 apples'] });
    expect(await app.naturalSize(app.photo)).toEqual({ w: 400, h: 300 });
    expect(await photoReads(page)).toEqual([]);
  });

  test('removing a photo deletes it and clears the summary, in one batch', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-lentil-soup', withPhoto());
    await app.photoButton.click();
    await app.photoTools.getByRole('button', { name: 'Remove photo' }).click();
    await app.photoTools.getByRole('button', { name: 'Yes, remove it' }).click();
    await expect(app.status).toHaveText('Photo removed');

    expect(await writesIn(page)).toEqual([
      { op: 'delete', path: 'photos/r-lentil-soup' },
      { op: 'update', path: 'recipes/r-lentil-soup', data: { photo: null, updatedAt: '<server time>' } },
    ]);
    const docs = await documents(page);
    expect('photos/r-lentil-soup' in docs).toBe(false);
    expect(docs['recipes/r-lentil-soup'].title).toBe('Lentil soup');
    await expect(app.photo).toHaveCount(0);
  });

  test('editing a recipe does not touch its photo', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-lentil-soup/edit', withPhoto());
    await app.fillRecipe({ notes: 'More cumin.' });
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(app.status).toHaveText('Changes saved');

    const writes = await writesIn(page);
    expect(writes.map((w) => w.op + ' ' + w.path)).toEqual(['update recipes/r-lentil-soup']);
    expect('photo' in writes[0].data).toBe(false);
    expect((await documents(page))['recipes/r-lentil-soup'].photo).toMatchObject({ w: 40, h: 30, v: 7 });
    expect(await app.naturalSize(app.photo)).toEqual({ w: 40, h: 30 });
  });

  test('a photo that cannot be saved says why, and saving again works', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-apple-cake', { writeMode: 'fail' });
    await app.photoButton.click();
    await page.locator('#photo-file').setInputFiles(photoFile());
    await expect(page.locator('#photo-error')).toHaveText('Could not save the photo. Check your connection and try again.');
    await expect(app.photo).toHaveCount(0);
    expect('photos/r-apple-cake' in (await documents(page))).toBe(false);
    expect((await documents(page))['recipes/r-apple-cake'].photo).toBeUndefined();

    await page.evaluate(() => { globalThis.__firebase.writeMode = 'ok'; });
    await app.addPhoto();
    await expect(app.photo).toBeVisible();
  });

  test('a photo that cannot be removed stays, with the question still open', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-lentil-soup', withPhoto());
    await page.evaluate(() => { globalThis.__firebase.writeMode = 'fail'; });
    await app.photoButton.click();
    await app.photoTools.getByRole('button', { name: 'Remove photo' }).click();
    await app.photoTools.getByRole('button', { name: 'Yes, remove it' }).click();
    await expect(page.locator('#photo-error')).toHaveText('Could not remove the photo. Check your connection and try again.');
    await expect(app.photoTools.getByRole('button', { name: 'Yes, remove it' })).toBeEnabled();
    await expect(app.photo).toBeVisible();
    expect('photos/r-lentil-soup' in (await documents(page))).toBe(true);
  });
});

test.describe('when a write fails', () => {
  test('a recipe that cannot be saved stays on the form with everything typed, and says why', async ({ app, page }) => {
    await openSignedIn(page, app, '#/new', { writeMode: 'fail' });
    await app.fillRecipe({ title: 'Unlucky stew', ingredients: '1 turnip' });
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page.locator('#form-error')).toHaveText('Could not save the recipe. Nothing you typed is lost. Check your connection and try again.');
    await expect(page.locator('#form-error')).toHaveAttribute('role', 'alert');
    expect(await app.hash()).toBe('#/new');
    await expect(app.titleField).toHaveValue('Unlucky stew');
    await expect(app.field('Ingredients')).toHaveValue('1 turnip');
    await expect(page.getByRole('button', { name: 'Save recipe' })).toBeEnabled();

    /* Trying again once the connection is back works. */
    await page.evaluate(() => { globalThis.__firebase.writeMode = 'ok'; });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(app.h1).toHaveText('Unlucky stew');
  });

  test('a recipe that cannot be deleted is kept, with the question still open', async ({ app, page }) => {
    await openSignedIn(page, app, '#/recipe/r-apple-cake/edit', { writeMode: 'fail' });
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await page.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(page.locator('#delete-error')).toHaveText('Could not delete the recipe. Check your connection and try again.');
    await expect(page.getByRole('button', { name: 'Yes, delete it' })).toBeEnabled();
    expect(Object.keys(await documents(page))).toContain('recipes/r-apple-cake');
  });

  test('a day that cannot be saved keeps its editor open with the error, and the menu is unchanged', async ({ app, page }) => {
    await openSignedIn(page, app, '#/menu', { writeMode: 'fail' });
    const editor = await app.editDay('Friday');
    await editor.dinner.fill('Doomed dinner');
    await editor.save.click();
    await expect(editor.form.getByRole('alert')).toHaveText('Could not save that. Check your connection and try again.');
    await expect(editor.dinner).toHaveValue('Doomed dinner');
    await expect(editor.save).toBeEnabled();

    await editor.cancel.click();
    await expect(app.day('Friday')).toContainText('Nothing planned');
  });

  test('a lunch pick that cannot be saved is undone, with a message', async ({ app, page }) => {
    await openSignedIn(page, app, '#/menu', {
      writeMode: 'fail',
      docs: {
        'config/access': { emails: [COOK.email] },
        'weeks/2026-05-11': { days: [], also: [], lunch: { categories: [{ name: 'Carb', options: ['Bagel', 'Roll'] }], picks: {} } },
      },
    });
    await app.lunchOption('Bagel').click();
    await expect(page.locator('#menu-error')).toHaveText('Could not save that. Check your connection and try again.');
    await expect(app.lunchOption('Bagel')).toHaveAttribute('aria-pressed', 'false');
    await expect(app.lunchSlot('Carb')).toContainText('Not picked yet');
  });

  test('a write the server never answers is treated as queued after a few seconds, and a late failure is reported', async ({ app, page }) => {
    await openSignedIn(page, app, '#/new', { writeMode: 'late-fail' });
    await app.titleField.fill('Saved on the device');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('button', { name: 'Saving' })).toBeDisabled();

    /* The app waits four seconds for the server, then carries on: the offline cache has the change. */
    await expect(app.status).toHaveText('Recipe saved', { timeout: 10000 });
    await expect(app.h1).toHaveText('Saved on the device');

    await page.evaluate(() => { globalThis.__firebase.failLater.forEach((fail) => fail()); });
    await expect(app.status).toHaveText('A change did not save. Check your connection.');
    await expect(app.toast).toBeVisible();
  });
});
