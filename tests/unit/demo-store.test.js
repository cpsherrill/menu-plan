/* store.js: the contract of the in-memory demo store, which is also the contract
   the app expects from the Firebase store. Runs in Node with a stubbed location,
   so createStore() picks demo mode and never looks for firebase-config.js. */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, weekIdOf, shiftDay } from '../../public/store.js';
import * as demo from '../../public/demo-data.js';
import { settled } from './helpers.js';

/* Wednesday 13 May 2026, so "this week" is the week of Monday 11 May. */
const NOW = new Date(2026, 4, 13, 12).getTime();
const THIS_WEEK = '2026-05-11';

let hadLocation;
let oldLocation;
beforeEach((t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  hadLocation = 'location' in globalThis;
  oldLocation = globalThis.location;
  globalThis.location = { search: '?demo' };
});
afterEach(() => {
  if (hadLocation) globalThis.location = oldLocation; else delete globalThis.location;
});

/* Subscribes and records every snapshot. */
function watch(subscribe) {
  const seen = [];
  const stop = subscribe((value) => seen.push(value));
  return { seen, stop, get last() { return seen[seen.length - 1]; } };
}
const watchRecipes = (store) => watch((cb) => store.subscribeRecipes(cb));
const watchWeek = (store, id) => watch((cb) => store.subscribeWeek(id, cb));
const byId = (list, id) => list.find((r) => r.id === id);

const NEW_RECIPE = {
  title: 'Test flatbread',
  tags: ['Baking'],
  quick: true,
  minutes: 25,
  servings: '4',
  source: '',
  sourceUrl: '',
  ingredients: ['2 cups flour', '1 t salt'],
  steps: ['Mix.', 'Bake.'],
  notes: '',
};

describe('createStore in demo mode', () => {
  test('?demo in the address selects the demo store', async () => {
    const store = await createStore();
    assert.equal(store.mode, 'demo');
  });

  test('?demo is recognised among other parameters and with a value', async () => {
    for (const search of ['?demo=1', '?x=1&demo', '?demo&utm=abc']) {
      globalThis.location = { search };
      assert.equal((await createStore()).mode, 'demo', search);
    }
  });

  test('exposes the whole store interface', async () => {
    const store = await createStore();
    for (const name of ['onAuth', 'signIn', 'signOut', 'subscribeRecipes', 'saveRecipe', 'deleteRecipe', 'subscribeWeek', 'saveWeek', 'latestWeekBefore', 'onError']) {
      assert.equal(typeof store[name], 'function', name);
    }
  });

  test('each store has its own data', async () => {
    const [a, b] = [await createStore(), await createStore()];
    await a.deleteRecipe('demo-taco-night');
    const [fromA, fromB] = [watchRecipes(a), watchRecipes(b)];
    await settled();
    assert.equal(byId(fromA.last, 'demo-taco-night'), undefined);
    assert.ok(byId(fromB.last, 'demo-taco-night'));
  });

  test('never changes the sample data module', async () => {
    const before = JSON.stringify([demo.recipes, demo.week]);
    const store = await createStore();
    await store.saveRecipe({ id: 'demo-taco-night', title: 'Changed' });
    await store.deleteRecipe('demo-overnight-oats');
    await store.saveWeek(THIS_WEEK, { days: [], also: ['changed'], lunch: { categories: [], picks: {} } });
    assert.equal(JSON.stringify([demo.recipes, demo.week]), before);
  });
});

describe('demo store: auth', () => {
  test('reports a signed-in demo user straight away', async () => {
    const store = await createStore();
    const auth = watch((cb) => store.onAuth(cb));
    assert.equal(auth.seen.length, 1, 'the callback fires during onAuth');
    assert.deepEqual(auth.last, { status: 'signedIn', user: { name: 'Demo cook', email: 'demo@example.com', photoURL: '' } });
  });

  test('signing out and back in is reported to every listener', async () => {
    const store = await createStore();
    const [one, two] = [watch((cb) => store.onAuth(cb)), watch((cb) => store.onAuth(cb))];
    await store.signOut();
    assert.deepEqual(one.last, { status: 'signedOut', user: null });
    assert.deepEqual(two.last, { status: 'signedOut', user: null });
    await store.signIn();
    assert.equal(one.last.status, 'signedIn');
    assert.equal(one.last.user.email, 'demo@example.com');
    assert.equal(one.seen.length, 3);
    assert.equal(two.seen.length, 3);
  });

  test('a late listener is told the current state', async () => {
    const store = await createStore();
    await store.signOut();
    const late = watch((cb) => store.onAuth(cb));
    assert.deepEqual(late.seen, [{ status: 'signedOut', user: null }]);
  });

  test('unsubscribing stops the callbacks', async () => {
    const store = await createStore();
    const auth = watch((cb) => store.onAuth(cb));
    auth.stop();
    await store.signOut();
    await store.signIn();
    assert.equal(auth.seen.length, 1);
  });
});

