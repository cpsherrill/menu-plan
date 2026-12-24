/* Staples: things for the menu that need no recipe, browsed by food group.
   They are added, moved and renamed like recipes. */

import { test, expect } from './fixtures.js';

const group = (page, name) => page.getByRole('region', { name, exact: true });
const names = (page, name) => group(page, name).locator('.staple-name');

test.describe('the staples page', () => {
  test('has its own tab and is browsed by four food groups, with no search', async ({ app, page }) => {
    await app.open('#/');
    await app.navLink('Staples').click();
    await expect(app.h1).toHaveText('Staples');
    await expect(app.navLink('Staples')).toHaveAttribute('aria-current', 'page');
    await expect(app.main.getByRole('heading', { level: 2 })).toHaveText(['Carb', 'Fruit', 'Vegetable', 'Protein']);
    await expect(names(page, 'Fruit')).toHaveText(['Apples', 'Kiwi', 'Pears']);
    await expect(page.getByRole('searchbox')).toHaveCount(0);
  });

  test('a staple in two groups shows in both', async ({ app, page }) => {
    await app.open('#/staples');
    await expect(names(page, 'Carb')).toHaveText(['Crackers and cheese', 'Potato chips', 'Tortillas']);
    await expect(names(page, 'Protein')).toHaveText(['Crackers and cheese', 'Hard-boiled eggs']);
  });

  test('a tag narrows every group, and tapping it again shows everything', async ({ app, page }) => {
    await app.open('#/staples');
    const tag = page.getByRole('button', { name: 'Gluten-free' });
    await tag.click();
    await expect(tag).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.staple-name')).toHaveText(['Potato chips', 'Cucumber slices', 'Hard-boiled eggs']);
    await expect(group(page, 'Fruit')).toContainText('Nothing here tagged Gluten-free.');
    await tag.click();
    await expect(page.locator('.staple-name')).toHaveCount(9);
  });

  test('staples stay out of the recipes', async ({ app, page }) => {
    await app.open('#/search/pears');
    await expect(app.results.getByRole('heading', { level: 2 })).toHaveText('Nothing in the box for that yet');
    await app.go('#/recipe/demo-staple-pears');
    await expect(app.h1).toHaveText('That recipe is not in the box');
    await app.go('#/');
    await expect(page.getByText('Search 14 recipes by dish or by ingredient.')).toBeVisible();
  });

  test('several can be added to a group at once, and none twice', async ({ app, page }) => {
    await app.open('#/staples');
    await page.getByRole('button', { name: 'Add to Fruit' }).click();
    await page.getByLabel('Add to Fruit').fill('Grapes, pears, Bananas, grapes');
    await group(page, 'Fruit').getByRole('button', { name: 'Add', exact: true }).click();
    await expect(names(page, 'Fruit')).toHaveText(['Apples', 'Bananas', 'Grapes', 'Kiwi', 'Pears']);
    await expect(app.toast).toHaveText('Added Grapes and Bananas to Fruit');
    await expect(page.getByText('Already have Pears.')).toBeVisible();
    await expect(page.getByLabel('Add to Fruit')).toHaveValue('');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('button', { name: 'Add to Fruit' })).toBeFocused();
  });

  test('adding one that exists to another group puts it in both', async ({ app, page }) => {
    await app.open('#/staples');
    await page.getByRole('button', { name: 'Add to Vegetable' }).click();
    await page.getByLabel('Add to Vegetable').fill('potato chips');
    await page.keyboard.press('Enter');
    await expect(names(page, 'Vegetable')).toHaveText(['Cucumber slices', 'Potato chips']);
    await expect(names(page, 'Carb')).toContainText(['Potato chips']);
  });

  test('name, groups and tags can be changed, and the menu follows', async ({ app, page }) => {
    await app.open('#/staples');
    await app.addToMenu('Pears', 'Friday');
    await page.getByRole('button', { name: 'Edit Pears' }).click();
    await page.getByLabel('Name').fill('Pears and cheddar');
    await page.getByRole('checkbox', { name: 'Protein' }).check();
    await page.getByLabel('Tags').fill('gluten-free, Snack');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(names(page, 'Protein')).toHaveText(['Crackers and cheese', 'Hard-boiled eggs', 'Pears and cheddar']);
    await expect(names(page, 'Fruit')).toHaveText(['Apples', 'Kiwi', 'Pears and cheddar']);
    await expect(group(page, 'Fruit')).toContainText('Gluten-free \u00b7 Snack');
    await app.navLink('Menu').click();
    await expect(app.day('Friday').locator('.mi')).toHaveText(['Pizza out', 'Pears and cheddar']);
  });

  test('a staple needs a group', async ({ app, page }) => {
    await app.open('#/staples');
    await page.getByRole('button', { name: 'Edit Kiwi' }).click();
    await page.getByRole('checkbox', { name: 'Fruit' }).uncheck();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Pick at least one food group.' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Edit Kiwi' })).toBeFocused();
    await expect(names(page, 'Fruit')).toHaveText(['Apples', 'Kiwi', 'Pears']);
  });

  test('a deleted staple leaves its name on the menu', async ({ app, page }) => {
    await app.open('#/staples');
    await app.addToMenu('Kiwi', 'Friday');
    await page.getByRole('button', { name: 'Edit Kiwi' }).click();
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(names(page, 'Fruit')).toHaveText(['Apples', 'Pears']);
    await app.navLink('Menu').click();
    await expect(app.day('Friday').locator('.mi')).toHaveText(['Pizza out', 'Kiwi']);
  });

  test('the edit form fits the screen and passes the accessibility check', async ({ app, page }) => {
    await app.open('#/staples');
    await page.getByRole('button', { name: 'Edit Kiwi' }).click();
    await app.expectNoSidewaysScroll();
    await app.expectNoSeriousA11yViolations();
  });
});

test.describe('staples on the menu', () => {
  test('a staple can be all there is, and recipes join it', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: '' });
    await app.navLink('Staples').click();
    await app.addToMenu('Pears', 'Friday');
    await app.navLink('Menu').click();
    await expect(app.day('Friday')).toContainText('Friday, May 15: Pears');
    await expect(app.day('Friday').getByRole('link')).toHaveCount(0);

    await app.go('#/all');
    await app.addToMenu('Tomato basil soup', 'Friday');
    await app.go('#/menu');
    await expect(app.day('Friday').locator('.mi')).toHaveText(['Pears', 'Tomato basil soup']);
    await app.day('Friday').getByRole('link', { name: 'Tomato basil soup' }).click();
    await expect(app.h1).toHaveText('Tomato basil soup');
  });

  test('a staple joins breakfast and lunch too', async ({ app }) => {
    await app.open('#/staples');
    await app.addToMenu('Kiwi', 'Saturday', { meal: 'Breakfast' });
    await app.navLink('Menu').click();
    await expect(app.day('Saturday').locator('.meal')).toHaveText(['BreakfastKiwi']);
  });

  test('a staple can be dragged to another day, or to the trash', async ({ app }) => {
    await app.open('#/staples');
    await app.addToMenu('Pears', 'Friday');
    await app.navLink('Menu').click();
    await app.drag(app.menuItem('Friday', 'Pears'), app.day('Sunday'));
    await expect(app.day('Sunday').locator('.mi')).toHaveText(['Leftovers', 'Pears']);
    await expect(app.day('Friday')).not.toContainText('Pears');
    await app.dragToTrash(app.menuItem('Sunday', 'Pears'));
    await expect(app.day('Sunday').locator('.mi')).toHaveText(['Leftovers']);
  });
});
