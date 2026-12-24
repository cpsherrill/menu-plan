/* Sides: things for the menu that need no recipe. They are added, moved and renamed like recipes. */

import { test, expect } from './fixtures.js';

const list = (page) => page.getByRole('list', { name: 'Sides', exact: true });
const names = (page) => page.locator('.side-name');

test.describe('the sides page', () => {
  test('has its own tab and lists the sides, A to Z', async ({ app, page }) => {
    await app.open('#/');
    await app.navLink('Sides').click();
    await expect(app.h1).toHaveText('Sides');
    await expect(app.navLink('Sides')).toHaveAttribute('aria-current', 'page');
    await expect(names(page)).toHaveText(['Apples', 'Kiwi', 'Pears', 'Potato chips', 'Tortillas']);
  });

  test('sides stay out of the recipes', async ({ app, page }) => {
    await app.open('#/search/pears');
    await expect(app.results.getByRole('heading', { level: 2 })).toHaveText('Nothing in the box for that yet');
    await app.go('#/recipe/demo-side-pears');
    await expect(app.h1).toHaveText('That recipe is not in the box');
    await app.go('#/');
    await expect(page.getByText('Search 14 recipes by dish or by ingredient.')).toBeVisible();
  });

  test('several can be added at once, and none twice', async ({ app, page }) => {
    await app.open('#/sides');
    await page.getByLabel('Add sides').fill('Grapes, pears, Bananas, grapes');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(names(page)).toHaveText(['Apples', 'Bananas', 'Grapes', 'Kiwi', 'Pears', 'Potato chips', 'Tortillas']);
    await expect(app.status).toHaveText('Added Grapes and Bananas');
    await expect(page.getByText('Already in your sides or recipes: Pears.')).toBeVisible();
    await expect(page.getByLabel('Add sides')).toHaveValue('');
  });

  test('one can be renamed or deleted, and the menu follows', async ({ app, page }) => {
    await app.open('#/sides');
    await app.addToMenu('Pears', 'Friday');
    await page.getByRole('button', { name: 'Edit Pears' }).click();
    await page.getByLabel('Name').fill('Asian pears');
    await list(page).getByRole('button', { name: 'Save' }).click();
    await expect(names(page)).toHaveText(['Apples', 'Asian pears', 'Kiwi', 'Potato chips', 'Tortillas']);
    await app.navLink('Menu').click();
    await expect(app.day('Friday')).toContainText('with Asian pears');

    await app.navLink('Sides').click();
    await page.getByRole('button', { name: 'Edit Asian pears' }).click();
    await list(page).getByRole('button', { name: 'Delete' }).click();
    await expect(names(page)).toHaveText(['Apples', 'Kiwi', 'Potato chips', 'Tortillas']);
    await app.navLink('Menu').click();
    await expect(app.day('Friday')).toContainText('with Pears');
  });

  test('Escape leaves a side as it was', async ({ app, page }) => {
    await app.open('#/sides');
    await page.getByRole('button', { name: 'Edit Kiwi' }).click();
    await page.getByLabel('Name').fill('Something else');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Edit Kiwi' })).toBeFocused();
  });
});

test.describe('sides on the menu', () => {
  test('a side added first leaves the main dish open', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: '', sides: '' });
    await app.navLink('Sides').click();
    await app.addToMenu('Pears', 'Friday');
    await app.navLink('Menu').click();
    await expect(app.day('Friday')).toContainText('No main dish yet');
    await expect(app.day('Friday')).toContainText('with Pears');
    await expect(app.day('Friday').getByRole('link')).toHaveCount(0);

    await app.go('#/all');
    await app.addToMenu('Tomato basil soup', 'Friday');
    await app.go('#/menu');
    await expect(app.day('Friday')).toContainText('Friday, May 15: Tomato basil soup');
    await expect(app.day('Friday')).toContainText('with Pears');
  });

  test('a side joins breakfast and lunch too', async ({ app }) => {
    await app.open('#/sides');
    await app.addToMenu('Kiwi', 'Saturday', { meal: 'Breakfast' });
    await app.navLink('Menu').click();
    await expect(app.day('Saturday').locator('.meal')).toHaveText(['BreakfastKiwi']);
  });

  test('a side can be dragged to another day', async ({ app }) => {
    await app.open('#/sides');
    await app.addToMenu('Pears', 'Friday');
    await app.navLink('Menu').click();
    await app.drag(app.menuItem('Friday', 'Pears'), app.day('Sunday'));
    await expect(app.day('Sunday')).toContainText('with Pears');
    await expect(app.day('Friday')).not.toContainText('Pears');
  });
});