describe('demo store: recipes', () => {
  test('a subscriber gets the sample recipes, each with an id, shortly after subscribing', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    assert.equal(recipes.seen.length, 0, 'never called synchronously, like a real snapshot listener');
    await settled();
    assert.equal(recipes.seen.length, 1);
    assert.equal(recipes.last.length, demo.recipes.length);
    assert.deepEqual(recipes.last.map((r) => r.id).sort(), demo.recipes.map((r) => r.id).sort());
    for (const r of recipes.last) assert.equal(typeof r.title, 'string');
  });

  test('a snapshot is a copy: changing it does not change the store', async () => {
    const store = await createStore();
    const first = watchRecipes(store);
    await settled();
    first.last[0].title = 'Scribbled on';
    first.last[0].ingredients.push('scribble');
    first.last.length = 1;
    const second = watchRecipes(store);
    await settled();
    assert.equal(second.last.length, demo.recipes.length);
    assert.equal(second.last.some((r) => r.title === 'Scribbled on'), false);
    assert.equal(second.last.some((r) => (r.ingredients || []).includes('scribble')), false);
  });

  test('saving without an id creates a recipe, returns its new id, and tells subscribers', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    await settled();
    const id = await store.saveRecipe(NEW_RECIPE);
    assert.equal(typeof id, 'string');
    assert.ok(id.length > 0);
    assert.equal(demo.recipes.some((r) => r.id === id), false, 'the id is new');
    assert.equal(recipes.seen.length, 2);
    assert.equal(recipes.last.length, demo.recipes.length + 1);
    const saved = byId(recipes.last, id);
    assert.deepEqual({ ...saved, createdAt: undefined, updatedAt: undefined },
      { ...NEW_RECIPE, id, origin: 'app', legacy: null, createdAt: undefined, updatedAt: undefined });
    assert.ok(saved.createdAt, 'createdAt is set by the store');
    assert.ok(saved.updatedAt, 'updatedAt is set by the store');
  });

  test('two new recipes get different ids', async () => {
    const store = await createStore();
    const a = await store.saveRecipe({ ...NEW_RECIPE, title: 'First' });
    const b = await store.saveRecipe({ ...NEW_RECIPE, title: 'Second' });
    assert.notEqual(a, b);
  });

  test('a new recipe keeps the origin and legacy it is given', async () => {
    const store = await createStore();
    const id = await store.saveRecipe({ ...NEW_RECIPE, origin: 'import', legacy: { ref: 'card-7' } });
    const recipes = watchRecipes(store);
    await settled();
    assert.equal(byId(recipes.last, id).origin, 'import');
    assert.deepEqual(byId(recipes.last, id).legacy, { ref: 'card-7' });
  });

  test('timestamps supplied by the caller are ignored', async () => {
    const store = await createStore();
    const id = await store.saveRecipe({ ...NEW_RECIPE, createdAt: 'yesterday', updatedAt: 'yesterday' });
    const recipes = watchRecipes(store);
    await settled();
    assert.equal(byId(recipes.last, id).createdAt, new Date(NOW).toISOString());
    assert.equal(byId(recipes.last, id).updatedAt, new Date(NOW).toISOString());
  });

  test('saving with an id updates that recipe in place and returns the same id', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    await settled();
    const returned = await store.saveRecipe({ id: 'demo-taco-night', title: 'Taco night, improved', tags: ['Dinner', 'Favorite'], minutes: 30 });
    assert.equal(returned, 'demo-taco-night');
    assert.equal(recipes.last.length, demo.recipes.length, 'no recipe was added');
    const saved = byId(recipes.last, 'demo-taco-night');
    assert.equal(saved.title, 'Taco night, improved');
    assert.deepEqual(saved.tags, ['Dinner', 'Favorite']);
    assert.equal(saved.minutes, 30);
  });

  test('an update leaves the fields it does not mention alone', async () => {
    const store = await createStore();
    await store.saveRecipe({ id: 'demo-three-bean-chili', notes: 'Now with a note.' });
    const recipes = watchRecipes(store);
    await settled();
    const { createdAt, updatedAt, ...saved } = byId(recipes.last, 'demo-three-bean-chili');
    assert.deepEqual(saved, { ...demo.recipes.find((r) => r.id === 'demo-three-bean-chili'), notes: 'Now with a note.' });
  });

  test('an update cannot change origin or legacy: they belong to the import', async () => {
    const store = await createStore();
    const id = await store.saveRecipe({ ...NEW_RECIPE, origin: 'import', legacy: { ref: 'card-7' } });
    await store.saveRecipe({ id, title: 'Renamed', origin: 'app', legacy: null });
    const recipes = watchRecipes(store);
    await settled();
    const saved = byId(recipes.last, id);
    assert.equal(saved.title, 'Renamed');
    assert.equal(saved.origin, 'import');
    assert.deepEqual(saved.legacy, { ref: 'card-7' });
  });

  test('an update moves updatedAt forward and keeps createdAt', async (t) => {
    const store = await createStore();
    const id = await store.saveRecipe(NEW_RECIPE);
    t.mock.timers.setTime(NOW + 60000);
    await store.saveRecipe({ id, title: 'Edited a minute later', createdAt: 'ignored' });
    const recipes = watchRecipes(store);
    await settled();
    assert.equal(byId(recipes.last, id).createdAt, new Date(NOW).toISOString());
    assert.equal(byId(recipes.last, id).updatedAt, new Date(NOW + 60000).toISOString());
  });

  test('updating a recipe that does not exist fails and changes nothing', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    await settled();
    await assert.rejects(store.saveRecipe({ id: 'no-such-recipe', title: 'Ghost' }), /no longer exists/);
    assert.equal(recipes.seen.length, 1, 'no snapshot for a failed write');
    assert.equal(recipes.last.length, demo.recipes.length);
  });

  test('the recipe passed to saveRecipe is not kept by reference', async () => {
    const store = await createStore();
    const mine = { ...NEW_RECIPE, ingredients: ['1 egg'] };
    const id = await store.saveRecipe(mine);
    mine.title = 'Changed after saving';
    mine.ingredients.push('changed after saving');
    const recipes = watchRecipes(store);
    await settled();
    assert.equal(byId(recipes.last, id).title, 'Test flatbread');
    assert.deepEqual(byId(recipes.last, id).ingredients, ['1 egg']);
  });

  test('deleting removes the recipe and tells subscribers', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    await settled();
    await store.deleteRecipe('demo-overnight-oats');
    assert.equal(recipes.seen.length, 2);
    assert.equal(recipes.last.length, demo.recipes.length - 1);
    assert.equal(byId(recipes.last, 'demo-overnight-oats'), undefined);
  });

  test('deleting a recipe that is already gone is not an error', async () => {
    const store = await createStore();
    await store.deleteRecipe('demo-overnight-oats');
    await assert.doesNotReject(store.deleteRecipe('demo-overnight-oats'));
    await assert.doesNotReject(store.deleteRecipe('never-existed'));
  });

  test('every subscriber hears about every change', async () => {
    const store = await createStore();
    const [one, two] = [watchRecipes(store), watchRecipes(store)];
    await settled();
    await store.saveRecipe(NEW_RECIPE);
    await store.deleteRecipe('demo-taco-night');
    assert.equal(one.seen.length, 3);
    assert.equal(two.seen.length, 3);
    assert.deepEqual(one.last, two.last);
  });

  test('unsubscribing stops the callbacks, and the other subscribers carry on', async () => {
    const store = await createStore();
    const [stopped, kept] = [watchRecipes(store), watchRecipes(store)];
    await settled();
    stopped.stop();
    await store.saveRecipe(NEW_RECIPE);
    await store.deleteRecipe('demo-taco-night');
    await settled();
    assert.equal(stopped.seen.length, 1);
    assert.equal(kept.seen.length, 3);
  });

  test('unsubscribing before the first snapshot means no callback at all', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    recipes.stop();
    await settled();
    await store.saveRecipe(NEW_RECIPE);
    assert.equal(recipes.seen.length, 0);
  });

  test('unsubscribing twice is harmless', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    recipes.stop();
    assert.doesNotThrow(() => recipes.stop());
  });
});

