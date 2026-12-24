/* week.js: the meals of one day, and moving things between days. */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MEALS, MEAL_NAMES, isFilled, sameItem, mealItems, addToMeal, removeFromMeal, moveItem, dayFromStored, dayToStored } from '../../public/week.js';

const recipe = (id, text = id) => ({ recipeId: id, text });
const words = (text) => ({ recipeId: null, text });
const none = () => ({ recipeId: null, text: '' });
const emptyDay = () => ({ dinner: [], breakfast: [], lunch: [] });
const emptyWeek = () => Array.from({ length: 7 }, emptyDay);
const names = (day, meal) => mealItems(day, meal).map((x) => x.text);

test('there are three meals, in the order of the day, each with a name', () => {
  assert.deepEqual(MEALS, ['breakfast', 'lunch', 'dinner']);
  assert.deepEqual(MEALS.map((m) => MEAL_NAMES[m]), ['Breakfast', 'Lunch', 'Dinner']);
});

describe('isFilled and sameItem', () => {
  test('an item is filled when it names a recipe or has words', () => {
    assert.equal(isFilled(recipe('a')), true);
    assert.equal(isFilled(words('Pizza out')), true);
    assert.equal(isFilled({ recipeId: 'a', text: '' }), true);
    for (const empty of [none(), null, undefined, 'Pizza', 3, {}]) assert.equal(isFilled(empty), false);
  });

  test('two items are the same when they link the same recipe, whatever the words', () => {
    assert.equal(sameItem(recipe('a', 'Chili'), recipe('a', 'Three bean chili')), true);
    assert.equal(sameItem(recipe('a'), recipe('b')), false);
  });

  test('plain words match without regard to case or outer spaces', () => {
    assert.equal(sameItem(words('Pizza out'), words('  pizza OUT ')), true);
    assert.equal(sameItem(words('Pizza out'), words('Pizza in')), false);
  });

  test('a recipe and plain words are never the same, and nothing equals an empty item', () => {
    assert.equal(sameItem(recipe('a', 'Chili'), words('Chili')), false);
    assert.equal(sameItem(none(), none()), false);
    assert.equal(sameItem(recipe('a'), null), false);
  });
});

describe('mealItems', () => {
  test('meals are plain lists, and empty entries are skipped', () => {
    const day = { ...emptyDay(), breakfast: [recipe('oats'), none(), null], lunch: [words('Soup')], dinner: [recipe('chili'), none(), words('Rice')] };
    assert.deepEqual(names(day, 'dinner'), ['chili', 'Rice']);
    assert.deepEqual(names(day, 'breakfast'), ['oats']);
    assert.deepEqual(names(day, 'lunch'), ['Soup']);
  });

  test('an unknown meal or a missing day has nothing', () => {
    assert.deepEqual(mealItems(emptyDay(), 'snack'), []);
    assert.deepEqual(mealItems(null, 'dinner'), []);
  });
});

