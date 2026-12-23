/* Getting around: the Recipes and Menu tabs, the brand link, browser history,
   the account menu, and signing out and in. Runs on both screen sizes. */

import { test, expect } from './fixtures.js';

test.describe('main navigation', () => {
  test('Recipes and Menu are both on screen, with the current one marked', async ({ app }) => {
    await app.open('#/');
    await expect(app.navLink('Recipes')).toBeInViewport();
    await expect(app.navLink('Menu')).toBeInViewport();
    await expect(app.navLink('Recipes')).toHaveAttribute('aria-current', 'page');
    await expect(app.navLink('Recipes')).toHaveClass(/is-active/);
    await expect(app.navLink('Menu')).not.toHaveAttribute('aria-current');
    await expect(app.navLink('Menu')).not.toHaveClass(/is-active/);
  });

  test('Menu opens the menu and Recipes comes back', async ({ app, page }) => {
    await app.open('#/');
    await app.navLink('Menu').click();
    await expect(page).toHaveURL(/#\/menu$/);
    await expect(app.h1).toHaveText("This week's menu");
    await expect(page).toHaveTitle('Menu, Menu Plan');
    await expect(app.navLink('Menu')).toHaveAttribute('aria-current', 'page');
    await expect(app.navLink('Recipes')).not.toHaveAttribute('aria-current');

    await app.navLink('Recipes').click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(app.h1).toHaveText('Find a recipe');
    await expect(page).toHaveTitle('Menu Plan');
    await expect(app.navLink('Recipes')).toHaveAttribute('aria-current', 'page');
  });

  test('the navigation stays on screen at the bottom of a long page', async ({ app, page }) => {
    await app.open('#/all');
    await app.card('Weeknight veggie stir-fry').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const pinned = await page.evaluate(() => getComputedStyle(document.getElementById('nav')).position === 'fixed');
    /* On a phone the tabs are pinned to the bottom edge; on a desktop they sit in the header. */
    if (pinned) {
      await expect(app.navLink('Recipes')).toBeInViewport();
      await expect(app.navLink('Menu')).toBeInViewport();
    }
    await app.go('#/menu');
    await expect(app.h1).toHaveText("This week's menu");
  });

  test('the pinned phone navigation never covers the end of the page', async ({ app, page, isPhone }) => {
    test.skip(!isPhone, 'the tabs are only pinned to the bottom edge on a phone');
    await app.open('#/menu');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = app.lunchSlot('Fruit');
    await expect(last).toBeInViewport({ ratio: 1 });
    const [navBox, lastBox] = [await page.locator('#nav').boundingBox(), await last.boundingBox()];
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(navBox.y);
  });

  test('deeper pages keep their tab lit without claiming to be the current page', async ({ app }) => {
    await app.open('#/recipe/demo-taco-night');
    await expect(app.navLink('Recipes')).toHaveClass(/is-active/);
    await expect(app.navLink('Recipes')).not.toHaveAttribute('aria-current');

    await app.go('#/menu/2026-05-18');
    await expect(app.navLink('Menu')).toHaveClass(/is-active/);
    await expect(app.navLink('Menu')).not.toHaveAttribute('aria-current');
    await expect(app.navLink('Recipes')).not.toHaveClass(/is-active/);
  });

  test('the Menu tab always opens the current week', async ({ app, page }) => {
    await app.open('#/menu/2026-06-15');
    await expect(app.h1).toHaveText('Week of June 15');
    await app.navLink('Menu').click();
    await expect(page).toHaveURL(/#\/menu$/);
    await expect(app.h1).toHaveText("This week's menu");
  });

  test('the name in the header leads home from anywhere', async ({ app, page }) => {
    await app.open('#/menu');
    await page.getByRole('banner').getByRole('link', { name: 'Menu Plan' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(app.h1).toHaveText('Find a recipe');
  });

  test('the browser Back and Forward buttons walk through the pages visited', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('link', { name: 'All recipes' }).click();
    await expect(app.h1).toHaveText('All recipes');
    await app.card('Overnight oats').getByRole('link').click();
    await expect(app.h1).toHaveText('Overnight oats');
    await app.navLink('Menu').click();
    await expect(app.h1).toHaveText("This week's menu");

    await page.goBack();
    await expect(app.h1).toHaveText('Overnight oats');
    await page.goBack();
    await expect(app.h1).toHaveText('All recipes');
    await page.goBack();
    await expect(app.h1).toHaveText('Find a recipe');
    await page.goForward();
    await expect(app.h1).toHaveText('All recipes');
    await expect(page).toHaveTitle('All recipes, Menu Plan');
  });

  test('a new page starts at the top, and Back returns to where the list was scrolled', async ({ app, page }) => {
    await app.open('#/all');
    /* Opened from the keyboard, so the test itself never scrolls between measuring and leaving. */
    const link = app.card('Weeknight veggie stir-fry').getByRole('link');
    await link.focus();
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(200);

    await page.keyboard.press('Enter');
    await expect(app.h1).toHaveText('Weeknight veggie stir-fry');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

    await page.goBack();
    await expect(app.h1).toHaveText('All recipes');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  for (const hash of ['#/nonsense', '#/recipe', '#/recipe/', '#nothing', '#/%E0%A4%A', '']) {
    test(`an address the app does not know ("${hash}") shows the home page`, async ({ app }) => {
      await app.open(hash);
      await expect(app.h1).toHaveText('Find a recipe');
      await expect(app.navLink('Recipes')).toHaveAttribute('aria-current', 'page');
    });
  }

  test('moving to another page puts the keyboard focus on the new content', async ({ app, page }) => {
    await app.open('#/');
    await app.navLink('Menu').click();
    await expect(app.h1).toHaveText("This week's menu");
    await expect(app.main).toBeFocused();
    await page.getByRole('link', { name: 'Next week' }).focus();
    await app.go('#/all');
    await expect(app.main).toBeFocused();
  });

  test('the skip link jumps past the header to the content', async ({ app, page }) => {
    await app.open('#/all');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await skip.focus();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(app.main).toBeFocused();
    expect(await app.hash()).toBe('#/all');
  });
});

test.describe('account menu', () => {
  test('shows who is signed in', async ({ app, page }) => {
    await app.open('#/');
    const button = page.getByRole('button', { name: 'Account' });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeHidden();

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#account-name')).toHaveText('Demo cook');
    await expect(page.locator('#account-email')).toHaveText('demo@example.com');
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.locator('#account-menu')).toBeInViewport({ ratio: 1 });
  });

  test('closes with Escape, with a click elsewhere, and when the page changes', async ({ app, page }) => {
    await app.open('#/');
    const button = page.getByRole('button', { name: 'Account' });
    const menu = page.locator('#account-menu');

    await button.click();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-expanded', 'false');

    await button.click();
    await page.getByRole('heading', { name: 'Browse by tag' }).click();
    await expect(menu).toBeHidden();

    await button.click();
    await button.click();
    await expect(menu).toBeHidden();

    await button.click();
    await expect(menu).toBeVisible();
    await app.go('#/menu');
    await expect(menu).toBeHidden();
  });
});

test.describe('signing out and in', () => {
  test('signing out shows the sign-in screen and hides everything else', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();

    await expect(app.h1).toHaveText('Menu Plan');
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByText('Private. Only accounts on the list can open it.')).toBeVisible();
    await expect(page).toHaveTitle('Menu Plan');
    await expect(app.mainNav).toBeHidden();
    await expect(page.getByRole('button', { name: 'Account' })).toBeHidden();
    await expect(app.demoNotice).toBeHidden();
    await expect(app.searchBox).toHaveCount(0);
    await expect(page.getByRole('article')).toHaveCount(0);
  });

  test('signed out, no address shows any recipes or the menu', async ({ app, page }) => {
    await app.open('#/');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();

    for (const hash of ['#/all', '#/recipe/demo-taco-night', '#/menu', '#/search/tomato']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await expect(app.h1).toHaveText('Menu Plan');
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
      await expect(app.main).not.toContainText(/Taco night|Tomato basil soup|Three bean chili/);
    }
  });

  test('signing in again opens the page the address asks for', async ({ app, page }) => {
    await app.open('#/menu');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Sign in with Google' }).click();

    await expect(app.h1).toHaveText("This week's menu");
    await expect(app.demoNotice).toBeVisible();
    await expect(app.navLink('Menu')).toHaveAttribute('aria-current', 'page');
    await expect(app.day('Wednesday')).toContainText('Three bean chili');
    await expect(app.main).toBeFocused();
  });

  test('unsaved recipe drafts do not survive signing out', async ({ app, page }) => {
    await app.open('#/new');
    await app.titleField.fill('Private draft');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
    await expect(app.h1).toHaveText('Add a recipe');
    await expect(app.titleField).toHaveValue('');
    await expect(page.getByText('These are your unsaved changes')).toHaveCount(0);
  });
});
