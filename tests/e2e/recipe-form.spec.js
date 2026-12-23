/* Writing recipes: add, validate, edit, delete. Demo data lives in memory, so every
   test starts from the same 14 sample recipes. */

import { test, expect, DEMO_TITLES } from './fixtures.js';

const FLATBREAD = {
  title: 'Test kitchen flatbread',
  tags: 'Baking, Weeknight',
  quick: 'Yes',
  minutes: '25',
  servings: '4',
  source: 'Test kitchen',
  sourceUrl: 'https://www.example.com/flatbread',
  ingredients: '2 cups flour\n1 t salt\nTopping:\n1 T olive oil',
  steps: 'Mix the dough.\nBake until golden.',
  notes: 'Good with soup.',
};

test.describe('adding a recipe', () => {
  test('the form starts empty, with the tags already in use on offer', async ({ app, page }) => {
    await app.open('#/new');
    await expect(app.h1).toHaveText('Add a recipe');
    await expect(app.titleField).toHaveValue('');
    await expect(app.titleField).toHaveAttribute('required', '');
    await expect(page.getByRole('group', { name: 'Quick to make?' }).getByRole('radio', { name: 'Not set' })).toBeChecked();
    await expect(page.getByRole('group', { name: 'Tags in use' }).getByRole('button')).toHaveText([
      'Dinner', 'Vegetarian', 'Gluten-free', 'Side', 'Baking', 'Dessert', 'Soup', 'Breakfast', 'Holiday', 'Lunch', 'Salad',
    ]);
    await expect(page.getByRole('button', { name: 'Delete recipe' })).toHaveCount(0);
  });

  test('saving shows the new recipe with everything that was typed', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe(FLATBREAD);
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page).toHaveURL(/#\/recipe\/[^/]+$/);
    await expect(app.h1).toHaveText('Test kitchen flatbread');
    await expect(page).toHaveTitle('Test kitchen flatbread, Menu Plan');
    await expect(app.status).toHaveText('Recipe saved');
    await expect(app.toast).toHaveText('Recipe saved');
    await expect(app.toast).toBeVisible();

    await expect(page.locator('.facts')).toContainText('25 min');
    await expect(page.locator('.facts .quick')).toHaveText('Quick');
    await expect(page.locator('.facts')).toContainText('Serves 4');
    await expect(page.locator('.facts').getByRole('link')).toHaveAttribute('href', 'https://www.example.com/flatbread');
    await expect(page.locator('.facts').getByRole('link')).toContainText('Test kitchen');
    await expect(page.getByRole('list', { name: 'Tags' }).getByRole('link')).toHaveText(['Baking', 'Weeknight']);

    const ingredients = page.getByRole('region', { name: 'Ingredients' });
    await expect(ingredients.getByRole('listitem')).toHaveText(['2 cups flour', '1 t salt', '1 T olive oil']);
    await expect(ingredients.getByRole('heading', { level: 3 })).toHaveText(['Topping']);
    await expect(page.getByRole('region', { name: 'Steps' }).getByRole('listitem')).toHaveText(['Mix the dough.', 'Bake until golden.']);
    await expect(page.getByRole('region', { name: 'Family notes' })).toContainText('Good with soup.');
  });

  test('the new recipe joins the list, the count, the tags and the search', async ({ app, page }) => {
    await app.open('#/');
    await app.addRecipe(FLATBREAD);

    await app.go('#/all');
    await expect(page.getByText('15 recipes, A to Z')).toBeVisible();
    await expect(app.cardTitles()).toHaveText([...DEMO_TITLES, 'Test kitchen flatbread'].sort((a, b) => a.localeCompare(b)));

    await app.go('#/');
    await expect(page.getByText('Search 15 recipes by dish or by ingredient.')).toBeVisible();
    await expect(app.tagLink('Baking')).toHaveText('Baking, 3 recipes');

    await app.searchBox.fill('flatbread');
    await expect(app.cardTitles()).toHaveText(['Test kitchen flatbread']);
    await app.searchBox.fill('olive oil');
    await expect(app.card('Test kitchen flatbread').locator('mark')).toHaveText(['olive', 'oil']);
  });

  test('a title is all a recipe needs', async ({ app, page }) => {
    await app.open('#/new');
    await app.titleField.fill('  Just   an idea  ');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(app.h1).toHaveText('Just an idea');
    await expect(page.getByRole('heading', { name: 'No recipe written down yet' })).toBeVisible();
    await expect(page.locator('.facts')).toHaveCount(0);
  });

  test('pressing Enter in the title saves the recipe', async ({ app }) => {
    await app.open('#/new');
    await app.titleField.fill('Entered by keyboard');
    await app.titleField.press('Enter');
    await expect(app.status).toHaveText('Recipe saved');
    await expect(app.h1).toHaveText('Entered by keyboard');
  });

  test('accepts a link typed without https:// and stores it with it', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ title: 'Linked', source: 'A site', sourceUrl: 'www.example.com/a-recipe' });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('.facts').getByRole('link')).toHaveAttribute('href', 'https://www.example.com/a-recipe');
  });

  test('with a link but no source name, shows the site name', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ title: 'Linked', sourceUrl: 'https://www.example.com/a-recipe?ref=1' });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('.facts').getByRole('link')).toContainText('example.com');
    await expect(page.locator('.facts').getByRole('link')).not.toContainText('www.');
  });

  test('strips step numbers that were typed by hand', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ title: 'Numbered', steps: '1. Chop.\n2) Fry.\nStep 3: Serve.' });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('region', { name: 'Steps' }).getByRole('listitem')).toHaveText(['Chop.', 'Fry.', 'Serve.']);
  });

  test('Cancel goes back without saving', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('link', { name: 'Add recipe' }).click();
    await expect(app.h1).toHaveText('Add a recipe');
    await app.titleField.fill('Never saved');
    await page.getByRole('link', { name: 'Cancel' }).click();
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(page.getByText('Search 14 recipes by dish or by ingredient.')).toBeVisible();

    await app.go('#/new');
    await expect(app.titleField).toHaveValue('');
    await expect(page.getByText('These are your unsaved changes')).toHaveCount(0);
  });
});

