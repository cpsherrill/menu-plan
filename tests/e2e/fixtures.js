/* Shared setup for the browser tests.

   Every test gets, automatically:
   - a fixed "today" (Wednesday 13 May 2026, noon in New York), so nothing depends on the real date;
   - a closed network: the web fonts are answered with an empty stylesheet, and any other
     request that leaves the test server fails the test. Demo mode must never load the Firebase SDK;
   - a watch on the console: any console error or uncaught page error fails the test.

   Tests open the app through `app.open()`, which always adds ?demo. */

import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { deflateSync, crc32 } from 'node:zlib';

export { expect };

export const NOW = '2026-05-13T16:00:00Z';
export const THIS_WEEK = '2026-05-11';
export const NEXT_WEEK = '2026-05-18';
export const LAST_WEEK = '2026-05-04';
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DEMO_NOTICE = 'Demo data, changes are not saved';

/* The 14 sample recipes, in the order the app lists them. */
export const DEMO_TITLES = [
  'Baked potato bar', 'Bu\u00f1uelos', 'Creamy mushroom pasta', 'Cucumber tomato salad', 'Garlic green beans',
  'Jalape\u00f1o cornbread', 'Lemon herb roast chicken', 'Mixed berry crisp', 'Overnight oats',
  'Sheet pan sausage and peppers', 'Taco night', 'Three bean chili', 'Tomato basil soup', 'Weeknight veggie stir-fry',
];

/* Every route in the README, plus the states a route can be in. */
export const ROUTES = [
  { name: 'home', hash: '#/', h1: 'Find a recipe', title: 'Menu Plan' },
  { name: 'search results', hash: '#/search/tomato', h1: 'Results for \u201ctomato\u201d', title: 'tomato, Search, Menu Plan' },
  { name: 'search results by tag', hash: '#/search/soup', h1: 'Results for \u201csoup\u201d', title: 'soup, Search, Menu Plan' },
  { name: 'search with close matches only', hash: '#/search/chikcen', h1: 'Results for \u201cchikcen\u201d', title: 'chikcen, Search, Menu Plan' },
  { name: 'search with no results', hash: '#/search/zzzz', h1: 'Results for \u201czzzz\u201d', title: 'zzzz, Search, Menu Plan' },
  { name: 'search with no query', hash: '#/search/', h1: 'Search', title: 'Search, Menu Plan' },
  { name: 'all recipes', hash: '#/all', h1: 'All recipes', title: 'All recipes, Menu Plan' },
  { name: 'recipe', hash: '#/recipe/demo-three-bean-chili', h1: 'Three bean chili', title: 'Three bean chili, Menu Plan' },
  { name: 'recipe with a source link and notes', hash: '#/recipe/demo-lemon-herb-chicken', h1: 'Lemon herb roast chicken', title: 'Lemon herb roast chicken, Menu Plan' },
  { name: 'recipe that is only an idea', hash: '#/recipe/demo-taco-night', h1: 'Taco night', title: 'Taco night, Menu Plan' },
  { name: 'recipe that does not exist', hash: '#/recipe/no-such-recipe', h1: 'That recipe is not in the box', title: 'Menu Plan' },
  { name: 'edit recipe', hash: '#/recipe/demo-three-bean-chili/edit', h1: 'Edit recipe', title: 'Edit Three bean chili, Menu Plan' },
  { name: 'new recipe', hash: '#/new', h1: 'Add a recipe', title: 'Add a recipe, Menu Plan' },
  { name: 'staples', hash: '#/staples', h1: 'Staples', title: 'Staples, Menu Plan' },
  { name: 'menu', hash: '#/menu', h1: "This week's menu", title: 'Menu, Menu Plan' },
  { name: 'menu for next week', hash: '#/menu/' + NEXT_WEEK, h1: "Next week's menu", title: 'Menu, week of May 18, Menu Plan' },
  { name: 'menu for last week', hash: '#/menu/' + LAST_WEEK, h1: "Last week's menu", title: 'Menu, week of May 4, Menu Plan' },
  { name: 'menu for a week further away', hash: '#/menu/2026-06-15', h1: 'Week of June 15', title: 'Menu, week of June 15, Menu Plan' },
];

