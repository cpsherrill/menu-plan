/* Putting recipes on the menu: the plus on a recipe that picks a day and a meal,
   breakfast and lunch on a day, and dragging things from day to day. */

import { test, expect, DAYS, NEXT_WEEK } from './fixtures.js';

test.describe('the plus on a recipe', () => {
  test('every recipe card has one, and it opens the picker instead of the recipe', async ({ app, page }) => {
    await app.open('#/all');
    await expect(page.getByRole('button', { name: /^Add .+ to the menu$/ })).toHaveCount(14);

    await app.addButton('Tomato basil soup').click();
    await expect(app.adder).toBeVisible();
    await expect(app.adder).toContainText('Tomato basil soup');
    await expect(page).toHaveURL(/#\/all$/);
  });

  test('the picker starts on this week and dinner, with the cursor on today', async ({ app }) => {
    await app.open('#/all');
    await app.addButton('Tomato basil soup').click();
    await expect(app.adder.getByRole('radio', { name: 'This week' })).toBeChecked();
    await expect(app.adder.getByRole('radio', { name: 'Dinner' })).toBeChecked();
    await expect(app.adder.getByRole('radio')).toHaveCount(5);
    await expect(app.adder.getByRole('list', { name: 'Day' }).getByRole('button')).toHaveCount(7);
    await expect(app.adderDay('Wednesday')).toBeFocused();
    await expect(app.adderDay('Wednesday')).toHaveAccessibleName('Wednesday, May 13, today: Three bean chili, Jalape\u00f1o cornbread');
  });

  test('each day shows what is already planned for the chosen meal', async ({ app }) => {
    await app.open('#/all');
    await app.addButton('Tomato basil soup').click();
    await expect(app.adderDay('Monday')).toHaveAccessibleName('Monday, May 11: Weeknight veggie stir-fry');
    await expect(app.adderDay('Friday')).toHaveAccessibleName('Friday, May 15: Pizza out');

    await app.adder.getByRole('radio', { name: 'Breakfast' }).check();
    for (const day of DAYS) await expect(app.adderDay(day)).toContainText('Nothing yet');
    await expect(app.adder.getByRole('radio', { name: 'Breakfast' })).toBeFocused();
  });

  test('picking a day with no dinner makes the recipe that dinner', async ({ app, page }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: '' });
    await app.go('#/all');
    await app.addToMenu('Tomato basil soup', 'Friday');
    await expect(app.toast).toHaveText('Added to Friday dinner');
    await expect(app.status).toHaveText('Added to Friday dinner');
    await expect(app.addButton('Tomato basil soup')).toBeFocused();

    await app.navLink('Menu').click();
    await expect(app.day('Friday')).toContainText('Friday, May 15: Tomato basil soup');
    await expect(app.day('Friday').getByRole('link', { name: 'Tomato basil soup' })).toHaveAttribute('href', '#/recipe/demo-tomato-basil-soup');
    await expect(app.day('Friday').locator('.day-meta')).toContainText('40 min');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("This week's menu");
  });

  test('picking a day that has a dinner adds the recipe alongside it', async ({ app }) => {
    await app.open('#/all');
    await app.addToMenu('Garlic green beans', 'Friday');
    await app.go('#/menu');
    await expect(app.day('Friday')).toContainText('Friday, May 15: Pizza out');
    await expect(app.day('Friday')).toContainText('Garlic green beans');
    await expect(app.day('Friday').getByRole('link')).toHaveText(['Garlic green beans']);
  });

  test('breakfast and lunch each get their own line on the day', async ({ app }) => {
    await app.open('#/all');
    await app.addToMenu('Overnight oats', 'Saturday', { meal: 'Breakfast' });
    await expect(app.toast).toHaveText('Added to Saturday breakfast');
    await app.addToMenu('Tomato basil soup', 'Saturday', { meal: 'Lunch' });
    await expect(app.toast).toHaveText('Added to Saturday lunch');
    await app.addToMenu('Cucumber tomato salad', 'Saturday', { meal: 'Lunch' });

    await app.go('#/menu');
    const saturday = app.day('Saturday');
    await expect(saturday.locator('.meal')).toHaveText(['BreakfastOvernight oats', 'LunchTomato basil soup, Cucumber tomato salad']);
    await expect(saturday).toContainText('Saturday, May 16: Lemon herb roast chicken');
    await expect(saturday.getByRole('link', { name: 'Overnight oats' })).toHaveAttribute('href', '#/recipe/demo-overnight-oats');
  });

  test('the meal goes back to dinner the next time the picker opens', async ({ app }) => {
    await app.open('#/all');
    await app.addToMenu('Overnight oats', 'Saturday', { meal: 'Breakfast' });
    await app.addButton('Taco night').click();
    await expect(app.adder.getByRole('radio', { name: 'Dinner' })).toBeChecked();
  });

  test('a recipe can go on next week, and the picker remembers the week', async ({ app }) => {
    await app.open('#/all');
    await app.addButton('Three bean chili').click();
    await app.adder.getByRole('radio', { name: 'Next week' }).check();
    await expect(app.adderDay('Monday')).toHaveAccessibleName('Monday, May 18: Nothing yet');
    await expect(app.adder).not.toContainText('today');
    await app.adderDay('Tuesday').click();
    await expect(app.toast).toHaveText('Added to Tuesday dinner, next week');

    await app.addButton('Taco night').click();
    await expect(app.adder.getByRole('radio', { name: 'Next week' })).toBeChecked();
    await expect(app.adderDay('Tuesday')).toHaveAccessibleName('Tuesday, May 19: Three bean chili');
    await app.adder.getByRole('button', { name: 'Close' }).click();

    await app.go('#/menu/' + NEXT_WEEK);
    await expect(app.day('Tuesday')).toContainText('Tuesday, May 19: Three bean chili');
    await app.go('#/menu');
    await expect(app.day('Tuesday')).toContainText('Tuesday, May 12: Taco night');
  });

  test('a recipe that is already there is not added twice', async ({ app }) => {
    await app.open('#/all');
    await app.addToMenu('Three bean chili', 'Wednesday');
    await expect(app.toast).toHaveText('Already on Wednesday dinner');
    await app.go('#/menu');
    await expect(app.day('Wednesday').getByRole('link')).toHaveText(['Three bean chili', 'Jalape\u00f1o cornbread']);
  });

  test('Escape, the close button, and a click outside all close it without adding', async ({ app, page }) => {
    await app.open('#/all');
    const plus = app.addButton('Taco night');

    await plus.click();
    await page.keyboard.press('Escape');
    await expect(app.adder).toBeHidden();
    await expect(plus).toBeFocused();

    await plus.click();
    await app.adder.getByRole('button', { name: 'Close' }).click();
    await expect(app.adder).toBeHidden();
    await expect(plus).toBeFocused();

    await plus.click();
    await expect(app.adder).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(app.adder).toBeHidden();

    await app.go('#/menu');
    await expect(app.dinners.getByRole('link', { name: 'Taco night' })).toHaveCount(1);
  });

  test('while it is open the keyboard stays inside it', async ({ app, page }) => {
    await app.open('#/all');
    await app.addButton('Taco night').click();
    await expect(app.adderDay('Wednesday')).toBeFocused();
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement.closest('#adder') || document.activeElement === document.body)).toBe(true);
    }
  });

  test('Enter on a day adds the recipe there', async ({ app, page }) => {
    await app.open('#/all');
    await app.addButton('Overnight oats').focus();
    await page.keyboard.press('Enter');
    await expect(app.adderDay('Wednesday')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(app.toast).toHaveText('Added to Wednesday dinner');
  });

  test('going back closes the picker', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('link', { name: 'All recipes' }).click();
    await app.addButton('Taco night').click();
    await expect(app.adder).toBeVisible();
    await page.goBack();
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(app.adder).toBeHidden();
  });

  test('search results have the plus too', async ({ app }) => {
    await app.open('#/search/tomato');
    await app.addToMenu('Tomato basil soup', 'Sunday', { meal: 'Lunch' });
    await expect(app.toast).toHaveText('Added to Sunday lunch');
    await expect(app.h1).toHaveText('Results for \u201ctomato\u201d');
    await app.go('#/menu');
    await expect(app.day('Sunday').locator('.meal')).toHaveText(['LunchTomato basil soup']);
  });

  test('the recipe page has an Add to menu button', async ({ app, page }) => {
    await app.open('#/recipe/demo-berry-crisp');
    await page.getByRole('button', { name: 'Add to menu' }).click();
    await expect(app.adder).toContainText('Mixed berry crisp');
    await app.adderDay('Sunday').click();
    await expect(app.toast).toHaveText('Added to Sunday dinner');
    await expect(page.getByRole('button', { name: 'Add to menu' })).toBeFocused();
    await expect(app.h1).toHaveText('Mixed berry crisp');

    await app.go('#/menu');
    await expect(app.day('Sunday')).toContainText('Mixed berry crisp');
  });

  test("a dinner added for tonight shows on the home page", async ({ app, page }) => {
    await app.open('#/');
    await app.search('green beans');
    await app.addToMenu('Garlic green beans', 'Wednesday');
    await app.go('#/');
    const tonight = page.getByRole('region', { name: "This week's dinners" }).getByRole('listitem').first();
    await expect(tonight.locator('.dish')).toHaveText([/Three bean chili$/, 'Jalape\u00f1o cornbread', 'Garlic green beans']);
  });

  test('the picker fits the screen and passes the accessibility check', async ({ app }) => {
    await app.open('#/all');
    await app.addButton('Lemon herb roast chicken').click();
    await expect(app.adder).toBeVisible();
    await app.expectNoSidewaysScroll();
    const box = await app.adder.boundingBox();
    const view = app.page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);
    expect(await app.adder.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await app.expectNoSeriousA11yViolations();
  });
});

