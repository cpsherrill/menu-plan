/* Menu Plan: the meals of one day on the weekly menu. Pure functions, no page access.

   A day is { dinner, sides, breakfast, lunch }. Dinner is one main dish followed by its
   sides; breakfast and lunch are plain lists. An item is { recipeId, text }. */

export const MEALS = ['breakfast', 'lunch', 'dinner'];
export const MEAL_NAMES = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

const EMPTY = () => ({ recipeId: null, text: '' });

export const isFilled = (x) => !!x && typeof x === 'object' && (!!x.recipeId || !!x.text);

/* Two items are the same thing when they link the same recipe, or say the same words. */
const keyOf = (x) => (x.recipeId ? 'id:' + x.recipeId : 'text:' + String(x.text).trim().toLowerCase());
export const sameItem = (a, b) => isFilled(a) && isFilled(b) && keyOf(a) === keyOf(b);

const listOf = (v) => (Array.isArray(v) ? v.filter(isFilled) : []);

/* Everything planned for one meal, in the order it is shown. For dinner that is the
   main dish, then the sides. */
export function mealItems(day, meal) {
  if (!day || !MEALS.includes(meal)) return [];
  if (meal === 'dinner') return [day.dinner, ...listOf(day.sides)].filter(isFilled);
  return listOf(day[meal]);
}

/* Adds an item to a meal. The first thing added to dinner is the main dish, the rest
   are sides. With `side`, it is never the main dish, even when dinner is empty.
   Returns false, changing nothing, when it is already there. */
export function addToMeal(day, meal, item, { side = false } = {}) {
  if (!day || !MEALS.includes(meal) || !isFilled(item)) return false;
  if (mealItems(day, meal).some((x) => sameItem(x, item))) return false;
  const copy = { recipeId: item.recipeId || null, text: item.text || '' };
  if (meal !== 'dinner') day[meal] = [...listOf(day[meal]), copy];
  else if (!side && !isFilled(day.dinner)) day.dinner = copy;
  else day.sides = [...listOf(day.sides), copy];
  return true;
}

/* Takes an item out of a meal and returns it, or null when it is not there.
   When the main dish goes, the first side becomes the main dish. */
export function removeFromMeal(day, meal, item) {
  if (!day || !MEALS.includes(meal)) return null;
  const found = mealItems(day, meal).find((x) => sameItem(x, item));
  if (!found) return null;
  if (meal !== 'dinner') {
    day[meal] = listOf(day[meal]).filter((x) => !sameItem(x, item));
  } else if (sameItem(day.dinner, item)) {
    const sides = listOf(day.sides);
    day.dinner = sides[0] || EMPTY();
    day.sides = sides.slice(1);
  } else {
    day.sides = listOf(day.sides).filter((x) => !sameItem(x, item));
  }
  return found;
}

/* Moves an item between days or meals. `from` and `to` are { day, meal }, with day an
   index into `days`. Returns false, changing nothing, when there is nothing to move.
   A main dish moved to another day's dinner takes its sides along and trades places
   with whatever dinner was there, so two days can be swapped in one move. Anything
   else moves alone and joins the end of the meal it lands in, as addToMeal would. */
export function moveItem(days, from, to, item, { side = false } = {}) {
  if (!Array.isArray(days) || !from || !to) return false;
  const source = days[from.day];
  const target = days[to.day];
  if (!source || !target || !MEALS.includes(from.meal) || !MEALS.includes(to.meal)) return false;
  if (from.day === to.day && from.meal === to.meal) return false;
  if (from.meal === 'dinner' && to.meal === 'dinner' && sameItem(source.dinner, item)) {
    const dinner = source.dinner;
    const sides = listOf(source.sides);
    source.dinner = isFilled(target.dinner) ? target.dinner : EMPTY();
    source.sides = listOf(target.sides);
    target.dinner = dinner;
    target.sides = sides;
    return true;
  }
  const moved = removeFromMeal(source, from.meal, item);
  if (!moved) return false;
  addToMeal(target, to.meal, moved, { side }); /* already there: the two become one */
  return true;
}
