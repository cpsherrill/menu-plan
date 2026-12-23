/* The weekly menu: dinners and sides for each day, the "also this week" list, and moving between weeks. */

import { test, expect, DAYS, NEXT_WEEK, LAST_WEEK } from './fixtures.js';

test.describe('this week on the menu', () => {
  test('shows the seven days of the week with their dates', async ({ app, page }) => {
    await app.open('#/menu');
    await expect(app.h1).toHaveText("This week's menu");
    await expect(page.getByText('May 11 to May 17')).toBeVisible();
    await expect(app.dinners.getByRole('listitem')).toHaveCount(7);
    for (const [i, name] of DAYS.entries()) {
      const tile = app.day(name).locator('.tile');
      await expect(tile).toHaveText(new RegExp('^' + name.slice(0, 3) + '\\s*' + (11 + i) + '$', 'i'));
      await expect(page.getByRole('button', { name: 'Edit ' + name, exact: true })).toBeVisible();
    }
  });

  test('shows each dinner with its sides, linking the ones that are recipes', async ({ app }) => {
    await app.open('#/menu');
    await expect(app.day('Monday')).toContainText('Monday, May 11: Weeknight veggie stir-fry');
    await expect(app.day('Monday').getByRole('link', { name: 'Weeknight veggie stir-fry' })).toHaveAttribute('href', '#/recipe/demo-veggie-stir-fry');

    await expect(app.day('Tuesday')).toContainText('with Rice');
    await expect(app.day('Tuesday').getByRole('link')).toHaveText(['Taco night']);

    await expect(app.day('Wednesday').getByRole('link')).toHaveText(['Three bean chili', 'Jalape\u00f1o cornbread']);
    await expect(app.day('Wednesday')).toContainText('with Jalape\u00f1o cornbread');

    await expect(app.day('Friday')).toContainText('Friday, May 15: Pizza out');
    await expect(app.day('Friday').getByRole('link')).toHaveCount(0);
    await expect(app.day('Sunday')).toContainText('Sunday, May 17: Leftovers');
  });

  test('shows how long a linked dinner takes and whether it is quick', async ({ app }) => {
    await app.open('#/menu');
    await expect(app.day('Monday').locator('.day-meta')).toContainText('20 min');
    await expect(app.day('Monday').locator('.quick')).toHaveText('Quick');
    await expect(app.day('Saturday').locator('.day-meta')).toContainText('1 hr 20 min');
    await expect(app.day('Saturday').locator('.quick')).toHaveCount(0);
    await expect(app.day('Friday').locator('.day-meta')).toHaveCount(0);
  });

  test('marks today, and only today, as tonight', async ({ app }) => {
    await app.open('#/menu');
    await expect(app.day('Wednesday')).toContainText('Tonight');
    await expect(app.dinners.getByText('Tonight')).toHaveCount(1);
  });

  test('a dinner on the menu opens its recipe', async ({ app, page }) => {
    await app.open('#/menu');
    await app.day('Thursday').getByRole('link', { name: 'Creamy mushroom pasta' }).click();
    await expect(page).toHaveURL(/#\/recipe\/demo-mushroom-pasta$/);
    await expect(app.h1).toHaveText('Creamy mushroom pasta');
  });
});

test.describe('editing a day', () => {
  test('the editor opens with what is planned, cursor in the dinner field', async ({ app }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Thursday');
    await expect(editor.dinner).toHaveValue('Creamy mushroom pasta');
    await expect(editor.sides).toHaveValue('Cucumber tomato salad');
    await expect(editor.dinner).toBeFocused();
    await expect(editor.hint).toHaveText('Matches a recipe. It will be linked.');
    /* The other days stay as they were. */
    await expect(app.dinners.locator('form')).toHaveCount(1);
    await expect(app.day('Friday')).toContainText('Pizza out');
  });

  test('offers the recipe titles as suggestions', async ({ app, page }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Friday');
    await expect(editor.dinner).toHaveAttribute('list', 'recipe-titles');
    const options = await page.locator('#recipe-titles option').evaluateAll((list) => list.map((o) => o.value));
    expect(options).toHaveLength(14);
    expect(options).toContain('Tomato basil soup');
  });

  test('plain words are saved as plain words', async ({ app }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Friday');
    await editor.dinner.fill('Homemade pizza');
    await expect(editor.hint).toHaveText('Pick a recipe by name, or type anything.');
    await editor.save.click();

    await expect(app.day('Friday')).toContainText('Friday, May 15: Homemade pizza');
    await expect(app.day('Friday').getByRole('link')).toHaveCount(0);
    await expect(app.day('Friday').locator('form')).toHaveCount(0);
  });

  test('a dinner typed exactly as a recipe title, in any case, is linked to that recipe', async ({ app }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Friday');
    await editor.dinner.fill('tomato BASIL soup');
    await expect(editor.hint).toHaveText('Matches a recipe. It will be linked.');
    await editor.save.click();

    const link = app.day('Friday').getByRole('link', { name: 'Tomato basil soup' });
    await expect(link).toHaveAttribute('href', '#/recipe/demo-tomato-basil-soup');
    await expect(app.day('Friday').locator('.day-meta')).toContainText('40 min');
  });

  test('accents are optional when naming a recipe', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: 'bunuelos' });
    await expect(app.day('Friday').getByRole('link', { name: 'Bu\u00f1uelos' })).toHaveAttribute('href', '#/recipe/demo-bunuelos');
  });

  test('part of a recipe title is not enough for a link', async ({ app }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Friday');
    await editor.dinner.fill('Tomato basil');
    await expect(editor.hint).toHaveText('Pick a recipe by name, or type anything.');
    await editor.save.click();
    await expect(app.day('Friday')).toContainText('Tomato basil');
    await expect(app.day('Friday').getByRole('link')).toHaveCount(0);
  });

  test('sides are separated by commas, and the ones that are recipes are linked', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: 'Fish', sides: ' garlic green beans ,, Crusty bread,rice ' });
    await expect(app.day('Friday')).toContainText('with Garlic green beans, Crusty bread, rice');
    await expect(app.day('Friday').getByRole('link')).toHaveText(['Garlic green beans']);
    await expect(app.day('Friday').getByRole('link')).toHaveAttribute('href', '#/recipe/demo-garlic-green-beans');

    const editor = await app.editDay('Friday');
    await expect(editor.sides).toHaveValue('Garlic green beans, Crusty bread, rice');
  });

  test('a side may be a recipe whose title contains a comma', async ({ app }) => {
    await app.open('#/menu');
    await app.addRecipe({ title: 'Rice, beans and greens' });
    await app.go('#/menu');
    await app.planDay('Friday', { dinner: 'Fish', sides: 'Salad, rice, beans and greens, Bread' });
    await expect(app.day('Friday')).toContainText('with Salad, Rice, beans and greens, Bread');
    await expect(app.day('Friday').getByRole('link')).toHaveText(['Rice, beans and greens']);
  });

  test('clearing a day leaves it with nothing planned', async ({ app }) => {
    await app.open('#/menu');
    await app.planDay('Thursday', { dinner: '', sides: '' });
    await expect(app.day('Thursday')).toContainText('Thursday, May 14: Nothing planned');
    await expect(app.day('Thursday').getByRole('link')).toHaveCount(0);
    await expect(app.day('Thursday')).not.toContainText('with');
  });

  test('Enter in the dinner field saves the day', async ({ app }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Friday');
    await editor.dinner.fill('Noodles');
    await editor.dinner.press('Enter');
    await expect(app.day('Friday')).toContainText('Friday, May 15: Noodles');
    await expect(app.day('Friday').locator('form')).toHaveCount(0);
  });

  test('Cancel and Escape both leave the day as it was', async ({ app, page }) => {
    await app.open('#/menu');
    let editor = await app.editDay('Friday');
    await editor.dinner.fill('Never mind');
    await editor.cancel.click();
    await expect(app.day('Friday')).toContainText('Pizza out');
    await expect(app.day('Friday').locator('form')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit Friday' })).toBeFocused();

    editor = await app.editDay('Friday');
    await editor.dinner.fill('Never mind again');
    await page.keyboard.press('Escape');
    await expect(app.day('Friday')).toContainText('Pizza out');
    await expect(page.getByRole('button', { name: 'Edit Friday' })).toBeFocused();
  });

  test('after saving, the cursor is back on the button that opened the editor', async ({ app, page }) => {
    await app.open('#/menu');
    await app.planDay('Friday', { dinner: 'Noodles' });
    await expect(page.getByRole('button', { name: 'Edit Friday' })).toBeFocused();
  });

  test('tapping anywhere on a day opens its editor', async ({ app }) => {
    await app.open('#/menu');
    await app.day('Sunday').locator('.tile').click();
    await expect(app.day('Sunday').getByRole('combobox', { name: 'Sunday dinner' })).toHaveValue('Leftovers');
  });

  test('only one day is open at a time', async ({ app }) => {
    await app.open('#/menu');
    const friday = await app.editDay('Friday');
    await friday.dinner.fill('Unsaved thought');
    await app.editDay('Sunday');
    await expect(app.dinners.locator('form')).toHaveCount(1);
    await expect(app.day('Friday')).toContainText('Pizza out');
  });

  test("an edit to tonight's dinner shows on the home page", async ({ app, page }) => {
    await app.open('#/menu');
    await app.planDay('Wednesday', { dinner: 'Fish tacos', sides: 'Slaw' });
    await app.navLink('Recipes').click();
    const tonight = page.getByRole('region', { name: "This week's dinners" }).getByRole('listitem').first();
    await expect(tonight).toContainText('Wednesday, May 13: Fish tacos');
    await expect(tonight).toContainText('with Slaw');
  });
});

