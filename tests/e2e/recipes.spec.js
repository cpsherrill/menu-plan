/* Reading recipes: the all-recipes list and the recipe page. */

import { test, expect, DEMO_TITLES } from './fixtures.js';

test.describe('all recipes', () => {
  test('lists every recipe from A to Z', async ({ app, page }) => {
    await app.open('#/all');
    await expect(app.h1).toHaveText('All recipes');
    await expect(page.getByText('14 recipes, A to Z')).toBeVisible();
    await expect(app.cardTitles()).toHaveText(DEMO_TITLES);
  });

  test('is reached from the home page', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('link', { name: 'All recipes' }).click();
    await expect(page).toHaveURL(/#\/all$/);
    await expect(app.h1).toHaveText('All recipes');
  });

  test('each card sums up its recipe: time, tags, quick, note and source', async ({ app }) => {
    await app.open('#/all');
    const beans = app.card('Garlic green beans');
    await expect(beans).toContainText('15 min');
    await expect(beans).toContainText('Side \u00b7 Vegetarian \u00b7 Gluten-free');
    await expect(beans.locator('.quick')).toHaveText('Quick');

    const chicken = app.card('Lemon herb roast chicken');
    await expect(chicken).toContainText('1 hr 20 min');
    await expect(chicken.locator('.quick')).toHaveCount(0);
    await expect(chicken).toContainText('Family note');
    await expect(chicken).toContainText('Save the bones for stock.');
    await expect(chicken).toContainText('Source');
    await expect(chicken).toContainText('Sample Kitchen');

    const idea = app.card('Baked potato bar');
    await expect(idea).toContainText('Dinner');
    await expect(idea).not.toContainText('min');
  });

  test('every card links to its recipe', async ({ app }) => {
    await app.open('#/all');
    const links = app.results.getByRole('article').getByRole('link');
    await expect(links).toHaveCount(DEMO_TITLES.length);
    const hrefs = await links.evaluateAll((list) => list.map((a) => a.getAttribute('href')));
    expect(new Set(hrefs).size).toBe(DEMO_TITLES.length);
    for (const href of hrefs) expect(href).toMatch(/^#\/recipe\/demo-[a-z-]+$/);
  });

  test('opening a recipe from the list shows it, and Back returns to the list', async ({ app, page }) => {
    await app.open('#/all');
    await app.card('Three bean chili').getByRole('link').click();
    await expect(page).toHaveURL(/#\/recipe\/demo-three-bean-chili$/);
    await expect(app.h1).toHaveText('Three bean chili');
    await expect(page).toHaveTitle('Three bean chili, Menu Plan');

    await page.goBack();
    await expect(app.h1).toHaveText('All recipes');
    await expect(app.cardTitles()).toHaveCount(DEMO_TITLES.length);
  });
});

test.describe('a recipe page', () => {
  test('shows the facts, tags, ingredients, steps and family notes', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    await expect(app.h1).toHaveText('Three bean chili');

    const facts = page.locator('.facts').getByRole('listitem');
    await expect(facts).toHaveText(['50 min', 'Serves 8', 'FromSample recipe']);
    await expect(page.getByRole('list', { name: 'Tags' }).getByRole('link')).toHaveText(['Dinner', 'Soup', 'Vegetarian', 'Gluten-free']);

    const ingredients = page.getByRole('region', { name: 'Ingredients' });
    await expect(ingredients.getByRole('listitem')).toHaveText([
      '1 can black beans', '1 can kidney beans', '1 can pinto beans', '1 can diced tomatoes', '1 onion, chopped',
      '2 T chili powder', '1 t cumin', 'shredded cheese', 'sliced avocado', 'tortilla chips',
    ]);

    const steps = page.getByRole('region', { name: 'Steps' });
    await expect(steps.getByRole('listitem')).toHaveText([
      'Cook the onion until soft. Stir in the chili powder and cumin.',
      'Add the beans and tomatoes with their liquid. Simmer for 30 minutes.',
      'Serve with the toppings.',
    ]);
    await expect(steps.locator('ol')).toHaveCount(1);

    await expect(page.getByRole('region', { name: 'Family notes' })).toContainText('Freezes well. Double it.');
  });

  test('turns an ingredient line ending in a colon into a sub-heading', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    const ingredients = page.getByRole('region', { name: 'Ingredients' });
    await expect(ingredients.getByRole('heading', { level: 3 })).toHaveText(['Toppings']);
    await expect(ingredients.getByRole('listitem').filter({ hasText: 'Toppings' })).toHaveCount(0);
    await expect(ingredients.getByRole('list')).toHaveCount(2);
  });

  test('groups steps under their sub-headings and numbers each group from one', async ({ app, page }) => {
    await app.open('#/recipe/demo-mushroom-pasta');
    const steps = page.getByRole('region', { name: 'Steps' });
    await expect(steps.getByRole('heading', { level: 3 })).toHaveText(['Pasta', 'Sauce']);
    const lists = steps.getByRole('list');
    await expect(lists).toHaveCount(2);
    await expect(lists.nth(0).getByRole('listitem')).toHaveCount(1);
    await expect(lists.nth(1).getByRole('listitem')).toHaveCount(3);
  });

  test('shows a long time in hours, a serving range, and the quick badge when it applies', async ({ app, page }) => {
    await app.open('#/recipe/demo-lemon-herb-chicken');
    await expect(page.locator('.facts')).toContainText('1 hr 20 min');
    await expect(page.locator('.facts')).toContainText('Serves 4 to 6');
    await expect(page.locator('.facts .quick')).toHaveCount(0);

    await app.go('#/recipe/demo-jalapeno-cornbread');
    await expect(app.h1).toHaveText('Jalape\u00f1o cornbread');
    await expect(page.locator('.facts')).toContainText('9 squares');
    await expect(page.locator('.facts')).not.toContainText('Serves');

    await app.go('#/recipe/demo-garlic-green-beans');
    await expect(page.locator('.facts .quick')).toHaveText('Quick');
  });

  test('links to the source in a new tab, safely', async ({ app, page }) => {
    await app.open('#/recipe/demo-lemon-herb-chicken');
    const source = page.locator('.facts').getByRole('link');
    await expect(source).toHaveText('Sample Kitchen (opens in a new tab)');
    await expect(source).toHaveAttribute('href', 'https://www.example.com/recipes/lemon-herb-roast-chicken?utm_source=sample');
    await expect(source).toHaveAttribute('target', '_blank');
    await expect(source).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('names a source that has no link as plain text', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    await expect(page.locator('.facts')).toContainText('Sample recipe');
    await expect(page.locator('.facts').getByRole('link')).toHaveCount(0);
  });

  test('keeps the line breaks in family notes', async ({ app, page }) => {
    await app.open('#/recipe/demo-lemon-herb-chicken');
    const notes = page.getByRole('region', { name: 'Family notes' }).locator('p');
    await expect(notes).toHaveText('Save the bones for stock.\nThe potatoes are the best part.', { useInnerText: true });
  });

  test('a recipe that is only an idea says so and offers to add the details', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night');
    await expect(app.h1).toHaveText('Taco night');
    await expect(page.getByRole('heading', { name: 'No recipe written down yet' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Ingredients' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Steps' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Add the details' }).click();
    await expect(page).toHaveURL(/#\/recipe\/demo-taco-night\/edit$/);
    await expect(app.h1).toHaveText('Edit recipe');
  });

  test('a tag on the recipe searches for that tag', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    await page.getByRole('list', { name: 'Tags' }).getByRole('link', { name: 'Vegetarian' }).click();
    await expect(page).toHaveURL(/#\/search\/Vegetarian$/);
    await expect(app.groupHeadings()).toHaveText(['Tagged Vegetarian']);
    await expect(app.cardTitles()).toHaveCount(6);
  });

  test('Edit opens the form for this recipe', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page).toHaveURL(/#\/recipe\/demo-three-bean-chili\/edit$/);
    await expect(app.titleField).toHaveValue('Three bean chili');
  });

  test('opened directly, the way back leads to the recipes', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    const back = page.locator('.crumbs').getByRole('link');
    await expect(back).toHaveText('Recipes');
    await back.click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(app.h1).toHaveText('Find a recipe');
  });

  test('opened from a list, the way back returns to that list', async ({ app, page }) => {
    await app.open('#/search/soup');
    await app.card('Three bean chili').getByRole('link').click();
    await expect(app.h1).toHaveText('Three bean chili');
    await page.locator('.crumbs').getByRole('link').click();
    await expect(page).toHaveURL(/#\/search\/soup$/);
    await expect(app.h1).toHaveText('Results for \u201csoup\u201d');
  });

  test('an address for a recipe that does not exist says so and points home', async ({ app, page }) => {
    await app.open('#/recipe/no-such-recipe');
    await expect(app.h1).toHaveText('That recipe is not in the box');
    await expect(page).toHaveTitle('Menu Plan');
    await page.getByRole('link', { name: 'Back to recipes' }).click();
    await expect(app.h1).toHaveText('Find a recipe');
  });

  test('the same goes for editing a recipe that does not exist', async ({ app, page }) => {
    await app.open('#/recipe/no-such-recipe/edit');
    await expect(app.h1).toHaveText('That recipe is not in the box');
    await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  });
});

test.describe('keeping the screen on while cooking', () => {
  /* A stand-in for the Screen Wake Lock API, so the test does not depend on what a headless browser allows. */
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const locks = { held: 0, requests: [], refuse: false };
      window.__locks = locks;
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async (type) => {
            locks.requests.push(type);
            if (locks.refuse) throw new DOMException('Refused', 'NotAllowedError');
            locks.held += 1;
            return { release: async () => { locks.held -= 1; } };
          },
        },
      });
    });
  });
  const locks = (page) => page.evaluate(() => ({ held: window.__locks.held, requests: window.__locks.requests }));

  test('the button takes a screen lock and gives it back', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    const button = page.getByRole('button', { name: 'Keep screen on' });
    await expect(button).toHaveAttribute('aria-pressed', 'false');

    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(await locks(page)).toEqual({ held: 1, requests: ['screen'] });

    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    expect((await locks(page)).held).toBe(0);
  });

  test('the lock is released when leaving the recipe', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    await page.getByRole('button', { name: 'Keep screen on' }).click();
    await expect(page.getByRole('button', { name: 'Keep screen on' })).toHaveAttribute('aria-pressed', 'true');

    await app.navLink('Menu').click();
    await expect(app.h1).toHaveText("This week's menu");
    await expect.poll(async () => (await locks(page)).held).toBe(0);

    await app.go('#/recipe/demo-three-bean-chili');
    await expect(page.getByRole('button', { name: 'Keep screen on' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('says so when the device refuses, and the button stays off', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili');
    await page.evaluate(() => { window.__locks.refuse = true; });
    const button = page.getByRole('button', { name: 'Keep screen on' });
    await button.click();
    await expect(app.status).toHaveText('This device would not keep the screen on');
    await expect(app.toast).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
  });
});
