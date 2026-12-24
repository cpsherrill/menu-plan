/* School lunches: one pick per group for each school day, and editing the options. */

import { test, expect, NEXT_WEEK, LAST_WEEK } from './fixtures.js';

const GROUPS = ['Carb', 'Protein', 'Vegetable', 'Fruit'];

test.describe('school lunches', () => {
  test('offers the options in four groups, for the five school days', async ({ app }) => {
    await app.open('#/menu');
    await expect(app.lunch.getByRole('heading', { name: 'School lunches' })).toBeVisible();
    await expect(app.lunch.getByRole('radio')).toHaveCount(5);
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) await expect(app.lunchDay(day)).toBeVisible();
    for (const group of GROUPS) await expect(app.lunchGroup(group).getByRole('button')).toHaveCount(5);
    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveText(['Tortilla wrap', 'Whole wheat roll', 'Pasta salad', 'Popcorn', 'Rice cakes']);
  });

  test('starts on today with an empty lunch box', async ({ app }) => {
    await app.open('#/menu');
    await expect(app.lunchDay('Wednesday')).toBeChecked();
    await expect(app.lunchBox.getByRole('heading')).toHaveText("Wednesday's lunch box");
    await expect(app.lunchProgress).toHaveText('0 of 4 picked');
    for (const group of GROUPS) await expect(app.lunchSlot(group)).toContainText('Not picked yet');
    await expect(app.lunch.locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(app.lunch.getByRole('button', { name: 'Start over' })).toHaveCount(0);
  });

  test('picking an option fills its slot in the lunch box', async ({ app }) => {
    await app.open('#/menu');
    await app.lunchOption('Pasta salad').click();
    await expect(app.lunchOption('Pasta salad')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.lunchSlot('Carb')).toContainText('Pasta salad');
    await expect(app.lunchProgress).toHaveText('1 of 4 picked');
    await expect(app.lunchSlot('Protein')).toContainText('Not picked yet');
    await expect(app.lunchOption('Pasta salad')).toBeFocused();
  });

  test('a second pick in the same group replaces the first', async ({ app }) => {
    await app.open('#/menu');
    await app.lunchOption('Pasta salad').click();
    await app.lunchOption('Popcorn').click();
    await expect(app.lunchOption('Popcorn')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.lunchOption('Pasta salad')).toHaveAttribute('aria-pressed', 'false');
    await expect(app.lunchGroup('Carb').locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(app.lunchSlot('Carb')).toContainText('Popcorn');
    await expect(app.lunchProgress).toHaveText('1 of 4 picked');
  });

  test('picking the chosen option again clears it', async ({ app }) => {
    await app.open('#/menu');
    await app.lunchOption('Edamame').click();
    await expect(app.lunchSlot('Protein')).toContainText('Edamame');
    await app.lunchOption('Edamame').click();
    await expect(app.lunchOption('Edamame')).toHaveAttribute('aria-pressed', 'false');
    await expect(app.lunchSlot('Protein')).toContainText('Not picked yet');
    await expect(app.lunchProgress).toHaveText('0 of 4 picked');
  });

  test('one pick from each group makes the lunch ready and ticks the day', async ({ app }) => {
    await app.open('#/menu');
    for (const option of ['Rice cakes', 'String cheese', 'Corn', 'Raisins']) await app.lunchOption(option).click();
    await expect(app.lunchProgress).toHaveText('All 4 picked. Lunch is ready.');
    await expect(app.lunchBox.getByRole('listitem')).toHaveText(['CarbRice cakes', 'ProteinString cheese', 'VegetableCorn', 'FruitRaisins']);
    await expect(app.lunch.getByRole('radio', { name: 'Wednesday, all picked' })).toBeChecked();
    await expect(app.lunch.getByRole('radio', { name: /all picked/ })).toHaveCount(1);
  });

  test('each day has its own picks', async ({ app }) => {
    await app.open('#/menu');
    await app.lunchOption('Popcorn').click();
    await expect(app.lunchProgress).toHaveText('1 of 4 picked');

    await app.lunchDay('Monday').check();
    await expect(app.lunchBox.getByRole('heading')).toHaveText("Monday's lunch box");
    await expect(app.lunchProgress).toHaveText('2 of 4 picked');
    await expect(app.lunchSlot('Carb')).toContainText('Tortilla wrap');
    await expect(app.lunchSlot('Fruit')).toContainText('Orange wedges');
    await expect(app.lunch.locator('[aria-pressed="true"]')).toHaveText(['Tortilla wrap', 'Orange wedges']);

    await app.lunchDay('Friday').check();
    await expect(app.lunchBox.getByRole('heading')).toHaveText("Friday's lunch box");
    await expect(app.lunchProgress).toHaveText('0 of 4 picked');

    await app.lunchDay('Wednesday').check();
    await expect(app.lunch.locator('[aria-pressed="true"]')).toHaveText(['Popcorn']);
  });

  test('the days can be stepped through with the arrow keys', async ({ app, page }) => {
    await app.open('#/menu');
    await app.lunchDay('Wednesday').focus();
    await page.keyboard.press('ArrowRight');
    await expect(app.lunchDay('Thursday')).toBeChecked();
    await expect(app.lunchDay('Thursday')).toBeFocused();
    await expect(app.lunchBox.getByRole('heading')).toHaveText("Thursday's lunch box");
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(app.lunchDay('Tuesday')).toBeChecked();
    await expect(app.lunchDay('Tuesday')).toBeFocused();
  });

  test('Start over clears the day being looked at and no other', async ({ app }) => {
    await app.open('#/menu');
    await app.lunchOption('Popcorn').click();
    await app.lunchDay('Monday').check();
    await expect(app.lunchProgress).toHaveText('2 of 4 picked');

    await app.lunch.getByRole('button', { name: 'Start over' }).click();
    await expect(app.lunchProgress).toHaveText('0 of 4 picked');
    await expect(app.lunch.locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(app.lunch.getByRole('button', { name: 'Start over' })).toHaveCount(0);

    await app.lunchDay('Wednesday').check();
    await expect(app.lunchSlot('Carb')).toContainText('Popcorn');
  });

  test('picks are still there after visiting another page', async ({ app }) => {
    await app.open('#/menu');
    await app.lunchOption('Blueberries').click();
    await expect(app.lunchSlot('Fruit')).toContainText('Blueberries');
    await app.navLink('Recipes').click();
    await expect(app.h1).toHaveText('Find a recipe');
    await app.navLink('Menu').click();
    await expect(app.lunchDay('Wednesday')).toBeChecked();
    await expect(app.lunchSlot('Fruit')).toContainText('Blueberries');
  });

  test('picking a lunch does not disturb the dinners or an open day editor', async ({ app }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Friday');
    await editor.dinner.fill('Half typed');
    await app.lunchOption('Corn').click();
    await expect(app.lunchSlot('Vegetable')).toContainText('Corn');
    await expect(editor.dinner).toHaveValue('Half typed');
    await expect(app.day('Monday')).toContainText('Weeknight veggie stir-fry');
  });
});

test.describe('editing the lunch options', () => {
  const optionsBox = (app, group) => app.lunch.getByRole('textbox', { name: group, exact: true });

  test('each group is edited as one option per line', async ({ app }) => {
    await app.open('#/menu');
    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await expect(app.lunch.getByRole('heading', { name: 'School lunch options' })).toBeVisible();
    await expect(app.lunch.getByRole('textbox')).toHaveCount(4);
    await expect(optionsBox(app, 'Carb')).toBeFocused();
    await expect(optionsBox(app, 'Carb')).toHaveValue('Tortilla wrap\nWhole wheat roll\nPasta salad\nPopcorn\nRice cakes');
    await expect(optionsBox(app, 'Fruit')).toHaveValue('Orange wedges\nPear slices\nBlueberries\nMelon cubes\nRaisins');
  });

  test('saved options replace the old ones, without blanks or repeats', async ({ app }) => {
    await app.open('#/menu');
    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await optionsBox(app, 'Carb').fill('Bagel\n\n  Crackers  \nBagel\nTortilla wrap\n');
    await app.lunch.getByRole('button', { name: 'Save options' }).click();

    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveText(['Bagel', 'Crackers', 'Tortilla wrap']);
    await expect(app.lunchGroup('Protein').getByRole('button')).toHaveCount(5);
    await expect(app.lunch.locator('textarea')).toHaveCount(0);
    await expect(app.lunch.getByRole('button', { name: 'Edit options' })).toBeFocused();

    await app.lunchOption('Bagel').click();
    await expect(app.lunchSlot('Carb')).toContainText('Bagel');
  });

  test('a pick whose option was removed is dropped, the others are kept', async ({ app }) => {
    await app.open('#/menu');
    await app.lunchDay('Monday').check();
    await expect(app.lunchProgress).toHaveText('2 of 4 picked');

    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await optionsBox(app, 'Fruit').fill('Pear slices\nGrapes');
    await app.lunch.getByRole('button', { name: 'Save options' }).click();

    await expect(app.lunchDay('Monday')).toBeChecked();
    await expect(app.lunchSlot('Fruit')).toContainText('Not picked yet');
    await expect(app.lunchSlot('Carb')).toContainText('Tortilla wrap');
    await expect(app.lunchProgress).toHaveText('1 of 4 picked');
  });

  test('a group with no options says so and does not count toward a full lunch box', async ({ app }) => {
    await app.open('#/menu');
    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await optionsBox(app, 'Vegetable').fill('');
    await app.lunch.getByRole('button', { name: 'Save options' }).click();

    await expect(app.lunchGroup('Vegetable')).toContainText('No options yet. Use Edit options to add some.');
    await expect(app.lunchGroup('Vegetable').getByRole('button')).toHaveCount(0);
    await expect(app.lunchProgress).toHaveText('0 of 3 picked');
    for (const option of ['Popcorn', 'Edamame', 'Raisins']) await app.lunchOption(option).click();
    await expect(app.lunchProgress).toHaveText('All 3 picked. Lunch is ready.');
  });

  test('Cancel and Escape discard the edit', async ({ app, page }) => {
    await app.open('#/menu');
    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await optionsBox(app, 'Carb').fill('Scrap this');
    await app.lunch.getByRole('button', { name: 'Cancel' }).click();
    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveCount(5);
    await expect(app.lunch.getByRole('button', { name: 'Edit options' })).toBeFocused();

    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await optionsBox(app, 'Carb').fill('Scrap this too');
    await page.keyboard.press('Escape');
    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveText(['Tortilla wrap', 'Whole wheat roll', 'Pasta salad', 'Popcorn', 'Rice cakes']);
  });
});

test.describe('lunches in other weeks', () => {
  test('a new week starts on Monday with the options of the week before and no picks', async ({ app }) => {
    await app.open('#/menu/' + NEXT_WEEK);
    await expect(app.lunchDay('Monday')).toBeChecked();
    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveText(['Tortilla wrap', 'Whole wheat roll', 'Pasta salad', 'Popcorn', 'Rice cakes']);
    await expect(app.lunchProgress).toHaveText('0 of 4 picked');
    await expect(app.lunch.locator('[aria-pressed="true"]')).toHaveCount(0);
  });

  test('options edited this week are the ones next week starts with', async ({ app, page }) => {
    await app.open('#/menu');
    await app.lunch.getByRole('button', { name: 'Edit options' }).click();
    await app.lunch.getByRole('textbox', { name: 'Carb', exact: true }).fill('Bagel\nCrackers');
    await app.lunch.getByRole('button', { name: 'Save options' }).click();
    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveText(['Bagel', 'Crackers']);

    await page.getByRole('group', { name: 'Change week' }).getByRole('link', { name: 'Next week' }).click();
    await expect(app.h1).toHaveText("Next week's menu");
    await expect(app.lunchGroup('Carb').getByRole('button')).toHaveText(['Bagel', 'Crackers']);
  });

  test('picks made in another week stay in that week', async ({ app, page }) => {
    await app.open('#/menu/' + NEXT_WEEK);
    await app.lunchOption('Popcorn').click();
    await expect(app.lunchProgress).toHaveText('1 of 4 picked');

    await page.getByRole('group', { name: 'Change week' }).getByRole('link', { name: 'This week' }).click();
    await expect(app.lunchDay('Wednesday')).toBeChecked();
    await app.lunchDay('Monday').check();
    await expect(app.lunchSlot('Carb')).toContainText('Tortilla wrap');

    await page.getByRole('group', { name: 'Change week' }).getByRole('link', { name: 'Next week' }).click();
    await expect(app.lunchDay('Monday')).toBeChecked();
    await expect(app.lunchSlot('Carb')).toContainText('Popcorn');
  });

  test('a week with no earlier week to copy from has the four groups and no options yet', async ({ app }) => {
    await app.open('#/menu/' + LAST_WEEK);
    for (const group of GROUPS) {
      await expect(app.lunchGroup(group)).toContainText('No options yet. Use Edit options to add some.');
      await expect(app.lunchSlot(group)).toContainText('Not picked yet');
    }
    await expect(app.lunchProgress).toHaveText('');
  });
});

test.describe('lunches at the weekend', () => {
  test.use({ now: '2026-05-16T16:00:00Z' });

  test('start on Monday, since there is no school today', async ({ app }) => {
    await app.open('#/menu');
    await expect(app.day('Saturday')).toContainText('Tonight');
    await expect(app.lunchDay('Monday')).toBeChecked();
    await expect(app.lunchBox.getByRole('heading')).toHaveText("Monday's lunch box");
    await expect(app.lunchProgress).toHaveText('2 of 4 picked');
  });
});

test.describe('eating the school lunch', () => {
  const note = (page) => page.getByLabel('Having the school lunch? Type what it is');

  test('a note for the day stands in for packing one, and is kept', async ({ app, page }) => {
    await app.open('#/menu');
    await note(page).fill('Pizza');
    await note(page).press('Enter');
    await expect(app.toast).toHaveText('Wednesday: school lunch, Pizza');
    await expect(app.lunch.locator('.school-what')).toContainText('Pizza');
    await expect(app.lunch.locator('.opt')).toHaveCount(0);
    await expect(app.lunchBox).toHaveCount(0);
    await expect(app.lunch.getByRole('radio', { name: 'Wednesday, school lunch' })).toBeChecked();
    await app.expectNoSidewaysScroll();
    await app.expectNoSeriousA11yViolations();

    await app.lunchDay('Thursday').check();
    await expect(note(page)).toHaveValue('');
    await expect(app.lunch.locator('.opt')).toHaveCount(20);

    await app.navLink('Recipes').click();
    await app.navLink('Menu').click();
    await expect(app.lunch.locator('.school-what')).toContainText('Pizza');
  });

  test('something can be packed on top of it', async ({ app, page }) => {
    await app.open('#/menu');
    await note(page).fill('Pizza');
    await app.lunch.getByRole('button', { name: 'Save', exact: true }).click();
    await app.lunch.getByRole('button', { name: 'Add something' }).click();
    await app.lunchOption('Blueberries').click();
    await expect(app.lunchProgress).toHaveText('1 to pack');
    await expect(app.lunch.locator('.school-what')).toContainText('Pizza');
  });

  test('it can be taken back, and what was picked before is still there', async ({ app, page }) => {
    await app.open('#/menu');
    await app.lunchOption('Popcorn').click();
    await note(page).fill('Tacos');
    await note(page).press('Enter');
    await app.lunch.getByRole('button', { name: 'Pack lunch instead' }).click();
    await expect(note(page)).toBeFocused();
    await expect(app.lunchProgress).toHaveText('1 of 4 picked');
  });

  test('an empty note is asked for, not saved', async ({ app, page }) => {
    await app.open('#/menu');
    await app.lunch.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(app.lunch.getByRole('alert')).toHaveText('Type what it is, like pizza.');
    await expect(app.lunch.locator('.opt')).toHaveCount(20);
  });
});