test.describe('also this week', () => {
  test('lists the extras planned for the week', async ({ app }) => {
    await app.open('#/menu');
    await expect(app.also.getByRole('listitem')).toHaveText(['Mixed berry crisp for the weekend', 'Tomato soup for lunches']);
  });

  test('is edited one thing per line', async ({ app, page }) => {
    await app.open('#/menu');
    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    const box = app.also.getByRole('textbox', { name: 'Also this week' });
    await expect(box).toBeFocused();
    await expect(box).toHaveValue('Mixed berry crisp for the weekend\nTomato soup for lunches');

    await box.fill('  Banana bread  \n\n\nGranola\n');
    await app.also.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(app.also.getByRole('listitem')).toHaveText(['Banana bread', 'Granola']);
    await expect(app.also.getByRole('textbox')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit also this week' })).toBeFocused();
  });

  test('can be emptied', async ({ app }) => {
    await app.open('#/menu');
    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    await app.also.getByRole('textbox').fill('');
    await app.also.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(app.also.getByRole('listitem')).toHaveCount(0);
    await expect(app.also).toContainText('Nothing extra yet.');
  });

  test('Cancel and Escape discard the edit', async ({ app, page }) => {
    await app.open('#/menu');
    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    await app.also.getByRole('textbox').fill('Scrap this');
    await app.also.getByRole('button', { name: 'Cancel' }).click();
    await expect(app.also.getByRole('listitem')).toHaveCount(2);

    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    await app.also.getByRole('textbox').fill('Scrap this too');
    await page.keyboard.press('Escape');
    await expect(app.also.getByRole('listitem')).toHaveText(['Mixed berry crisp for the weekend', 'Tomato soup for lunches']);
  });

  test('editing the extras does not disturb the dinners', async ({ app }) => {
    await app.open('#/menu');
    await app.also.getByRole('button', { name: 'Edit also this week' }).click();
    await app.also.getByRole('textbox').fill('Granola');
    await app.also.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(app.also.getByRole('listitem')).toHaveText(['Granola']);
    await expect(app.day('Monday')).toContainText('Weeknight veggie stir-fry');
    await expect(app.day('Sunday')).toContainText('Leftovers');
  });
});

test.describe('moving between weeks', () => {
  const changeWeek = (page) => page.getByRole('group', { name: 'Change week' });

  test('Next week shows an empty week under its own address', async ({ app, page }) => {
    await app.open('#/menu');
    await expect(changeWeek(page).getByRole('link', { name: 'This week' })).toHaveCount(0);
    await changeWeek(page).getByRole('link', { name: 'Next week' }).click();

    await expect(page).toHaveURL(new RegExp('#/menu/' + NEXT_WEEK + '$'));
    await expect(app.h1).toHaveText("Next week's menu");
    await expect(page.getByText('May 18 to May 24')).toBeVisible();
    await expect(page).toHaveTitle('Menu, week of May 18, Menu Plan');
    await expect(app.dinners.getByRole('listitem')).toHaveCount(7);
    await expect(app.dinners.getByText('Nothing planned')).toHaveCount(7);
    await expect(app.dinners.getByText('Tonight')).toHaveCount(0);
    await expect(app.day('Monday').locator('.tile')).toHaveText(/Mon\s*18/i);
    await expect(app.also).toContainText('Nothing extra yet.');
  });

  test('This week returns to the current week', async ({ app, page }) => {
    await app.open('#/menu/' + NEXT_WEEK);
    await changeWeek(page).getByRole('link', { name: 'This week' }).click();
    await expect(page).toHaveURL(/#\/menu$/);
    await expect(app.h1).toHaveText("This week's menu");
    await expect(app.day('Wednesday')).toContainText('Three bean chili');
    await expect(changeWeek(page).getByRole('link', { name: 'This week' })).toHaveCount(0);
  });

  test('Previous week goes back, and weeks further away are named by their Monday', async ({ app, page }) => {
    await app.open('#/menu');
    await changeWeek(page).getByRole('link', { name: 'Previous week' }).click();
    await expect(page).toHaveURL(new RegExp('#/menu/' + LAST_WEEK + '$'));
    await expect(app.h1).toHaveText("Last week's menu");
    await expect(page.getByText('May 4 to May 10')).toBeVisible();

    await changeWeek(page).getByRole('link', { name: 'Previous week' }).click();
    await expect(page).toHaveURL(/#\/menu\/2026-04-27$/);
    await expect(app.h1).toHaveText('Week of April 27');
    await expect(page.getByText('April 27 to May 3')).toBeVisible();
    await expect(page).toHaveTitle('Menu, week of April 27, Menu Plan');
  });

  test('the keyboard focus stays on the arrow while stepping through weeks', async ({ app, page }) => {
    await app.open('#/menu');
    const next = changeWeek(page).getByRole('link', { name: 'Next week' });
    await next.focus();
    await page.keyboard.press('Enter');
    await expect(app.h1).toHaveText("Next week's menu");
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(app.h1).toHaveText('Week of May 25');
    await expect(next).toBeFocused();
  });

  test('an address for any day opens the week that day belongs to', async ({ app, page }) => {
    await app.open('#/menu/2026-05-24');
    await expect(app.h1).toHaveText("Next week's menu");
    await expect(page.getByText('May 18 to May 24')).toBeVisible();
    await app.go('#/menu/2026-05-25');
    await expect(app.h1).toHaveText('Week of May 25');
    await app.go('#/menu/2026-05-13');
    await expect(app.h1).toHaveText("This week's menu");
  });

  for (const bad of ['garbage', '2026-02-30', '2026-13-01', '26-05-18', '2026-05-18x']) {
    test(`an address with the invalid date "${bad}" opens this week`, async ({ app, page }) => {
      await app.open('#/menu/' + bad);
      await expect(app.h1).toHaveText("This week's menu");
      await expect(page.getByText('May 11 to May 17')).toBeVisible();
      await expect(app.day('Wednesday')).toContainText('Three bean chili');
    });
  }

  test('a plan made for next week is still there after looking at other weeks, and this week is untouched', async ({ app, page }) => {
    await app.open('#/menu/' + NEXT_WEEK);
    await app.planDay('Monday', { dinner: 'Lentil soup', sides: 'Bread' });
    await expect(app.day('Monday')).toContainText('Monday, May 18: Lentil soup');

    await changeWeek(page).getByRole('link', { name: 'This week' }).click();
    await expect(app.day('Monday')).toContainText('Monday, May 11: Weeknight veggie stir-fry');

    await changeWeek(page).getByRole('link', { name: 'Next week' }).click();
    await expect(app.day('Monday')).toContainText('Monday, May 18: Lentil soup');
    await expect(app.day('Monday')).toContainText('with Bread');
    await expect(app.dinners.getByText('Nothing planned')).toHaveCount(6);
  });

  test('an open editor is closed, not carried along, when the week changes', async ({ app, page }) => {
    await app.open('#/menu');
    const editor = await app.editDay('Friday');
    await editor.dinner.fill('Unsaved');
    await changeWeek(page).getByRole('link', { name: 'Next week' }).click();
    await expect(app.h1).toHaveText("Next week's menu");
    await expect(app.dinners.locator('form')).toHaveCount(0);
    await changeWeek(page).getByRole('link', { name: 'This week' }).click();
    await expect(app.day('Friday')).toContainText('Pizza out');
  });
});

test.describe('a week that crosses into a new year', () => {
  test.use({ now: '2026-12-30T17:00:00Z' });

  test('runs from December into January, and the next one starts in the new year', async ({ app, page }) => {
    await app.open('#/menu');
    await expect(app.h1).toHaveText("This week's menu");
    await expect(page.getByText('December 28 to January 3')).toBeVisible();
    await expect(app.day('Thursday').locator('.tile')).toHaveText(/Thu\s*31/i);
    await expect(app.day('Friday').locator('.tile')).toHaveText(/Fri\s*1/i);
    await expect(app.day('Wednesday')).toContainText('Tonight');
    await expect(app.day('Friday')).toContainText('Friday, January 1: Pizza out');

    await page.getByRole('group', { name: 'Change week' }).getByRole('link', { name: 'Next week' }).click();
    await expect(page).toHaveURL(/#\/menu\/2027-01-04$/);
    await expect(page.getByText('January 4 to January 10')).toBeVisible();
  });
});

test.describe('the week the clocks go forward', () => {
  /* Sunday 8 March 2026, 12:00 in New York. Clocks went forward at 02:00 that morning. */
  test.use({ now: '2026-03-08T16:00:00Z' });

  test('is still seven days long, Monday to Sunday', async ({ app, page }) => {
    await app.open('#/menu');
    await expect(page.getByText('March 2 to March 8')).toBeVisible();
    await expect(app.day('Sunday')).toContainText('Tonight');
    await expect(app.day('Sunday')).toContainText('Sunday, March 8: Leftovers');
    await page.getByRole('group', { name: 'Change week' }).getByRole('link', { name: 'Next week' }).click();
    await expect(page).toHaveURL(/#\/menu\/2026-03-09$/);
    await expect(page.getByText('March 9 to March 15')).toBeVisible();
  });
});