describe('demo store: weeks', () => {
  test('the sample week is filed under the current week', async () => {
    const store = await createStore();
    assert.equal(weekIdOf(), THIS_WEEK);
    const week = watchWeek(store, THIS_WEEK);
    assert.equal(week.seen.length, 0, 'never called synchronously');
    await settled();
    assert.equal(week.seen.length, 1);
    const { updatedAt, ...data } = week.last;
    assert.deepEqual(data, JSON.parse(JSON.stringify(demo.week)));
    assert.equal(data.days.length, 7);
  });

  test('a week nobody has saved comes back as null', async () => {
    const store = await createStore();
    const next = watchWeek(store, shiftDay(THIS_WEEK, 7));
    await settled();
    assert.deepEqual(next.seen, [null]);
  });

  test('saving a week tells the subscribers of that week only', async () => {
    const store = await createStore();
    const nextId = shiftDay(THIS_WEEK, 7);
    const [current, next] = [watchWeek(store, THIS_WEEK), watchWeek(store, nextId)];
    await settled();
    const data = { days: [{ dinner: { recipeId: null, text: 'Soup' }, sides: [] }], also: ['Bread'], lunch: { categories: [], picks: {} } };
    await store.saveWeek(nextId, data);
    assert.equal(current.seen.length, 1);
    assert.equal(next.seen.length, 2);
    const { updatedAt, ...saved } = next.last;
    assert.deepEqual(saved, data);
    assert.equal(updatedAt, new Date(NOW).toISOString());
  });

  test('saving replaces the whole week, so cleared lunch picks really go away', async () => {
    const store = await createStore();
    const week = watchWeek(store, THIS_WEEK);
    await settled();
    assert.deepEqual(week.last.lunch.picks, { 0: { Carb: 'Tortilla wrap', Fruit: 'Orange wedges' } });
    const { updatedAt, ...current } = week.last;
    await store.saveWeek(THIS_WEEK, { ...current, also: undefined, lunch: { ...current.lunch, picks: {} } });
    assert.deepEqual(week.last.lunch.picks, {});
    assert.equal('also' in week.last, false, 'fields left out of the save are gone');
    assert.equal(week.last.days.length, 7);
  });

  test('a week snapshot is a copy: changing it does not change the store', async () => {
    const store = await createStore();
    const first = watchWeek(store, THIS_WEEK);
    await settled();
    first.last.days[0].dinner.text = 'Scribbled on';
    first.last.also.push('scribble');
    const second = watchWeek(store, THIS_WEEK);
    await settled();
    assert.equal(second.last.days[0].dinner.text, demo.week.days[0].dinner.text);
    assert.deepEqual(second.last.also, demo.week.also);
  });

  test('the week passed to saveWeek is not kept by reference', async () => {
    const store = await createStore();
    const data = { days: [], also: ['Bread'], lunch: { categories: [], picks: {} } };
    await store.saveWeek('2026-06-01', data);
    data.also.push('changed after saving');
    const week = watchWeek(store, '2026-06-01');
    await settled();
    assert.deepEqual(week.last.also, ['Bread']);
  });

  test('unsubscribing from a week stops its callbacks, and other subscribers carry on', async () => {
    const store = await createStore();
    const [stopped, kept] = [watchWeek(store, THIS_WEEK), watchWeek(store, THIS_WEEK)];
    await settled();
    stopped.stop();
    await store.saveWeek(THIS_WEEK, { days: [], also: [], lunch: { categories: [], picks: {} } });
    assert.equal(stopped.seen.length, 1);
    assert.equal(kept.seen.length, 2);
  });

  test('unsubscribing from a week before its first snapshot means no callback at all', async () => {
    const store = await createStore();
    const week = watchWeek(store, THIS_WEEK);
    week.stop();
    await settled();
    await store.saveWeek(THIS_WEEK, { days: [], also: [], lunch: { categories: [], picks: {} } });
    assert.equal(week.seen.length, 0);
  });

  test('latestWeekBefore returns the most recent earlier week', async () => {
    const store = await createStore();
    const blank = (mark) => ({ days: [], also: [mark], lunch: { categories: [], picks: {} } });
    await store.saveWeek('2026-04-06', blank('early April'));
    await store.saveWeek('2026-04-27', blank('late April'));
    await store.saveWeek('2026-06-01', blank('June'));
    assert.deepEqual((await store.latestWeekBefore('2026-05-04')).also, ['late April']);
    assert.deepEqual((await store.latestWeekBefore('2026-04-27')).also, ['early April'], 'strictly earlier: a week is not before itself');
    assert.deepEqual((await store.latestWeekBefore('2026-05-18')).also, demo.week.also, 'the sample week sits between April and June');
    assert.deepEqual((await store.latestWeekBefore('2026-06-08')).also, ['June']);
  });

  test('latestWeekBefore returns null when there is no earlier week', async () => {
    const store = await createStore();
    assert.equal(await store.latestWeekBefore(THIS_WEEK), null);
    assert.equal(await store.latestWeekBefore('2020-01-06'), null);
  });

  test('latestWeekBefore hands back a copy with the lunch groups the menu copies forward', async () => {
    const store = await createStore();
    const previous = await store.latestWeekBefore(shiftDay(THIS_WEEK, 7));
    assert.deepEqual(previous.lunch.categories, demo.lunchCategories());
    previous.lunch.categories.length = 0;
    assert.equal((await store.latestWeekBefore(shiftDay(THIS_WEEK, 7))).lunch.categories.length, 4);
  });
});

