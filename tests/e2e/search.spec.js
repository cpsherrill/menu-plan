/* Searching: live results while typing, the results page, grouping, highlighting, empty states. */

import { test, expect } from './fixtures.js';

test.describe('searching from the home page', () => {
  test('typing shows results straight away, without leaving the page', async ({ app, page }) => {
    await app.open('#/');
    await app.searchBox.fill('tomato');

    await expect(app.results.getByText('3 recipes for \u201ctomato\u201d')).toBeVisible();
    await expect(app.cardTitles()).toHaveText(['Tomato basil soup', 'Cucumber tomato salad', 'Three bean chili']);
    await expect(page.getByRole('region', { name: 'Browse by tag' })).toHaveCount(0);
    await expect(app.h1).toHaveText('Find a recipe');
    expect(await app.hash()).toBe('#/');
    await expect(app.status).toHaveText('3 recipes found');
  });

  test('results follow every keystroke', async ({ app }) => {
    await app.open('#/');
    await app.searchBox.pressSequentially('gar');
    await expect(app.cardTitles()).toHaveText(['Garlic green beans', 'Lemon herb roast chicken', 'Tomato basil soup', 'Weeknight veggie stir-fry']);
    await app.searchBox.pressSequentially('lic bea');
    await expect(app.cardTitles()).toHaveText(['Garlic green beans']);
    await expect(app.results.getByText('1 recipe for \u201cgarlic bea\u201d')).toBeVisible();
  });

  test('clearing the box brings the tags and the week back', async ({ app, page }) => {
    await app.open('#/');
    await app.searchBox.fill('tomato');
    await expect(app.cardTitles()).toHaveCount(3);
    await app.searchBox.fill('');
    await expect(page.getByRole('region', { name: 'Browse by tag' })).toBeVisible();
    await expect(page.getByRole('region', { name: "This week's dinners" })).toBeVisible();
    await expect(app.cardTitles()).toHaveCount(0);
  });

  test('Enter opens the results page and puts the query in the address', async ({ app, page, isPhone }) => {
    await app.open('#/');
    await app.search('tomato');

    await expect(page).toHaveURL(/\/\?demo#\/search\/tomato$/);
    await expect(app.h1).toHaveText('Results for \u201ctomato\u201d');
    await expect(page).toHaveTitle('tomato, Search, Menu Plan');
    await expect(app.results.getByText('3 recipes', { exact: true })).toBeVisible();
    await expect(app.searchBox).toHaveValue('tomato');
    /* On a desktop the cursor stays in the box for the next search; on a phone the keyboard goes away. */
    if (isPhone) await expect(app.searchBox).not.toBeFocused();
    else await expect(app.searchBox).toBeFocused();
  });

  test('the Search button does the same as Enter', async ({ app, page }) => {
    await app.open('#/');
    await app.searchBox.fill('soup');
    await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL(/#\/search\/soup$/);
    await expect(app.h1).toHaveText('Results for \u201csoup\u201d');
  });

  test('searching for nothing stays on the home page', async ({ app, page }) => {
    await app.open('#/');
    await app.search('   ');
    expect(await app.hash()).toBe('#/');
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(page.getByRole('region', { name: 'Browse by tag' })).toBeVisible();
  });

  test('a tag on the home page searches for that tag', async ({ app, page }) => {
    await app.open('#/');
    await app.tagLink('Soup').click();
    await expect(page).toHaveURL(/#\/search\/Soup$/);
    await expect(app.h1).toHaveText('Results for \u201cSoup\u201d');
    await expect(app.cardTitles()).toHaveText(['Tomato basil soup', 'Three bean chili']);
  });
});

test.describe('the results page', () => {
  test('groups results: recipes by name, then by tag, then by ingredient', async ({ app }) => {
    await app.open('#/search/bak');
    await expect(app.results.getByText('4 recipes', { exact: true })).toBeVisible();
    await expect(app.groupHeadings()).toHaveText(['Recipes', 'Tagged Baking', 'Made with bak']);

    await expect(app.cardTitles(app.resultGroup('Recipes'))).toHaveText(['Baked potato bar']);
    await expect(app.cardTitles(app.resultGroup('Tagged Baking'))).toHaveText(['Jalape\u00f1o cornbread', 'Mixed berry crisp']);
    await expect(app.cardTitles(app.resultGroup('Made with bak'))).toHaveText(['Bu\u00f1uelos']);

    await expect(app.resultGroup('Recipes')).toContainText('Count: 1');
    await expect(app.resultGroup('Tagged Baking')).toContainText('Count: 2');
    await expect(app.resultGroup('Made with bak')).toContainText('Count: 1');
  });

  test('leaves out the groups that have no results', async ({ app }) => {
    await app.open('#/search/tomato');
    await expect(app.groupHeadings()).toHaveText(['Recipes', 'Made with tomato']);
    await app.go('#/search/quick');
    await expect(app.groupHeadings()).toHaveText(['Tagged Quick']);
    await expect(app.cardTitles()).toHaveCount(7);
  });

  test('ranks a title that starts with the query above one that merely contains it', async ({ app }) => {
    await app.open('#/search/tomato');
    await expect(app.cardTitles(app.resultGroup('Recipes'))).toHaveText(['Tomato basil soup', 'Cucumber tomato salad']);
  });

  test('shows the matching ingredient lines with the matching word highlighted', async ({ app }) => {
    await app.open('#/search/tomato');
    const chili = app.card('Three bean chili');
    const lines = chili.getByRole('list', { name: 'Matching ingredients' });
    await expect(lines.getByRole('listitem')).toHaveText(['1 can diced tomatoes']);
    await expect(lines.locator('mark')).toHaveText(['tomatoes']);
    /* Title matches need no ingredient lines. */
    await expect(app.card('Tomato basil soup').getByRole('list', { name: 'Matching ingredients' })).toHaveCount(0);
  });

  test('highlights every query word, each on its own line when no line has them all', async ({ app }) => {
    await app.open('#/search/' + encodeURIComponent('lemon garlic'));
    const lines = app.card('Lemon herb roast chicken').getByRole('list', { name: 'Matching ingredients' });
    await expect(lines.getByRole('listitem')).toHaveText(['2 lemons', '4 cloves garlic']);
    await expect(lines.locator('mark')).toHaveText(['lemons', 'garlic']);
  });

  test('every word of the query must match', async ({ app }) => {
    await app.open('#/search/' + encodeURIComponent('tomato basil'));
    await expect(app.cardTitles()).toHaveText(['Tomato basil soup']);
    await app.go('#/search/' + encodeURIComponent('tomato pineapple'));
    await expect(app.results.getByRole('heading', { name: 'Nothing in the box for that yet' })).toBeVisible();
  });

  test('singular and plural find the same recipes', async ({ app }) => {
    await app.open('#/search/bean');
    await expect(app.cardTitles()).toHaveText(['Garlic green beans', 'Three bean chili']);
    await app.go('#/search/beans');
    await expect(app.h1).toHaveText('Results for \u201cbeans\u201d');
    await expect(app.cardTitles()).toHaveText(['Garlic green beans', 'Three bean chili']);
    await app.go('#/search/berries');
    await expect(app.cardTitles()).toHaveText(['Mixed berry crisp', 'Overnight oats']);
  });

  test('accents do not matter', async ({ app }) => {
    await app.open('#/search/bunuelos');
    await expect(app.cardTitles()).toHaveText(['Bu\u00f1uelos']);
    await app.go('#/search/jalapenos');
    await expect(app.cardTitles()).toHaveText(['Jalape\u00f1o cornbread']);
  });

  test('a query of several words is encoded in the address and survives a reload', async ({ app, page }) => {
    await app.open('#/');
    await app.search('green beans');
    await expect(page).toHaveURL(/#\/search\/green%20beans$/);
    await expect(app.cardTitles()).toHaveText(['Garlic green beans']);

    await page.reload();
    await app.ready();
    await expect(app.h1).toHaveText('Results for \u201cgreen beans\u201d');
    await expect(app.searchBox).toHaveValue('green beans');
    await expect(app.cardTitles()).toHaveText(['Garlic green beans']);
  });

  test('typing a new query updates the results in place, and Enter updates the address', async ({ app, page }) => {
    await app.open('#/search/tomato');
    await app.searchBox.fill('oats');
    await expect(app.h1).toHaveText('Results for \u201coats\u201d');
    await expect(app.cardTitles()).toHaveText(['Overnight oats', 'Mixed berry crisp']);
    expect(await app.hash()).toBe('#/search/tomato');

    await app.searchBox.press('Enter');
    await expect(page).toHaveURL(/#\/search\/oats$/);
    await expect(page).toHaveTitle('oats, Search, Menu Plan');
  });

  test('says so when nothing matches, and offers to add the recipe', async ({ app }) => {
    await app.open('#/search/zzzz');
    await expect(app.h1).toHaveText('Results for \u201czzzz\u201d');
    await expect(app.results.getByRole('heading', { name: 'Nothing in the box for that yet' })).toBeVisible();
    await expect(app.results.getByText('Check the spelling, or try a single ingredient.')).toBeVisible();
    await expect(app.results.getByRole('link', { name: 'Add recipe' })).toHaveAttribute('href', '#/new');
    await expect(app.cardTitles()).toHaveCount(0);
    await expect(app.status).toHaveText('No recipes found');
  });

  test('the no-results message on the home page names what was typed', async ({ app }) => {
    await app.open('#/');
    await app.searchBox.fill('zzzz');
    await expect(app.results.getByRole('heading', { name: 'Nothing in the box for \u201czzzz\u201d yet' })).toBeVisible();
  });

  test('offers close matches for a typo, clearly marked as not exact', async ({ app }) => {
    await app.open('#/search/chikcen');
    await expect(app.results.getByText('No exact matches. These are close.')).toBeVisible();
    await expect(app.groupHeadings()).toHaveText(['Close matches']);
    await expect(app.cardTitles()).toHaveText(['Lemon herb roast chicken']);
    await expect(app.status).toHaveText('No exact matches, 1 close match');
  });

  test('with no query, asks what to look for and offers the most used tags', async ({ app }) => {
    await app.open('#/search/');
    await expect(app.h1).toHaveText('Search');
    await expect(app.results.getByRole('heading', { name: 'What are you looking for?' })).toBeVisible();
    await expect(app.results.getByRole('link')).toHaveText(['Dinner', 'Quick', 'Vegetarian', 'Gluten-free', 'Side', 'Baking', 'Dessert', 'Soup']);
  });

  test('a result opens its recipe', async ({ app, page }) => {
    await app.open('#/search/tomato');
    await app.card('Cucumber tomato salad').getByRole('link', { name: 'Cucumber tomato salad' }).click();
    await expect(page).toHaveURL(/#\/recipe\/demo-cucumber-tomato-salad$/);
    await expect(app.h1).toHaveText('Cucumber tomato salad');
  });

  test('going back from a recipe opened out of live results returns to those results', async ({ app, page }) => {
    await app.open('#/');
    await app.searchBox.fill('tom');
    await app.card('Tomato basil soup').getByRole('link', { name: 'Tomato basil soup' }).click();
    await expect(app.h1).toHaveText('Tomato basil soup');

    await page.goBack();
    await expect(page).toHaveURL(/#\/search\/tom$/);
    await expect(app.searchBox).toHaveValue('tom');
    await expect(app.cardTitles()).toHaveText(['Tomato basil soup', 'Cucumber tomato salad', 'Three bean chili']);
  });

  test('shows a query that contains markup as plain text', async ({ app, page }) => {
    const hostile = '<img src=x onerror="window.__pwned=1"> <script>window.__pwned=1</script>';
    await app.open('#/search/' + encodeURIComponent(hostile));
    await expect(app.h1).toHaveText('Results for \u201c' + hostile + '\u201d');
    await expect(page).toHaveTitle(hostile + ', Search, Menu Plan');
    await expect(app.searchBox).toHaveValue(hostile);
    await expect(app.main.locator('img, script')).toHaveCount(0);
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  });
});
