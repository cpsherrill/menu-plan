/* Checks that hold for every page: one main heading, a title that says where you are,
   no sideways scrolling, and an automated accessibility pass. Each runs at both screen sizes. */

import { test, expect, ROUTES } from './fixtures.js';

const LONG_LINK = 'https://www.example.com/recipes/2026/05/a-very-long-address-that-has-no-spaces-anywhere-in-it-at-all/print?utm_source=newsletter';
const LONG_WORD = 'Rindfleischetikettierungsueberwachungsaufgabenuebertragungsgesetz';

/* States a page can be put into, beyond what an address alone shows. */
const STATES = [
  {
    name: 'home with live search results',
    hash: '#/',
    setup: async ({ app }) => {
      await app.searchBox.fill('garlic');
      await expect(app.cardTitles()).toHaveCount(4);
    },
  },
  {
    name: 'menu with a day being edited',
    hash: '#/menu',
    setup: async ({ app }) => { await app.editDay('Wednesday'); },
  },
  {
    name: 'menu with the extras being edited',
    hash: '#/menu',
    setup: async ({ app }) => {
      await app.also.getByRole('button', { name: 'Edit also this week' }).click();
      await expect(app.also.getByRole('textbox')).toBeVisible();
    },
  },
  {
    name: 'menu with the lunch options being edited',
    hash: '#/menu',
    setup: async ({ app }) => {
      await app.lunch.getByRole('button', { name: 'Edit options' }).click();
      await expect(app.lunch.getByRole('textbox')).toHaveCount(4);
    },
  },
  {
    name: 'menu with a full lunch box',
    hash: '#/menu',
    setup: async ({ app }) => {
      for (const option of ['Whole wheat roll', 'Sunflower butter', 'Broccoli trees', 'Orange wedges']) await app.lunchOption(option).click();
      await expect(app.lunchProgress).toHaveText('All 4 picked. Lunch is ready.');
    },
  },
  {
    name: 'recipe form with errors',
    hash: '#/new',
    setup: async ({ app, page }) => {
      await app.fillRecipe({ minutes: 'soon', sourceUrl: 'nowhere' });
      await page.getByRole('button', { name: 'Save recipe' }).click();
      await expect(page.locator('#f-sourceUrl-err')).toBeVisible();
    },
  },
  {
    name: 'recipe form with unsaved changes restored',
    hash: '#/new',
    setup: async ({ app, page }) => {
      await app.titleField.fill('Half written');
      await app.go('#/all');
      await app.go('#/new');
      await expect(page.getByText('These are your unsaved changes')).toBeVisible();
    },
  },
  {
    name: 'edit form asking whether to delete',
    hash: '#/recipe/demo-three-bean-chili/edit',
    setup: async ({ page }) => {
      await page.getByRole('button', { name: 'Delete recipe' }).click();
      await expect(page.getByRole('button', { name: 'Yes, delete it' })).toBeVisible();
    },
  },
  {
    name: 'account menu open',
    hash: '#/',
    setup: async ({ page }) => {
      await page.getByRole('button', { name: 'Account' }).click();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    },
  },
  {
    name: 'sign-in screen',
    hash: '#/',
    setup: async ({ page }) => {
      await page.getByRole('button', { name: 'Account' }).click();
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    },
  },
];

test.describe('every route', () => {
  for (const route of ROUTES) {
    test(`${route.name} (${route.hash}): one main heading and a fitting title`, async ({ app, page }) => {
      await app.open(route.hash);
      await expect(app.h1).toHaveCount(1);
      await expect(app.h1).toHaveText(route.h1);
      await expect(page).toHaveTitle(route.title);
      await expect(app.main.getByRole('heading', { level: 1 })).toHaveCount(1);
    });

    test(`${route.name} (${route.hash}): fits the screen without sideways scrolling`, async ({ app }) => {
      await app.open(route.hash);
      await app.expectNoSidewaysScroll();
    });
  }

  test('the title follows the page as it changes', async ({ app, page }) => {
    await app.open('#/');
    for (const route of ROUTES) {
      await app.go(route.hash);
      await expect(app.h1).toHaveText(route.h1);
      await expect(page).toHaveTitle(route.title);
      await expect(app.h1).toHaveCount(1);
    }
  });

  test('headings never skip a level', async ({ app, page }) => {
    await app.open('#/');
    for (const route of ROUTES) {
      await app.go(route.hash);
      await expect(app.h1).toHaveText(route.h1);
      const levels = await page.getByRole('heading').evaluateAll((list) => list.map((h) => Number(h.tagName.slice(1))));
      expect(levels[0], route.name + ' starts with the main heading').toBe(1);
      for (let i = 1; i < levels.length; i += 1) {
        expect(levels[i] - levels[i - 1], `${route.name}: h${levels[i - 1]} followed by h${levels[i]}`).toBeLessThanOrEqual(1);
      }
    }
  });

  test('the page declares its language, a main landmark and a labelled navigation', async ({ app, page }) => {
    await app.open('#/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('navigation')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});

test.describe('every state', () => {
  for (const state of STATES) {
    test(`${state.name}: one main heading, no sideways scrolling`, async ({ app, page }) => {
      await app.open(state.hash);
      await state.setup({ app, page });
      await expect(app.h1).toHaveCount(1);
      await app.expectNoSidewaysScroll();
    });
  }
});

test.describe('long text', () => {
  test('a pasted link or a very long word wraps instead of widening the page', async ({ app, page }) => {
    await app.open('#/');
    await app.addRecipe({
      title: 'Pie ' + LONG_WORD,
      tags: 'Dessert',
      servings: 'enough for ' + LONG_WORD,
      source: LONG_WORD,
      sourceUrl: 'https://www.example.com/pie',
      ingredients: '1 crust from ' + LONG_LINK + '\nFilling:\n' + LONG_LINK,
      steps: 'Follow ' + LONG_LINK + '\n' + LONG_LINK,
      notes: 'See ' + LONG_LINK,
    });
    await app.expectNoSidewaysScroll();

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(app.h1).toHaveText('Edit recipe');
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    await app.expectNoSidewaysScroll();

    await app.go('#/all');
    await expect(app.cardTitles()).toHaveCount(15);
    await app.expectNoSidewaysScroll();

    await app.go('#/search/' + encodeURIComponent(LONG_LINK));
    await expect(app.cardTitles()).toHaveCount(1);
    await app.expectNoSidewaysScroll();

    await app.go('#/search/' + encodeURIComponent(LONG_WORD + 'x'));
    await expect(app.results.getByRole('heading', { level: 2 })).toBeVisible();
    await app.expectNoSidewaysScroll();

    await app.go('#/menu');
    await app.planDay('Wednesday', { dinner: 'Pie ' + LONG_WORD + ', ' + LONG_LINK + ', salad' });
    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    await app.also.getByRole('textbox').fill(LONG_LINK);
    await app.also.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(app.also.getByRole('listitem')).toHaveCount(1);
    await app.expectNoSidewaysScroll();

    await app.go('#/');
    await expect(page.getByRole('region', { name: "This week's dinners" })).toContainText(LONG_WORD);
    await app.expectNoSidewaysScroll();
  });
});