test.describe('breakfast and lunch in the day editor', () => {
  test('the editor has a field for each, filled with what is planned', async ({ app }) => {
    await app.open('#/all');
    await app.addToMenu('Overnight oats', 'Saturday', { meal: 'Breakfast' });
    await app.go('#/menu');
    const editor = await app.editDay('Saturday');
    await expect(editor.breakfast).toHaveValue('Overnight oats');
    await expect(editor.lunch).toHaveValue('');
    await expect(editor.dinner).toHaveValue('Lemon herb roast chicken, Garlic green beans');
  });

  test('typed breakfasts and lunches are saved, and recipe titles are linked', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { breakfast: 'overnight oats, Toast', lunch: 'Leftover chili' });
    const friday = app.day('Friday');
    await expect(friday.locator('.meal')).toHaveText(['BreakfastOvernight oats, Toast', 'LunchLeftover chili']);
    await expect(friday.getByRole('link')).toHaveText(['Overnight oats']);
    await expect(friday).toContainText('Friday, May 15: Pizza out');
  });

  test('clearing the field takes the meal off the day', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { breakfast: 'Toast' });
    await expect(app.day('Friday').locator('.meal')).toHaveCount(1);
    await app.planDay('Friday', { breakfast: '' });
    await expect(app.day('Friday').locator('.meal')).toHaveCount(0);
  });

  test('a day with only breakfast says there is no dinner planned', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: '', breakfast: 'Pancakes' });
    await expect(app.day('Friday')).toContainText('Friday, May 15: No dinner planned');
    await expect(app.day('Friday').locator('.meal')).toHaveText(['BreakfastPancakes']);
  });

  test('the home page still shows dinners only', async ({ app, page }) => {
    await app.open('#/menu');
    await app.planDay('Wednesday', { breakfast: 'Pancakes' });
    await app.navLink('Recipes').click();
    const week = page.getByRole('region', { name: "This week's dinners" });
    await expect(week).toContainText('Three bean chili');
    await expect(week).not.toContainText('Pancakes');
  });
});