describe('addToMeal', () => {
  test('every meal collects what is added, in order', () => {
    const day = emptyDay();
    addToMeal(day, 'breakfast', recipe('oats'));
    addToMeal(day, 'breakfast', words('Toast'));
    addToMeal(day, 'lunch', recipe('soup'));
    assert.deepEqual(names(day, 'breakfast'), ['oats', 'Toast']);
    assert.deepEqual(names(day, 'lunch'), ['soup']);
    addToMeal(day, 'dinner', words('Pears'));
    addToMeal(day, 'dinner', recipe('chili'));
    assert.deepEqual(names(day, 'dinner'), ['Pears', 'chili']);
  });

  test('works on a day saved before breakfast and lunch existed', () => {
    const old = { dinner: [] };
    assert.equal(addToMeal(old, 'lunch', recipe('soup')), true);
    assert.deepEqual(old.lunch, [recipe('soup')]);
  });

  test('something already in the meal is not added twice', () => {
    const day = { ...emptyDay(), dinner: [recipe('chili'), words('Rice')] };
    assert.equal(addToMeal(day, 'dinner', recipe('chili', 'another name')), false);
    assert.equal(addToMeal(day, 'dinner', words('rice')), false);
    assert.deepEqual(names(day, 'dinner'), ['chili', 'Rice']);
  });

  test('the same recipe may be in two different meals', () => {
    const day = emptyDay();
    assert.equal(addToMeal(day, 'lunch', recipe('soup')), true);
    assert.equal(addToMeal(day, 'dinner', recipe('soup')), true);
  });

  test('stores a copy, so later changes to the original do not leak in', () => {
    const day = emptyDay();
    const item = recipe('chili');
    addToMeal(day, 'dinner', item);
    item.text = 'changed';
    assert.equal(day.dinner[0].text, 'chili');
  });

  test('refuses empty items and unknown meals, changing nothing', () => {
    const day = emptyDay();
    assert.equal(addToMeal(day, 'dinner', none()), false);
    assert.equal(addToMeal(day, 'snack', recipe('chips')), false);
    assert.equal(addToMeal(null, 'dinner', recipe('chili')), false);
    assert.deepEqual(day, emptyDay());
  });
});

describe('removeFromMeal', () => {
  test('taking out one thing leaves the others as they were', () => {
    const day = { ...emptyDay(), dinner: [recipe('chili'), words('Rice'), recipe('bread')] };
    assert.deepEqual(removeFromMeal(day, 'dinner', words('rice')), words('Rice'));
    assert.deepEqual(names(day, 'dinner'), ['chili', 'bread']);
    removeFromMeal(day, 'dinner', recipe('chili'));
    assert.deepEqual(names(day, 'dinner'), ['bread']);
    removeFromMeal(day, 'dinner', recipe('bread'));
    assert.deepEqual(day.dinner, []);
  });

  test('takes from breakfast and lunch', () => {
    const day = { ...emptyDay(), breakfast: [recipe('oats'), words('Toast')] };
    assert.deepEqual(removeFromMeal(day, 'breakfast', recipe('oats')), recipe('oats'));
    assert.deepEqual(names(day, 'breakfast'), ['Toast']);
  });

  test('returns null and changes nothing when the item is not there', () => {
    const day = { ...emptyDay(), dinner: [recipe('chili')] };
    assert.equal(removeFromMeal(day, 'dinner', recipe('soup')), null);
    assert.equal(removeFromMeal(day, 'lunch', recipe('chili')), null);
    assert.equal(removeFromMeal(day, 'snack', recipe('chili')), null);
    assert.deepEqual(names(day, 'dinner'), ['chili']);
  });
});