test.describe('recipe form validation', () => {
  test('a recipe without a title is not saved, and the title field says why', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ ingredients: '1 egg', minutes: '5' });
    await page.getByRole('button', { name: 'Save recipe' }).click();

    const error = page.locator('#f-title-err');
    await expect(error).toBeVisible();
    await expect(error).toHaveText('Give the recipe a title.');
    await expect(app.titleField).toBeFocused();
    await expect(app.titleField).toHaveAttribute('aria-invalid', 'true');
    await expect(app.titleField).toHaveAccessibleDescription('Give the recipe a title.');
    expect(await app.hash()).toBe('#/new');
    await expect(app.field('Ingredients')).toHaveValue('1 egg');

    await app.go('#/all');
    await expect(page.getByText('14 recipes, A to Z')).toBeVisible();
  });

  test('a title of spaces counts as empty', async ({ app, page }) => {
    await app.open('#/new');
    await app.titleField.fill('     ');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('#f-title-err')).toHaveText('Give the recipe a title.');
    expect(await app.hash()).toBe('#/new');
  });

  test('the error goes away as soon as the title is typed, and the recipe then saves', async ({ app, page }) => {
    await app.open('#/new');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('#f-title-err')).toBeVisible();

    await app.titleField.pressSequentially('S');
    await expect(page.locator('#f-title-err')).toBeHidden();
    await expect(app.titleField).not.toHaveAttribute('aria-invalid', 'true');

    await app.titleField.fill('Second try');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(app.h1).toHaveText('Second try');
  });

  for (const minutes of ['abc', '2.5', '-3', '10001', '1e2x']) {
    test(`minutes must be a whole number: "${minutes}" is refused`, async ({ app, page }) => {
      await app.open('#/new');
      await app.fillRecipe({ title: 'Timed', minutes });
      await page.getByRole('button', { name: 'Save recipe' }).click();
      await expect(page.locator('#f-minutes-err')).toHaveText('Use a whole number of minutes, like 45.');
      await expect(app.field('Minutes')).toBeFocused();
      await expect(app.field('Minutes')).toHaveAttribute('aria-invalid', 'true');
      /* The hint stays attached next to the error. */
      await expect(app.field('Minutes')).toHaveAccessibleDescription('Total time, start to table. Use a whole number of minutes, like 45.');
      expect(await app.hash()).toBe('#/new');
    });
  }

  for (const link of ['not a link', 'javascript:alert(1)', 'ftp://example.com/file', 'data:text/html,<script>alert(1)</script>']) {
    test(`the source link must be a web address: "${link}" is refused`, async ({ app, page }) => {
      await app.open('#/new');
      await app.fillRecipe({ title: 'Linked', sourceUrl: link });
      await page.getByRole('button', { name: 'Save recipe' }).click();
      await expect(page.locator('#f-sourceUrl-err')).toHaveText('That link does not look right. It should start with https://');
      await expect(app.field('Source link')).toBeFocused();
      expect(await app.hash()).toBe('#/new');
    });
  }

  test('reports every problem at once and puts the cursor in the first', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ minutes: 'soon', sourceUrl: 'nowhere' });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('#f-title-err')).toBeVisible();
    await expect(page.locator('#f-minutes-err')).toBeVisible();
    await expect(page.locator('#f-sourceUrl-err')).toBeVisible();
    await expect(app.titleField).toBeFocused();

    await app.titleField.fill('Fixed the title only');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('#f-title-err')).toBeHidden();
    await expect(app.field('Minutes')).toBeFocused();
  });
});

