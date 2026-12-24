/* The home page: search first, then tags and this week's dinners. */

import { test, expect, DEMO_NOTICE } from './fixtures.js';

test.describe('home page', () => {
  test('shows the search box, ways in, and how many recipes there are', async ({ app, page }) => {
    await app.open('#/');
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(page.getByText('Search 14 recipes by dish or by ingredient.')).toBeVisible();
    await expect(app.searchBox).toBeVisible();
    await expect(app.searchBox).toHaveValue('');
    await expect(app.searchBox).toHaveAttribute('placeholder', 'Dish or ingredient');
    await expect(page.getByRole('search').getByRole('button', { name: 'Search' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add recipe' })).toHaveAttribute('href', '#/new');
    await expect(page.getByRole('link', { name: 'All recipes' })).toHaveAttribute('href', '#/all');
  });

  test('says plainly that this is demo data', async ({ app }) => {
    await app.open('#/');
    await expect(app.demoNotice).toBeVisible();
    await expect(app.demoNotice).toHaveText(DEMO_NOTICE);
    await expect(app.demoNotice).toBeInViewport();
  });

  test('lists every tag with its recipe count, most used first', async ({ app, page }) => {
    await app.open('#/');
    const tags = page.getByRole('region', { name: 'Browse by tag' });
    await expect(tags.getByRole('link')).toHaveText([
      'Dinner, 7 recipes', 'Quick, 7 recipes', 'Vegetarian, 6 recipes', 'Gluten-free, 3 recipes', 'Side, 3 recipes',
      'Baking, 2 recipes', 'Dessert, 2 recipes', 'Soup, 2 recipes',
      'Breakfast, 1 recipe', 'Holiday, 1 recipe', 'Lunch, 1 recipe', 'Salad, 1 recipe',
    ]);
    await expect(app.tagLink('Gluten-free')).toHaveAttribute('href', '#/search/Gluten-free');
    await expect(tags.getByRole('button')).toHaveCount(0);
  });

  test('folds a very long tag list away behind a button', async ({ app, page }) => {
    await app.open('#/');
    /* The 12 sample tags all show. Twenty-one more make 33, which is past the limit. */
    const extra = Array.from({ length: 21 }, (_, i) => 'Extra' + String(i + 1).padStart(2, '0'));
    await app.addRecipe({ title: 'Tagged a lot', tags: extra.join(', ') });
    await app.go('#/');
    const tags = page.getByRole('region', { name: 'Browse by tag' });
    await expect(tags.getByRole('link')).toHaveCount(30);
    const more = tags.getByRole('button', { name: '3 more tags' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');

    await more.click();
    await expect(tags.getByRole('link')).toHaveCount(33);
    await expect(app.tagLink('Extra21')).toHaveText('Extra21, 1 recipe');
    const fewer = tags.getByRole('button', { name: 'Fewer tags' });
    await expect(fewer).toHaveAttribute('aria-expanded', 'true');
    await expect(fewer).toBeFocused();

    await fewer.click();
    await expect(tags.getByRole('link')).toHaveCount(30);
  });

  test('shows every tag when there are a couple of dozen', async ({ app, page }) => {
    await app.open('#/');
    const extra = Array.from({ length: 12 }, (_, i) => 'Extra' + String(i + 1).padStart(2, '0'));
    await app.addRecipe({ title: 'Tagged a dozen', tags: extra.join(', ') });
    await app.go('#/');
    const tags = page.getByRole('region', { name: 'Browse by tag' });
    await expect(tags.getByRole('link')).toHaveCount(24);
    await expect(tags.getByRole('button')).toHaveCount(0);
  });

  test("shows tonight's dinner and the next two, linked to their recipes", async ({ app, page }) => {
    await app.open('#/');
    const week = page.getByRole('region', { name: "This week's dinners" });
    const rows = week.getByRole('listitem');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Tonight');
    await expect(rows.nth(0)).toContainText('Wednesday, May 13: Three bean chili');
    await expect(rows.nth(0)).toContainText('with Jalape\u00f1o cornbread');
    await expect(rows.nth(1)).toContainText('Thursday, May 14: Creamy mushroom pasta');
    await expect(rows.nth(1)).not.toContainText('Tonight');
    await expect(rows.nth(2)).toContainText('Friday, May 15: Pizza out');

    await expect(rows.nth(0).getByRole('link', { name: 'Three bean chili' })).toHaveAttribute('href', '#/recipe/demo-three-bean-chili');
    await expect(rows.nth(0).getByRole('link', { name: 'Jalape\u00f1o cornbread' })).toHaveAttribute('href', '#/recipe/demo-jalapeno-cornbread');
    await expect(rows.nth(2).getByRole('link')).toHaveCount(0);
    await expect(week.getByRole('link', { name: 'Full menu' })).toHaveAttribute('href', '#/menu');
  });

  test('a dinner on the home page opens its recipe', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('region', { name: "This week's dinners" }).getByRole('link', { name: 'Creamy mushroom pasta' }).click();
    await expect(page).toHaveURL(/#\/recipe\/demo-mushroom-pasta$/);
    await expect(app.h1).toHaveText('Creamy mushroom pasta');
  });

  test('puts the cursor in the search box on a desktop, and keeps the keyboard down on a phone', async ({ app, isPhone }) => {
    await app.open('#/');
    if (isPhone) await expect(app.searchBox).not.toBeFocused();
    else await expect(app.searchBox).toBeFocused();
  });
});

test.describe('home page on a Monday', () => {
  test.use({ now: '2026-05-11T16:00:00Z' });

  test('starts the week at Monday', async ({ app, page }) => {
    await app.open('#/');
    const rows = page.getByRole('region', { name: "This week's dinners" }).getByRole('listitem');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Tonight');
    await expect(rows.nth(0)).toContainText('Monday, May 11: Weeknight veggie stir-fry');
    await expect(rows.nth(2)).toContainText('Wednesday, May 13: Three bean chili');
  });
});

test.describe('home page on a Sunday', () => {
  test.use({ now: '2026-05-17T16:00:00Z' });

  test('shows only what is left of the week', async ({ app, page }) => {
    await app.open('#/');
    const rows = page.getByRole('region', { name: "This week's dinners" }).getByRole('listitem');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Tonight');
    await expect(rows.first()).toContainText('Sunday, May 17: Leftovers');
  });
});

test.describe('home page late on a Sunday night', () => {
  /* 23:30 on Sunday 17 May in New York is already Monday in UTC: the week must not roll over early. */
  test.use({ now: '2026-05-18T03:30:00Z' });

  test('still belongs to the week that is ending', async ({ app, page }) => {
    await app.open('#/');
    const rows = page.getByRole('region', { name: "This week's dinners" }).getByRole('listitem');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Sunday, May 17: Leftovers');
  });
});

test.describe('without a config file', () => {
  /* The test server answers 404 for firebase-config.js, as a clean checkout would.
     The browser logs that failed load; nothing else may go wrong. */
  test.use({ allowedErrors: [/firebase-config\.js/] });

  test('falls back to demo mode when firebase-config.js is missing, even without ?demo', async ({ app, page }) => {
    const config = page.waitForResponse((res) => new URL(res.url()).pathname === '/firebase-config.js');
    await page.goto('/#/');
    expect((await config).status()).toBe(404);
    await expect(app.demoNotice).toBeVisible();
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(page.getByText('Search 14 recipes by dish or by ingredient.')).toBeVisible();
  });
});

test.describe('with ?demo', () => {
  test('never asks for firebase-config.js or the Firebase SDK', async ({ app, page }) => {
    const requested = [];
    page.on('request', (req) => requested.push(req.url()));
    await app.open('#/');
    await app.go('#/menu');
    await expect(app.h1).toHaveText("This week's menu");
    expect(requested.filter((url) => /firebase/i.test(url))).toEqual([]);
    expect(requested.filter((url) => /gstatic\.com\/firebasejs/.test(url))).toEqual([]);
  });
});