describe('moveItem', () => {
  const dinnerOn = (day) => ({ day, meal: 'dinner' });

  test('one thing moves alone, and joins what is already there', () => {
    const days = emptyWeek();
    days[1].dinner = [recipe('tacos'), words('Rice')];
    days[4].dinner = [words('Pizza out')];
    days[4].lunch = [words('Soup')];
    assert.equal(moveItem(days, dinnerOn(1), dinnerOn(4), recipe('tacos')), true);
    assert.deepEqual(names(days[1], 'dinner'), ['Rice']);
    assert.deepEqual(names(days[4], 'dinner'), ['Pizza out', 'tacos']);
    assert.deepEqual(names(days[4], 'lunch'), ['Soup']);
  });

  test('breakfast and lunch items move alone and keep their meal', () => {
    const days = emptyWeek();
    days[5].breakfast = [recipe('oats'), words('Toast')];
    days[6].breakfast = [words('Pancakes')];
    moveItem(days, { day: 5, meal: 'breakfast' }, { day: 6, meal: 'breakfast' }, recipe('oats'));
    assert.deepEqual(names(days[5], 'breakfast'), ['Toast']);
    assert.deepEqual(names(days[6], 'breakfast'), ['Pancakes', 'oats']);
    assert.deepEqual(names(days[6], 'dinner'), []);
  });

  test('an item can change meal, on the same day or another', () => {
    const days = emptyWeek();
    days[0].lunch = [recipe('soup')];
    assert.equal(moveItem(days, { day: 0, meal: 'lunch' }, { day: 0, meal: 'dinner' }, recipe('soup')), true);
    assert.deepEqual(days[0].dinner, [recipe('soup')]);
    assert.deepEqual(days[0].lunch, []);
    moveItem(days, { day: 0, meal: 'dinner' }, { day: 3, meal: 'breakfast' }, recipe('soup'));
    assert.deepEqual(names(days[3], 'breakfast'), ['soup']);
    assert.deepEqual(names(days[0], 'dinner'), []);
  });

  test('moving onto a meal that already has the same thing leaves one, not two', () => {
    const days = emptyWeek();
    days[0].lunch = [recipe('soup')];
    days[1].lunch = [recipe('soup'), words('Bread')];
    assert.equal(moveItem(days, { day: 0, meal: 'lunch' }, { day: 1, meal: 'lunch' }, recipe('soup')), true);
    assert.deepEqual(names(days[0], 'lunch'), []);
    assert.deepEqual(names(days[1], 'lunch'), ['soup', 'Bread']);
  });

  test('nothing changes when the move goes nowhere or the item is gone', () => {
    const days = emptyWeek();
    days[1] = { ...emptyDay(), dinner: [recipe('tacos'), words('Rice')] };
    const before = structuredClone(days);
    assert.equal(moveItem(days, dinnerOn(1), dinnerOn(1), recipe('tacos')), false);
    assert.equal(moveItem(days, dinnerOn(1), dinnerOn(4), recipe('soup')), false);
    assert.equal(moveItem(days, dinnerOn(1), dinnerOn(9), recipe('tacos')), false);
    assert.equal(moveItem(days, dinnerOn(1), { day: 4, meal: 'snack' }, recipe('tacos')), false);
    assert.equal(moveItem(null, dinnerOn(1), dinnerOn(4), recipe('tacos')), false);
    assert.deepEqual(days, before);
  });

  test('a week of moves never loses or duplicates anything', () => {
    const days = emptyWeek();
    const all = ['a', 'b', 'c', 'd', 'e', 'f'];
    all.forEach((id, i) => addToMeal(days[i % 3], MEALS[i % 3], recipe(id)));
    let seed = 7;
    const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let step = 0; step < 500; step += 1) {
      const from = { day: next(7), meal: MEALS[next(3)] };
      const items = mealItems(days[from.day], from.meal);
      if (!items.length) continue;
      moveItem(days, from, { day: next(7), meal: MEALS[next(3)] }, items[next(items.length)]);
      const now = days.flatMap((d) => MEALS.flatMap((m) => mealItems(d, m).map((x) => x.recipeId))).sort();
      assert.deepEqual(now, all);
    }
  });
});

describe('how a day is stored', () => {
  test('the first dinner item goes in dinner and the rest in sides, and comes back the same', () => {
    const day = { dinner: [words('Pears'), recipe('chili'), words('Rice')], breakfast: [recipe('oats')], lunch: [] };
    const stored = dayToStored(day);
    assert.deepEqual(stored, { dinner: words('Pears'), sides: [recipe('chili'), words('Rice')], breakfast: [recipe('oats')], lunch: [] });
    assert.deepEqual(dayFromStored(stored), day);
  });

  test('an empty day keeps the stored shape', () => {
    assert.deepEqual(dayToStored(emptyDay()), { dinner: none(), sides: [], breakfast: [], lunch: [] });
  });

  test('a day saved before breakfast and lunch existed, or with no dinner but sides, still reads', () => {
    assert.deepEqual(dayFromStored({ dinner: recipe('chili'), sides: [] }), { dinner: [recipe('chili')], breakfast: [], lunch: [] });
    assert.deepEqual(names(dayFromStored({ dinner: none(), sides: [words('Rice')] }), 'dinner'), ['Rice']);
    for (const bad of [null, undefined, 'x', {}]) assert.deepEqual(names(dayFromStored(bad), 'dinner'), []);
  });
});