/* A real PNG of one flat colour, made here so the tests carry no image files. */
export function png(width, height, [r, g, b] = [168, 71, 42]) {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x += 1) row.set([r, g, b], 1 + x * 3);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); /* 8 bits a channel, RGB */
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
/* A file as a person would pick it. */
export const photoFile = (width = 400, height = 300, colour, name = 'dinner.png') => ({ name, mimeType: 'image/png', buffer: png(width, height, colour) });

const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

/* The app as a person sees it: named places on the page and the things one does there. */
export class App {
  constructor(page) {
    this.page = page;
    this.h1 = page.getByRole('heading', { level: 1 });
    this.main = page.getByRole('main');
    this.mainNav = page.getByRole('navigation', { name: 'Main' });
    this.demoNotice = page.getByText(DEMO_NOTICE);
    this.trash = page.locator('#trash');
    this.searchBox = page.getByRole('searchbox', { name: 'Search recipes by dish or ingredient' });
    this.status = page.locator('#live');
    this.toast = page.locator('#toast');
    this.results = page.locator('#find-body');
    this.dinners = page.getByRole('list', { name: 'Dinners' });
    this.also = page.getByRole('region', { name: 'Also this week' });
    this.lunch = page.locator('#menu-lunch');
    this.lunchBox = page.locator('.lunchbox');
    this.adder = page.getByRole('dialog', { name: 'Add to the menu' });
    this.photoButton = page.getByRole('button', { name: /^(Add|Change) photo$/ });
    this.photoTools = page.getByRole('group', { name: 'Photo', exact: true });
    this.photo = page.locator('#recipe-photo');
  }

  /* Loads the app in demo mode at a route and waits until it has rendered. */
  async open(hash = '#/') {
    await this.page.goto('/?demo' + hash);
    await this.ready();
  }

  async ready() {
    await expect(this.demoNotice).toBeVisible();
    await expect(this.h1).toBeVisible();
    await expect(this.page.locator('.loading')).toHaveCount(0);
  }

  /* Follows an in-app address the way a link would, without reloading (a reload resets the demo data). */
  async go(hash) {
    await this.page.evaluate((h) => { location.hash = h; }, hash);
    await expect(this.page.locator('.loading')).toHaveCount(0);
  }

  hash() {
    return this.page.evaluate(() => location.hash);
  }

  navLink(name) {
    return this.mainNav.getByRole('link', { name, exact: true });
  }

  /* ----- search results and recipe lists ----- */

  /* A tag on the home page. Its text is the tag and its recipe count, as in "Soup, 2 recipes". */
  tagLink(tag) {
    return this.page.getByRole('region', { name: 'Browse by tag' }).getByRole('link').filter({ hasText: new RegExp('^' + tag + ',') });
  }

  card(title) {
    return this.page.getByRole('article').filter({ has: this.page.getByRole('heading', { level: 3, name: title, exact: true }) });
  }

  cardTitles(scope = this.results) {
    return scope.getByRole('heading', { level: 3 });
  }

  /* A group of results under its own heading, such as "Recipes" or "Made with tomato". */
  resultGroup(heading) {
    return this.results.locator('section').filter({ has: this.page.getByRole('heading', { level: 2, name: heading, exact: true }) });
  }

  groupHeadings() {
    return this.results.getByRole('heading', { level: 2 });
  }

  async search(query) {
    await this.searchBox.fill(query);
    await this.searchBox.press('Enter');
  }

  /* ----- recipe form ----- */

  field(label) {
    return this.page.getByRole('textbox', { name: label, exact: true });
  }

  get titleField() {
    return this.page.getByRole('textbox', { name: 'Title (required)' });
  }