test.describe('dragging things from day to day', () => {
  test('everything planned can be picked up, and recipes still open on a click', async ({ app, page }) => {
    await app.open('#/menu');
    await expect(app.dinners.locator('.mi')).toHaveCount(11);
    for (const item of await app.dinners.locator('.mi').all()) await expect(item).toHaveAttribute('draggable', 'true');

    await app.menuItem('Saturday', 'Garlic green beans').getByRole('link').click();
    await expect(page).toHaveURL(/#\/recipe\/demo-garlic-green-beans$/);
  });

  test('one thing dropped on another day joins what is there, and the rest stay put', async ({ app }) => {
    await app.open('#/menu');
    await app.drag(app.menuItem('Tuesday', 'Taco night'), app.day('Friday'));
    await expect(app.day('Friday').locator('.mi')).toHaveText(['Pizza out', 'Taco night']);
    await expect(app.day('Tuesday').locator('.mi')).toHaveText(['Rice']);
    await expect(app.status).toHaveText('Taco night moved to Friday');
    await expect(app.dinners.locator('.is-drop, .is-dragging')).toHaveCount(0);
  });

  test('a dinner dropped on an empty day moves there', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: '' });
    await app.drag(app.menuItem('Monday', 'Weeknight veggie stir-fry'), app.day('Friday'));
    await expect(app.day('Friday')).toContainText('Friday, May 15: Weeknight veggie stir-fry');
    await expect(app.day('Friday').locator('.day-meta')).toContainText('20 min');
    await expect(app.day('Monday')).toContainText('Monday, May 11: Nothing planned');
  });

  test('plain words can be dragged as well as recipes', async ({ app }) => {
    await app.open('#/menu');
    await app.drag(app.menuItem('Tuesday', 'Rice'), app.day('Sunday'));
    await expect(app.day('Sunday')).toContainText('Rice');
    await expect(app.day('Tuesday')).not.toContainText('Rice');
  });

  test('a breakfast stays a breakfast on its new day', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Saturday', { breakfast: 'Overnight oats' });
    await app.drag(app.menuItem('Saturday', 'Overnight oats'), app.day('Sunday'));
    await expect(app.day('Sunday').locator('.meal')).toHaveText(['BreakfastOvernight oats']);
    await expect(app.day('Saturday').locator('.meal')).toHaveCount(0);
    await expect(app.day('Sunday')).toContainText('Sunday, May 17: Leftovers');
  });

  test('a move is saved: it is still there after visiting another page', async ({ app }) => {
    await app.open('#/menu');
    await app.drag(app.menuItem('Tuesday', 'Taco night'), app.day('Friday'));
    await app.navLink('Recipes').click();
    await app.navLink('Menu').click();
    await expect(app.day('Friday')).toContainText('Taco night');
    await expect(app.day('Friday').getByRole('link', { name: 'Taco night' })).toHaveAttribute('href', '#/recipe/demo-taco-night');
  });

  test('dropping something back on its own day, or off the week, changes nothing', async ({ app, page }) => {
    await app.open('#/menu');
    const before = await app.dinners.innerText();
    await app.drag(app.menuItem('Tuesday', 'Taco night'), app.day('Tuesday').locator('.tile'));
    await app.drag(app.menuItem('Tuesday', 'Taco night'), page.getByRole('heading', { level: 1 }));
    expect(await app.dinners.innerText()).toBe(before);
    await expect(app.dinners.locator('.is-drop, .is-dragging')).toHaveCount(0);
  });

  test('nothing can be dragged while a day is being edited', async ({ app }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Thursday');
    await editor.dinner.fill('Half typed');
    await app.drag(app.menuItem('Tuesday', 'Taco night'), app.day('Friday'));
    await expect(app.day('Tuesday')).toContainText('Taco night');
    await expect(app.day('Friday')).toContainText('Pizza out');
    await expect(editor.dinner).toHaveValue('Half typed');
  });
});