test.describe('tags on the recipe form', () => {
  test('tapping a tag adds it, tapping it again takes it away', async ({ app, page }) => {
    await app.open('#/new');
    const chips = page.getByRole('group', { name: 'Tags in use' });
    const soup = chips.getByRole('button', { name: 'Soup' });
    await expect(soup).toHaveAttribute('aria-pressed', 'false');

    await soup.click();
    await chips.getByRole('button', { name: 'Dinner' }).click();
    await expect(app.field('Tags')).toHaveValue('Soup, Dinner');
    await expect(soup).toHaveAttribute('aria-pressed', 'true');

    await soup.click();
    await expect(app.field('Tags')).toHaveValue('Dinner');
    await expect(soup).toHaveAttribute('aria-pressed', 'false');
  });

  test('typing a tag lights up its button', async ({ app, page }) => {
    await app.open('#/new');
    await app.field('Tags').fill('side, HOLIDAY, brand new');
    const chips = page.getByRole('group', { name: 'Tags in use' });
    await expect(chips.getByRole('button', { name: 'Side' })).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.getByRole('button', { name: 'Holiday' })).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.getByRole('button', { name: 'Soup' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('saves tags in the spelling already in use, without repeats or blanks', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ title: 'Tag tidy', tags: ' soup, SOUP ,, brand   new , Soup,dinner' });
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('list', { name: 'Tags' }).getByRole('link')).toHaveText(['Soup', 'brand new', 'Dinner']);
  });
});

test.describe('unsaved changes', () => {
  test('are kept when leaving the form and offered again on return', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe({ title: 'Half written', ingredients: '1 onion', quick: 'No' });
    await app.navLink('Menu').click();
    await expect(app.h1).toHaveText("This week's menu");

    await app.go('#/new');
    await expect(page.getByText('These are your unsaved changes from a moment ago.')).toBeVisible();
    await expect(app.titleField).toHaveValue('Half written');
    await expect(app.field('Ingredients')).toHaveValue('1 onion');
    await expect(page.getByRole('radio', { name: 'No', exact: true })).toBeChecked();
  });

  test('Start over throws them away', async ({ app, page }) => {
    await app.open('#/new');
    await app.titleField.fill('Half written');
    await app.navLink('Menu').click();
    await app.go('#/new');
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(app.titleField).toHaveValue('');
    await expect(app.titleField).toBeFocused();
    await expect(page.getByText('These are your unsaved changes')).toHaveCount(0);
  });

  test('are kept apart for each recipe, and gone once saved', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night/edit');
    await app.field('Family notes').fill('Half a thought');
    await app.go('#/recipe/demo-overnight-oats/edit');
    await expect(app.titleField).toHaveValue('Overnight oats');
    await expect(app.field('Family notes')).toHaveValue('');
    await expect(page.getByText('These are your unsaved changes')).toHaveCount(0);

    await app.go('#/recipe/demo-taco-night/edit');
    await expect(app.field('Family notes')).toHaveValue('Half a thought');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(app.status).toHaveText('Changes saved');
    await app.go('#/recipe/demo-taco-night/edit');
    await expect(page.getByText('These are your unsaved changes')).toHaveCount(0);
    await expect(app.field('Family notes')).toHaveValue('Half a thought');
  });
});