describe('demo store: photos', () => {
  const ID = demo.recipes[0].id;
  const PHOTO = { data: 'QUJD', type: 'image/jpeg', w: 1600, h: 1200, thumb: 'data:image/jpeg;base64,QUJD' };

  test('no recipe starts with a photo', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    await settled();
    assert.equal(recipes.last.some((r) => r.photo), false);
    assert.equal(await store.getPhoto(ID), null);
  });

  test('saving a photo stores it and puts a summary, not the photo, on the recipe', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    await settled();
    const meta = await store.savePhoto(ID, PHOTO);
    assert.deepEqual(meta, { w: 1600, h: 1200, v: NOW, thumb: PHOTO.thumb });
    assert.deepEqual(byId(recipes.last, ID).photo, meta);
    assert.equal('data' in byId(recipes.last, ID).photo, false);
    assert.deepEqual(await store.getPhoto(ID), { data: 'QUJD', type: 'image/jpeg', w: 1600, h: 1200 });
    assert.equal(byId(recipes.last, ID).title, demo.recipes[0].title, 'the rest of the recipe is untouched');
  });

  test('a credit is kept when there is one', async () => {
    const store = await createStore();
    const meta = await store.savePhoto(ID, { ...PHOTO, credit: 'A cookbook' });
    assert.equal(meta.credit, 'A cookbook');
  });

  test('editing the recipe afterwards keeps its photo', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    const meta = await store.savePhoto(ID, PHOTO);
    await store.saveRecipe({ id: ID, title: 'Renamed' });
    assert.equal(byId(recipes.last, ID).title, 'Renamed');
    assert.deepEqual(byId(recipes.last, ID).photo, meta);
  });

  test('a new photo replaces the old one', async () => {
    const store = await createStore();
    await store.savePhoto(ID, PHOTO);
    await store.savePhoto(ID, { ...PHOTO, data: 'WFla', w: 800, h: 600 });
    assert.deepEqual(await store.getPhoto(ID), { data: 'WFla', type: 'image/jpeg', w: 800, h: 600 });
  });

  test('removing a photo clears both the photo and the summary', async () => {
    const store = await createStore();
    const recipes = watchRecipes(store);
    await store.savePhoto(ID, PHOTO);
    await store.deletePhoto(ID);
    assert.equal(await store.getPhoto(ID), null);
    assert.equal(byId(recipes.last, ID).photo, null);
  });

  test('deleting a recipe takes its photo with it', async () => {
    const store = await createStore();
    await store.savePhoto(ID, PHOTO);
    await store.deleteRecipe(ID);
    assert.equal(await store.getPhoto(ID), null);
  });

  test('a photo cannot be saved to, or removed from, a recipe that is gone', async () => {
    const store = await createStore();
    await assert.rejects(store.savePhoto('no-such-recipe', PHOTO), /no longer exists/);
    await assert.rejects(store.deletePhoto('no-such-recipe'), /no longer exists/);
    assert.equal(await store.getPhoto('no-such-recipe'), null);
  });

  test('what getPhoto returns is a copy', async () => {
    const store = await createStore();
    await store.savePhoto(ID, PHOTO);
    (await store.getPhoto(ID)).data = 'changed';
    assert.equal((await store.getPhoto(ID)).data, 'QUJD');
  });
});

describe('demo store: write errors', () => {
  test('onError accepts a listener and returns a way to remove it', async () => {
    const store = await createStore();
    const off = store.onError(() => assert.fail('the demo store has no late write failures'));
    assert.equal(typeof off, 'function');
    await store.saveRecipe(NEW_RECIPE);
    assert.doesNotThrow(off);
  });
});