test.describe('dragging things to the trash', () => {
  test('the trash shows only while something is being dragged', async ({ app, page }) => {
    await app.open('#/menu');
    await expect(app.trash).toBeHidden();
    await app.startDrag(app.menuItem('Tuesday', 'Rice'));
    await expect(app.trash).toBeVisible();
    await page.mouse.up();
    await expect(app.trash).toBeHidden();
    await expect(app.day('Tuesday')).toContainText('Rice');
  });

  test('a side dropped on it comes off the menu, and stays off', async ({ app }) => {
    await app.open('#/menu');
    await app.dragToTrash(app.menuItem('Tuesday', 'Rice'));
    await expect(app.day('Tuesday')).toContainText('Taco night');
    await expect(app.day('Tuesday')).not.toContainText('Rice');
    await expect(app.status).toHaveText('Rice removed from Tuesday');
    await expect(app.trash).toBeHidden();
    await app.navLink('Recipes').click();
    await app.navLink('Menu').click();
    await expect(app.day('Tuesday')).toContainText('Taco night');
    await expect(app.day('Tuesday')).not.toContainText('Rice');
  });

  test('taking one thing off leaves the rest', async ({ app }) => {
    await app.open('#/menu');
    await app.dragToTrash(app.menuItem('Tuesday', 'Taco night'));
    await expect(app.day('Tuesday').locator('.mi')).toHaveText(['Rice']);
  });

  test('the only thing on a day leaves it with nothing planned', async ({ app }) => {
    await app.open('#/menu');
    await app.dragToTrash(app.menuItem('Friday', 'Pizza out'));
    await expect(app.day('Friday')).toContainText('Friday, May 15: Nothing planned');
  });

  test('a breakfast can be thrown away too', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Saturday', { breakfast: 'Overnight oats' });
    await app.dragToTrash(app.menuItem('Saturday', 'Overnight oats'));
    await expect(app.day('Saturday').locator('.meal')).toHaveCount(0);
  });
});