  async fillRecipe(fields) {
    const page = this.page;
    if ('title' in fields) await this.titleField.fill(fields.title);
    if ('tags' in fields) await this.field('Tags').fill(fields.tags);
    if ('quick' in fields) await page.getByRole('group', { name: 'Quick to make?' }).getByRole('radio', { name: fields.quick, exact: true }).check();
    if ('minutes' in fields) await this.field('Minutes').fill(fields.minutes);
    if ('servings' in fields) await this.field('Servings').fill(fields.servings);
    if ('source' in fields) await this.field('Source').fill(fields.source);
    if ('sourceUrl' in fields) await this.field('Source link').fill(fields.sourceUrl);
    if ('ingredients' in fields) await this.field('Ingredients').fill(fields.ingredients);
    if ('steps' in fields) await this.field('Steps').fill(fields.steps);
    if ('notes' in fields) await this.field('Family notes').fill(fields.notes);
  }

  /* Adds a recipe through the form and waits for its page. Returns its id. */
  async addRecipe(fields) {
    await this.go('#/new');
    await expect(this.h1).toHaveText('Add a recipe');
    await this.fillRecipe(fields);
    await this.page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(this.status).toHaveText('Recipe saved');
    await expect(this.page).toHaveURL(/#\/recipe\/[^/]+$/);
    return decodeURIComponent((await this.hash()).replace('#/recipe/', ''));
  }

  /* ----- menu ----- */

  day(name) {
    return this.dinners.getByRole('listitem').nth(DAYS.indexOf(name));
  }

  /* Opens the editor for a day and returns its fields. */
  async editDay(name) {
    await this.page.getByRole('button', { name: 'Edit ' + name, exact: true }).click();
    const form = this.day(name).locator('form');
    await expect(form).toBeVisible();
    return {
      form,
      dinner: form.getByRole('combobox', { name: name + ' dinner' }),
      breakfast: form.getByRole('combobox', { name: 'Breakfast' }),
      lunch: form.getByRole('combobox', { name: 'Lunch' }),
      save: form.getByRole('button', { name: 'Save', exact: true }),
      cancel: form.getByRole('button', { name: 'Cancel' }),
    };
  }

  async planDay(name, { dinner, breakfast, lunch }) {
    const editor = await this.editDay(name);
    if (dinner !== undefined) await editor.dinner.fill(dinner);
    if (breakfast !== undefined) await editor.breakfast.fill(breakfast);
    if (lunch !== undefined) await editor.lunch.fill(lunch);
    await editor.save.click();
    await expect(editor.form).toHaveCount(0);
  }

  /* Something planned on a day, as the thing a person drags. */
  menuItem(day, title) {
    return this.day(day).locator('.mi').filter({ hasText: new RegExp('^' + title + '$') });
  }

  /* Drags one thing onto another. A real drag scrolls the page as it nears an edge;
     the test browser does not, so both ends are brought on screen first. */
  async drag(source, target) {
    const a = await source.boundingBox();
    const b = await target.boundingBox();
    const middle = (Math.min(a.y, b.y) + Math.max(a.y + a.height, b.y + b.height)) / 2;
    await this.page.evaluate((by) => window.scrollBy(0, by), middle - this.page.viewportSize().height / 2);
    await source.dragTo(target);
  }

  /* The trash is only on screen during a drag, so this one is done by hand. */
  async startDrag(source) {
    await source.scrollIntoViewIfNeeded();
    await source.hover();
    await this.page.mouse.down();
    const b = await source.boundingBox();
    await this.page.mouse.move(b.x + b.width / 2 + 12, b.y + b.height / 2 + 4, { steps: 3 });
  }
  async dragToTrash(source) {
    await this.startDrag(source);
    await expect(this.trash).toBeVisible();
    const b = await this.trash.boundingBox();
    /* A hand keeps moving; a single move made while the browser is starting the drag can be lost. */
    let nudge = 0;
    await expect(async () => {
      nudge = (nudge + 1) % 8;
      await this.page.mouse.move(b.x + b.width / 2 + nudge, b.y + b.height / 2);
      await expect(this.trash).toHaveClass(/is-drop/, { timeout: 100 });
    }).toPass();
    await this.page.mouse.up();
  }

  /* ----- adding a recipe to the menu ----- */

  /* The plus on a recipe card. */
  addButton(title) {
    return this.page.getByRole('button', { name: 'Add ' + title + ' to the menu', exact: true });
  }

  /* A day in the picker. Its name is the day, the date, and what is already planned. */
  adderDay(name) {
    return this.adder.getByRole('button', { name: new RegExp('^' + name + ', ') });
  }

  async addToMenu(title, day, { meal, week } = {}) {
    await this.addButton(title).click();
    await expect(this.adder).toBeVisible();
    if (week) await this.adder.getByRole('radio', { name: week, exact: true }).check();
    if (meal) await this.adder.getByRole('radio', { name: meal, exact: true }).check();
    await this.adderDay(day).click();
    await expect(this.adder).toBeHidden();
  }

  /* ----- photos ----- */

  /* The size of the picture an <img> is really showing, once it has loaded. */
  async naturalSize(img) {
    await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);
    return img.evaluate((el) => ({ w: el.naturalWidth, h: el.naturalHeight }));
  }

