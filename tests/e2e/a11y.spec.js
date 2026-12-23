/* Automated accessibility pass with axe-core, on every route and on the states that
   only appear after some interaction. Violations rated serious or critical fail.
   Automated checks find only part of what matters, so the other specs also assert
   labels, focus and keyboard behaviour directly. */

import { test, expect, ROUTES } from './fixtures.js';

/* The toast and other fades are checked at rest: a colour sampled halfway through a fade says nothing. */
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test.describe('accessibility of every route', () => {
  for (const route of ROUTES) {
    test(`${route.name} (${route.hash})`, async ({ app }) => {
      await app.open(route.hash);
      await expect(app.h1).toHaveText(route.h1);
      await app.expectNoSeriousA11yViolations();
    });
  }
});

test.describe('accessibility of interactive states', () => {
  test('live search results on the home page', async ({ app }) => {
    await app.open('#/');
    await app.searchBox.fill('garlic');
    await expect(app.cardTitles()).toHaveCount(4);
    await app.expectNoSeriousA11yViolations();
  });

  test('a day being edited', async ({ app }) => {
    await app.open('#/menu');
    await app.editDay('Wednesday');
    await app.expectNoSeriousA11yViolations();
  });

  test('the extras being edited', async ({ app }) => {
    await app.open('#/menu');
    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    await expect(app.also.getByRole('textbox')).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });

  test('the lunch options being edited', async ({ app }) => {
    await app.open('#/menu');
    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await expect(app.lunch.getByRole('textbox')).toHaveCount(4);
    await app.expectNoSeriousA11yViolations();
  });

  test('a full lunch box, with picked options and a ticked day', async ({ app }) => {
    await app.open('#/menu');
    for (const option of ['Whole wheat roll', 'Sunflower butter', 'Broccoli trees', 'Orange wedges']) await app.lunchOption(option).click();
    await expect(app.lunchProgress).toHaveText('All 4 picked. Lunch is ready.');
    await app.expectNoSeriousA11yViolations();
  });

  test('the recipe form showing errors', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ minutes: 'soon', sourceUrl: 'nowhere' });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('#f-sourceUrl-err')).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });

  test('the recipe form with tags picked and unsaved changes restored', async ({ app, page }) => {
    await app.open('#/new');
    await app.titleField.fill('Half written');
    await page.getByRole('group', { name: 'Tags in use' }).getByRole('button', { name: 'Soup' }).click();
    await app.go('#/all');
    await app.go('#/new');
    await expect(page.getByText('These are your unsaved changes')).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });

  test('the question before deleting a recipe', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili/edit');
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await expect(page.getByRole('button', { name: 'Yes, delete it' })).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });

  test('a saved recipe with the confirmation message showing', async ({ app, page }) => {
    await app.open('#/');
    await app.addRecipe({ title: 'Freshly saved', tags: 'Dinner', quick: 'Yes', minutes: '10', ingredients: 'Sauce:\n1 egg', steps: 'Cook.', notes: 'Fine.' });
    await expect(app.toast).toBeVisible();
    await expect(app.toast).toHaveCSS('opacity', '1');
    await app.expectNoSeriousA11yViolations();
  });

  test('the account menu', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('button', { name: 'Account' }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });

  test('the sign-in screen', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });
});

test.describe('names and labels', () => {
  test('every form field on the recipe form has a label', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili/edit');
    const unnamed = await page.locator('main input, main textarea, main select').evaluateAll((list) => list
      .filter((el) => !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'))
      .map((el) => el.outerHTML.slice(0, 80)));
    expect(unnamed).toEqual([]);
  });

  test('every form field on the menu has a label, in every editor', async ({ app, page }) => {
    await app.open('#/menu');
    await app.editDay('Monday');
    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await expect(app.lunch.getByRole('textbox')).toHaveCount(4);
    const unnamed = await page.locator('main input, main textarea, main select').evaluateAll((list) => list
      .filter((el) => !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'))
      .map((el) => el.outerHTML.slice(0, 80)));
    expect(unnamed).toEqual([]);
  });

  test('every button and link has a name, on every route', async ({ app, page }) => {
    await app.open('#/');
    for (const route of ROUTES) {
      await app.go(route.hash);
      await expect(app.h1).toHaveText(route.h1);
      const nameless = await page.locator('a[href], button').evaluateAll((list) => list
        .filter((el) => el.checkVisibility() && !(el.getAttribute('aria-label') || el.textContent || '').trim())
        .map((el) => el.outerHTML.slice(0, 80)));
      expect(nameless, route.name).toEqual([]);
    }
  });

  test('icons are hidden from assistive technology', async ({ app, page }) => {
    await app.open('#/menu');
    const exposed = await page.locator('svg').evaluateAll((list) => list.filter((svg) => svg.getAttribute('aria-hidden') !== 'true').length);
    expect(exposed).toBe(0);
  });

  test('results are announced to screen readers through a polite live region', async ({ app }) => {
    await app.open('#/');
    await expect(app.status).toHaveAttribute('role', 'status');
    await expect(app.status).toHaveAttribute('aria-live', 'polite');
    await app.searchBox.fill('soup');
    await expect(app.status).toHaveText('2 recipes found');
  });
});