test.describe('editing a recipe', () => {
  test('the form opens filled in with the recipe as it is', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili/edit');
    await expect(app.h1).toHaveText('Edit recipe');
    await expect(page).toHaveTitle('Edit Three bean chili, Menu Plan');
    await expect(app.titleField).toHaveValue('Three bean chili');
    await expect(app.field('Tags')).toHaveValue('Dinner, Soup, Vegetarian, Gluten-free');
    await expect(page.getByRole('radio', { name: 'No', exact: true })).toBeChecked();
    await expect(app.field('Minutes')).toHaveValue('50');
    await expect(app.field('Servings')).toHaveValue('8');
    await expect(app.field('Source')).toHaveValue('Sample recipe');
    await expect(app.field('Source link')).toHaveValue('');
    await expect(app.field('Ingredients')).toHaveValue(/^1 can black beans\n[\s\S]*\nToppings:\nshredded cheese\nsliced avocado\ntortilla chips$/);
    await expect(app.field('Steps')).toHaveValue(/^Cook the onion until soft\./);
    await expect(app.field('Family notes')).toHaveValue('Freezes well. Double it.');
    const pressed = page.getByRole('group', { name: 'Tags in use' }).locator('[aria-pressed="true"]');
    await expect(pressed).toHaveText(['Dinner', 'Vegetarian', 'Gluten-free', 'Soup']);
  });

  test('saving shows the changed recipe and leaves the rest of it alone', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili/edit');
    await app.fillRecipe({ title: 'Four bean chili', minutes: '65', notes: 'Added chickpeas.' });
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(/#\/recipe\/demo-three-bean-chili$/);
    await expect(app.status).toHaveText('Changes saved');
    await expect(app.h1).toHaveText('Four bean chili');
    await expect(page).toHaveTitle('Four bean chili, Menu Plan');
    await expect(page.locator('.facts')).toContainText('1 hr 5 min');
    await expect(page.getByRole('region', { name: 'Family notes' })).toContainText('Added chickpeas.');
    await expect(page.getByRole('region', { name: 'Ingredients' }).getByRole('listitem')).toHaveCount(10);
    await expect(page.getByRole('list', { name: 'Tags' }).getByRole('link')).toHaveText(['Dinner', 'Soup', 'Vegetarian', 'Gluten-free']);
  });

  test('a renamed recipe is renamed everywhere: the list, the search and the menu', async ({ app, page }) => {
    await app.open('#/recipe/demo-three-bean-chili/edit');
    await app.titleField.fill('Four bean chili');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(app.h1).toHaveText('Four bean chili');

    await app.go('#/all');
    await expect(page.getByText('14 recipes, A to Z')).toBeVisible();
    await expect(app.card('Four bean chili')).toBeVisible();
    await expect(app.card('Three bean chili')).toHaveCount(0);

    await app.go('#/search/three');
    await expect(app.results.getByRole('heading', { name: 'Nothing in the box for that yet' })).toBeVisible();

    await app.go('#/menu');
    await expect(app.day('Wednesday').getByRole('link', { name: 'Four bean chili' })).toHaveAttribute('href', '#/recipe/demo-three-bean-chili');
  });

  test('clearing fields removes them from the recipe', async ({ app, page }) => {
    await app.open('#/recipe/demo-lemon-herb-chicken/edit');
    await app.fillRecipe({ tags: '', quick: 'Not set', minutes: '', servings: '', source: '', sourceUrl: '', notes: '' });
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(app.h1).toHaveText('Lemon herb roast chicken');
    await expect(page.locator('.facts')).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Tags' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Family notes' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Ingredients' }).getByRole('listitem')).toHaveCount(8);
  });

  test('an edit cannot blank the title', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night/edit');
    await app.titleField.fill('');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.locator('#f-title-err')).toHaveText('Give the recipe a title.');
    await page.getByRole('link', { name: 'Cancel' }).click();
    await expect(app.h1).toHaveText('Taco night');
  });

  test('Cancel returns to the recipe unchanged', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night');
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await app.titleField.fill('Changed my mind');
    await page.getByRole('link', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/#\/recipe\/demo-taco-night$/);
    await expect(app.h1).toHaveText('Taco night');
  });
});

