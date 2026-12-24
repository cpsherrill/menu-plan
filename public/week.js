/* Menu Plan: the meals of one day on the weekly menu. Pure functions, no page access.

   A day is { breakfast, lunch, dinner }, and each meal is a plain list of items. An item
   is { recipeId, text }: some come from recipes, some do not, and none outranks another. */

export const MEALS = ['breakfast', 'lunch', 'dinner'];
export const MEAL_NAMES = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

export const isFilled = (x) => !!x && typeof x === 'object' && (!!x.recipeId || !!x.text);

/* Two items are the same thing when they link the same recipe, or say the same words. */
const keyOf = (x) => (x.recipeId ? 'id:' + x.recipeId : 'text:' + String(x.text).trim().toLowerCase());
export const sameItem = (a, b) => isFilled(a) && isFilled(b) && keyOf(a) === keyOf(b);

const listOf = (v) => (Array.isArray(v) ? v.filter(isFilled) : []);

/* Everything planned for one meal, in the order it is shown. */
export function mealItems(day, meal) {
  return day && MEALS.includes(meal) ? listOf(day[meal]) : [];
}

/* Adds an item to the end of a meal. Returns false, changing nothing, when it is already there. */
export function addToMeal(day, meal, item) {
  if (!day || !MEALS.includes(meal) || !isFilled(item)) return false;
  const items = mealItems(day, meal);
  if (items.some((x) => sameItem(x, item))) return false;
  day[meal] = [...items, { recipeId: item.recipeId || null, text: item.text || '' }];
  return true;
}

/* Takes an item out of a meal and returns it, or null when it is not there. */
export function removeFromMeal(day, meal, item) {
  const items = mealItems(day, meal);
  const found = items.find((x) => sameItem(x, item));
  if (!found) return null;
  day[meal] = items.filter((x) => x !== found);
  return found;
}

/* Moves one item between days or meals, to the end of the meal it lands in. `from` and
   `to` are { day, meal }, with day an index into `days`. Returns false, changing nothing,
   when there is nothing to move. */
export function moveItem(days, from, to, item) {
  if (!Array.isArray(days) || !from || !to) return false;
  const source = days[from.day];
  const target = days[to.day];
  if (!source || !target || !MEALS.includes(from.meal) || !MEALS.includes(to.meal)) return false;
  if (from.day === to.day && from.meal === to.meal) return false;
  const moved = removeFromMeal(source, from.meal, item);
  if (!moved) return false;
  addToMeal(target, to.meal, moved); /* already there: the two become one */
  return true;
}

/* A saved day keeps its first dinner item in `dinner` and the rest in `sides`. That is only
   how it is stored: weeks saved earlier look like that, and so does what a copy of the app
   still open from before expects to read. */
export function dayFromStored(x) {
  const d = x && typeof x === 'object' ? x : {};
  const many = (v) => (Array.isArray(v) ? v : []);
  return { dinner: [d.dinner, ...many(d.sides)], breakfast: many(d.breakfast), lunch: many(d.lunch) };
}
export function dayToStored(day) {
  const [first, ...rest] = mealItems(day, 'dinner');
  return {
    dinner: first || { recipeId: null, text: '' },
    sides: rest,
    breakfast: mealItems(day, 'breakfast'),
    lunch: mealItems(day, 'lunch'),
  };
}