  /* Adds or replaces the photo on the recipe page that is open, through the file window. */
  async addPhoto(file = photoFile()) {
    if (await this.photoTools.isHidden()) await this.photoButton.click();
    const choosing = this.page.waitForEvent('filechooser');
    await this.photoTools.getByRole('button', { name: 'Choose a photo' }).click();
    await (await choosing).setFiles(file);
    await expect(this.status).toHaveText('Photo saved');
  }

  /* The small photo on a recipe's card in a list. */
  cardThumb(title) {
    return this.card(title).locator('img.card-thumb');
  }

  /* ----- lunches ----- */

  lunchDay(name) {
    return this.lunch.getByRole('radio', { name: new RegExp('^' + name + '(, all picked|, school lunch)?$') });
  }

  lunchGroup(name) {
    return this.lunch.getByRole('group', { name, exact: true });
  }

  lunchOption(name) {
    return this.lunch.getByRole('button', { name, exact: true });
  }

  /* The slot of the lunch box for one group, such as Carb. */
  lunchSlot(group) {
    return this.lunchBox.getByRole('listitem').filter({ has: this.page.locator('.label', { hasText: new RegExp('^' + group + '$') }) });
  }

  get lunchProgress() {
    return this.lunchBox.locator('.progress');
  }

  /* ----- whole-page checks ----- */

  /* The page must not be wider than the screen: no sideways scrolling. */
  async expectNoSidewaysScroll() {
    await expect.poll(() => this.page.evaluate(() => {
      const doc = document.documentElement;
      return Math.max(doc.scrollWidth, document.body.scrollWidth) - doc.clientWidth;
    }), { message: 'the page is wider than the screen' }).toBeLessThanOrEqual(0);
  }

  /* Automated accessibility pass. Fails on violations that axe rates serious or critical. */
  async expectNoSeriousA11yViolations() {
    const { violations } = await new AxeBuilder({ page: this.page }).analyze();
    const serious = violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.impact}: ${v.id} (${v.help}) at ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`);
    expect(serious, 'accessibility violations').toEqual([]);
  }
}

export const test = base.extend({
  /* Override with test.use({ now: '...' }) to run a test on another day. */
  now: [NOW, { option: true }],

  /* Console errors a test expects, as regular expressions. Everything else fails the test. */
  allowedErrors: [[], { option: true }],

  isPhone: async ({}, use, testInfo) => {
    await use(testInfo.project.name === 'phone');
  },

  guard: [async ({ page, baseURL, now, allowedErrors }, use) => {
    const errors = [];
    const strayRequests = [];
    const origin = new URL(baseURL).origin;

    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console error: ${msg.text()} (${msg.location().url})`);
    });
    page.on('pageerror', (err) => errors.push('uncaught error: ' + err.message));

    await page.route((url) => url.origin !== origin && url.protocol !== 'data:', (route) => {
      const url = new URL(route.request().url());
      if (FONT_HOSTS.has(url.hostname)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      strayRequests.push(url.href);
      return route.abort();
    });
    await page.clock.setFixedTime(new Date(now));

    await use({ errors, strayRequests });

    const unexpected = errors.filter((text) => !allowedErrors.some((pattern) => pattern.test(text)));
    expect(strayRequests, 'requests that left the test server').toEqual([]);
    expect(unexpected, 'console errors and uncaught errors').toEqual([]);
  }, { auto: true }],

  app: async ({ page }, use) => {
    await use(new App(page));
  },
});