test.describe('deleting a recipe', () => {
  test('asks first, naming the recipe, and puts the cursor on the safe answer', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night/edit');
    const confirm = page.getByRole('group', { name: /Delete .Taco night.\? This cannot be undone\./ });
    await expect(confirm).toBeHidden();

    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('Delete \u201cTaco night\u201d? This cannot be undone.');
    await expect(page.getByRole('button', { name: 'Delete recipe' })).toBeHidden();
    await expect(confirm.getByRole('button', { name: 'Keep it' })).toBeFocused();
    await expect(confirm.getByRole('button', { name: 'Yes, delete it' })).toBeVisible();
  });

  test('Keep it puts everything back and deletes nothing', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night/edit');
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(page.getByRole('button', { name: 'Yes, delete it' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Delete recipe' })).toBeFocused();

    await app.go('#/recipe/demo-taco-night');
    await expect(app.h1).toHaveText('Taco night');
  });

  test('Escape answers the question with no', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night/edit');
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await expect(page.getByRole('button', { name: 'Keep it' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Yes, delete it' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Delete recipe' })).toBeFocused();
  });

  test('Yes deletes the recipe and returns to the recipes', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night/edit');
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await page.getByRole('button', { name: 'Yes, delete it' }).click();

    await expect(page).toHaveURL(/#\/$/);
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(app.status).toHaveText('Deleted Taco night');
    await expect(page.getByText('Search 13 recipes by dish or by ingredient.')).toBeVisible();

    await app.go('#/all');
    await expect(app.cardTitles()).toHaveText(DEMO_TITLES.filter((title) => title !== 'Taco night'));

    await app.go('#/recipe/demo-taco-night');
    await expect(app.h1).toHaveText('That recipe is not in the box');
    await app.go('#/search/taco');
    await expect(app.results.getByRole('heading', { name: 'Nothing in the box for that yet' })).toBeVisible();
  });

  test('a deleted recipe stays on the menu as plain words', async ({ app, page }) => {
    await app.open('#/recipe/demo-taco-night/edit');
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await page.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(app.status).toHaveText('Deleted Taco night');

    await app.go('#/menu');
    await expect(app.day('Tuesday')).toContainText('Tuesday, May 12: Taco night');
    await expect(app.day('Tuesday').getByRole('link')).toHaveCount(0);
  });
});

test.describe('hostile text in a recipe', () => {
  const HOSTILE = {
    title: '<img src=x onerror="window.__pwned=1"> pie',
    tags: '<b>bold</b>, "quoted"',
    servings: '<i>4</i>',
    source: '<a href="javascript:window.__pwned=1">click</a>',
    ingredients: '<script>window.__pwned=1</script>\n<u>Sub</u>:\n1 cup "sugar" & spice',
    steps: '<iframe srcdoc="<script>parent.__pwned=1</script>"></iframe>',
    notes: '"><svg onload="window.__pwned=1">',
  };

  test('is shown as text on every page that shows it, and never runs', async ({ app, page }) => {
    await app.open('#/new');
    await app.fillRecipe(HOSTILE);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(app.status).toHaveText('Recipe saved');

    await expect(app.h1).toHaveText(HOSTILE.title);
    await expect(page.getByRole('list', { name: 'Tags' }).getByRole('link')).toHaveText(['<b>bold</b>', '"quoted"']);
    await expect(page.getByRole('region', { name: 'Ingredients' }).getByRole('listitem')).toHaveText(['<script>window.__pwned=1</script>', '1 cup "sugar" & spice']);
    await expect(page.getByRole('region', { name: 'Ingredients' }).getByRole('heading', { level: 3 })).toHaveText(['<u>Sub</u>']);
    await expect(page.getByRole('region', { name: 'Steps' }).getByRole('listitem')).toHaveText([HOSTILE.steps]);
    await expect(page.getByRole('region', { name: 'Family notes' }).locator('p')).toHaveText(HOSTILE.notes);
    await expect(page.locator('.facts')).toContainText(HOSTILE.source);
    await expect(page.locator('.facts').getByRole('link')).toHaveCount(0);
    const injected = 'img, script, iframe, b, i, u, svg[onload], a[href^="javascript"]';
    await expect(app.main.locator(injected)).toHaveCount(0);

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(app.titleField).toHaveValue(HOSTILE.title);
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await expect(page.getByRole('group', { name: /^Delete/ })).toContainText('Delete \u201c' + HOSTILE.title + '\u201d?');
    await expect(app.main.locator(injected)).toHaveCount(0);

    await app.go('#/all');
    await expect(app.card(HOSTILE.title)).toContainText(HOSTILE.notes);
    await expect(app.main.locator(injected)).toHaveCount(0);

    await app.go('#/search/' + encodeURIComponent('sugar'));
    await expect(app.card(HOSTILE.title).getByRole('list', { name: 'Matching ingredients' }).getByRole('listitem')).toHaveText(['1 cup "sugar" & spice']);
    await expect(app.main.locator(injected)).toHaveCount(0);

    await app.go('#/search/' + encodeURIComponent('<b>bold</b>'));
    await expect(app.groupHeadings()).toHaveText(['Tagged <b>bold</b>']);
    await expect(app.main.locator(injected)).toHaveCount(0);

    await app.go('#/menu');
    await app.planDay('Friday', { dinner: HOSTILE.title, sides: '<b>side</b>' });
    await expect(app.day('Friday').getByRole('link', { name: HOSTILE.title })).toBeVisible();
    await expect(app.day('Friday')).toContainText('with <b>side</b>');
    await expect(app.main.locator(injected)).toHaveCount(0);

    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  });
});
