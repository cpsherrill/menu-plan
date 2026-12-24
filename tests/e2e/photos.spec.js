/* A recipe's photo: adding one from a file or the camera, seeing it on the recipe and in
   the lists, replacing it and removing it. Runs on demo data, where the photo is kept in
   memory. What gets written to Firestore is covered in firebase-mode.spec.js. */

import { test, expect, photoFile } from './fixtures.js';

const CHILI = '#/recipe/demo-three-bean-chili';
const BLUE = [40, 90, 160];

/* The colour in the middle of the picture an <img> is showing, as [r, g, b]. */
const middleColour = (img) => img.evaluate((el) => {
  const canvas = document.createElement('canvas');
  canvas.width = el.naturalWidth;
  canvas.height = el.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(el, 0, 0);
  return [...ctx.getImageData(Math.floor(el.naturalWidth / 2), Math.floor(el.naturalHeight / 2), 1, 1).data].slice(0, 3);
});
const near = (colour, want) => colour.every((c, i) => Math.abs(c - want[i]) <= 12);

test.describe('a recipe with no photo', () => {
  test('shows no picture, and offers to add one', async ({ app, page }) => {
    await app.open(CHILI);
    await expect(app.photo).toHaveCount(0);
    await expect(page.locator('figure')).toHaveCount(0);
    await expect(app.photoButton).toHaveText('Add photo');
    await expect(app.photoButton).toHaveAttribute('aria-expanded', 'false');
    await expect(app.photoTools).toBeHidden();
  });

  test('the button opens the photo choices and closes them again', async ({ app }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    await expect(app.photoButton).toHaveAttribute('aria-expanded', 'true');
    await expect(app.photoButton).toBeFocused();
    await expect(app.photoTools).toBeVisible();
    await expect(app.photoTools.getByRole('button', { name: 'Choose a photo' })).toBeVisible();
    await expect(app.photoTools.getByRole('button', { name: 'Remove photo' })).toHaveCount(0);

    await app.photoButton.click();
    await expect(app.photoTools).toBeHidden();
    await expect(app.photoButton).toHaveAttribute('aria-expanded', 'false');
  });

  test('Escape closes the choices and returns to the button', async ({ app, page }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    await app.photoTools.getByRole('button', { name: 'Choose a photo' }).focus();
    await page.keyboard.press('Escape');
    await expect(app.photoTools).toBeHidden();
    await expect(app.photoButton).toBeFocused();
  });

  test('a phone is offered its camera, a computer is not', async ({ app, page, isPhone }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    const take = app.photoTools.getByRole('button', { name: 'Take a photo' });
    if (isPhone) await expect(take).toBeVisible(); else await expect(take).toHaveCount(0);
    /* The camera field asks for the back camera, and both fields take pictures only. */
    await expect(page.locator('#photo-camera')).toHaveAttribute('capture', 'environment');
    await expect(page.locator('#photo-camera')).toHaveAttribute('accept', 'image/*');
    await expect(page.locator('#photo-file')).toHaveAttribute('accept', 'image/*');
    await expect(page.locator('#photo-file')).not.toHaveAttribute('capture');
  });

  test('the choices close when leaving for another recipe', async ({ app }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    await app.go('#/recipe/demo-tomato-basil-soup');
    await expect(app.h1).toHaveText('Tomato basil soup');
    await expect(app.photoTools).toBeHidden();
  });
});

test.describe('adding a photo', () => {
  test('a chosen picture is saved and shown on the recipe', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto(photoFile(400, 300));

    await expect(app.photo).toBeVisible();
    await expect(app.photo).toHaveAttribute('alt', 'Photo of Three bean chili');
    expect(await app.naturalSize(app.photo)).toEqual({ w: 400, h: 300 });
    await expect(app.toast).toHaveText('Photo saved');
    await expect(app.photoButton).toHaveText('Change photo');
    await expect(app.photoTools).toBeHidden();
    await expect(app.photoButton).toBeFocused();
    await app.expectNoSidewaysScroll();
  });

  test('on a phone, Take a photo opens the camera field and saves what comes back', async ({ app, page, isPhone }) => {
    test.skip(!isPhone, 'only phones are offered the camera');
    await app.open(CHILI);
    await app.photoButton.click();
    const choosing = page.waitForEvent('filechooser');
    await app.photoTools.getByRole('button', { name: 'Take a photo' }).click();
    const chooser = await choosing;
    expect(await chooser.element().getAttribute('id')).toBe('photo-camera');
    await chooser.setFiles(photoFile(300, 400, BLUE, 'camera.png'));

    await expect(app.status).toHaveText('Photo saved');
    expect(await app.naturalSize(app.photo)).toEqual({ w: 300, h: 400 });
    expect(near(await middleColour(app.photo), BLUE)).toBe(true);
  });

  test('a large picture is scaled down to 1600 pixels on its longest edge', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto(photoFile(3000, 2000));
    expect(await app.naturalSize(app.photo)).toEqual({ w: 1600, h: 1067 });
    await expect(app.photo).toHaveAttribute('width', '1600');
    await expect(app.photo).toHaveAttribute('height', '1067');
  });

  test('a tall picture keeps its shape', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto(photoFile(1000, 2500));
    expect(await app.naturalSize(app.photo)).toEqual({ w: 640, h: 1600 });
    await app.expectNoSidewaysScroll();
  });

  test('the photo is still there after leaving the recipe and coming back', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto(photoFile(400, 300, BLUE));
    await app.go('#/menu');
    await app.go(CHILI);
    expect(await app.naturalSize(app.photo)).toEqual({ w: 400, h: 300 });
    expect(near(await middleColour(app.photo), BLUE)).toBe(true);
  });

  test('editing the recipe keeps its photo', async ({ app, page }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.go(CHILI + '/edit');
    await app.fillRecipe({ title: 'Four bean chili' });
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(app.h1).toHaveText('Four bean chili');
    await expect(app.photo).toHaveAttribute('alt', 'Photo of Four bean chili');
    expect(await app.naturalSize(app.photo)).toEqual({ w: 400, h: 300 });
  });

  test('a new recipe can be given a photo as soon as it is saved', async ({ app }) => {
    await app.open('#/');
    await app.addRecipe({ title: 'Photo test bread' });
    await expect(app.photoButton).toHaveText('Add photo');
    await app.addPhoto(photoFile(320, 240));
    expect(await app.naturalSize(app.photo)).toEqual({ w: 320, h: 240 });
  });

  test('the buttons are off while the photo is being saved', async ({ app, page }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    /* Hold the picture at the decoding step, so the in-between state can be seen. */
    await page.evaluate(() => {
      const real = window.createImageBitmap;
      window.createImageBitmap = (...args) => new Promise((resolve) => { window.__letGo = () => resolve(real(...args)); });
    });
    await page.locator('#photo-file').setInputFiles(photoFile());
    await expect(app.photoTools.getByText('Saving the photo')).toBeVisible();
    await expect(app.photoTools.getByRole('button', { name: 'Choose a photo' })).toBeDisabled();
    await page.evaluate(() => window.__letGo());
    await expect(app.status).toHaveText('Photo saved');
    await expect(app.photo).toBeVisible();
  });
});

test.describe('a file that is not a photo', () => {
  test('a text file is refused with a reason, and nothing changes', async ({ app, page }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    await page.locator('#photo-file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') });

    const error = page.locator('#photo-error');
    await expect(error).toHaveText('That file is not a photo this browser can read. Try a JPEG or PNG.');
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(app.photoTools).toBeVisible();
    await expect(app.photoTools.getByRole('button', { name: 'Choose a photo' })).toBeEnabled();
    await expect(app.photo).toHaveCount(0);
    await expect(app.photoButton).toHaveText('Add photo');
  });

  test('a damaged picture is refused the same way', async ({ app, page }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    await page.locator('#photo-file').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('this is not really a PNG') });
    await expect(page.locator('#photo-error')).toHaveText('That file is not a photo this browser can read. Try a JPEG or PNG.');
    await expect(app.photo).toHaveCount(0);
  });

  test('a good picture afterwards clears the message', async ({ app, page }) => {
    await app.open(CHILI);
    await app.photoButton.click();
    await page.locator('#photo-file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') });
    await expect(page.locator('#photo-error')).toBeVisible();
    await app.addPhoto();
    await expect(app.photo).toBeVisible();
    await app.photoButton.click();
    await expect(page.locator('#photo-error')).toBeHidden();
  });
});

test.describe('changing and removing a photo', () => {
  test('a second picture replaces the first', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto(photoFile(400, 300));
    await app.addPhoto(photoFile(300, 300, BLUE));
    expect(await app.naturalSize(app.photo)).toEqual({ w: 300, h: 300 });
    expect(near(await middleColour(app.photo), BLUE)).toBe(true);
    await expect(app.photo).toHaveCount(1);
  });

  test('removing asks first, and Keep it changes nothing', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.photoButton.click();
    await app.photoTools.getByRole('button', { name: 'Remove photo' }).click();
    await expect(app.photoTools.getByText('Remove this photo? This cannot be undone.')).toBeVisible();
    const keep = app.photoTools.getByRole('button', { name: 'Keep it' });
    await expect(keep).toBeFocused();
    await keep.click();
    await expect(app.photoTools.getByRole('button', { name: 'Remove photo' })).toBeFocused();
    await expect(app.photo).toBeVisible();
  });

  test('Escape answers the question with Keep it', async ({ app, page }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.photoButton.click();
    await app.photoTools.getByRole('button', { name: 'Remove photo' }).click();
    await page.keyboard.press('Escape');
    await expect(app.photoTools.getByRole('button', { name: 'Remove photo' })).toBeFocused();
    await expect(app.photo).toBeVisible();
  });

  test('Yes, remove it takes the photo off the recipe and out of the lists', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.photoButton.click();
    await app.photoTools.getByRole('button', { name: 'Remove photo' }).click();
    await app.photoTools.getByRole('button', { name: 'Yes, remove it' }).click();

    await expect(app.status).toHaveText('Photo removed');
    await expect(app.photo).toHaveCount(0);
    await expect(app.photoButton).toHaveText('Add photo');
    await expect(app.photoButton).toBeFocused();
    await expect(app.photoTools).toBeHidden();
    await app.go('#/all');
    await expect(app.cardThumb('Three bean chili')).toHaveCount(0);
  });
});

test.describe('photos in the recipe lists', () => {
  test('a recipe with a photo shows a small square of it on its card, and the others show none', async ({ app, page }) => {
    await app.open(CHILI);
    await app.addPhoto(photoFile(600, 300, BLUE));
    await app.go('#/all');

    const thumb = app.cardThumb('Three bean chili');
    await expect(thumb).toBeVisible();
    expect(await app.naturalSize(thumb)).toEqual({ w: 128, h: 128 });
    expect(near(await middleColour(thumb), BLUE)).toBe(true);
    /* Decoration: the title beside it already names the recipe. */
    await expect(thumb).toHaveAttribute('alt', '');
    await expect(page.locator('img.card-thumb')).toHaveCount(1);
    await app.expectNoSidewaysScroll();
  });

  test('the thumbnail also shows in search results, and the card still opens the recipe', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.go('#/search/chili');
    await expect(app.cardThumb('Three bean chili')).toBeVisible();
    await app.card('Three bean chili').getByRole('link', { name: 'Three bean chili' }).click();
    await expect(app.h1).toHaveText('Three bean chili');
    await expect(app.photo).toBeVisible();
  });

  test('a picture smaller than a thumbnail is not blown up', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto(photoFile(60, 40));
    await app.go('#/all');
    expect(await app.naturalSize(app.cardThumb('Three bean chili'))).toEqual({ w: 40, h: 40 });
  });
});

test.describe('accessibility with a photo', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('the recipe page with a photo and the choices open', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.photoButton.click();
    await expect(app.photoTools).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });

  test('the question before removing', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.photoButton.click();
    await app.photoTools.getByRole('button', { name: 'Remove photo' }).click();
    await app.expectNoSeriousA11yViolations();
  });

  test('a list with a thumbnail', async ({ app }) => {
    await app.open(CHILI);
    await app.addPhoto();
    await app.go('#/all');
    await expect(app.cardThumb('Three bean chili')).toBeVisible();
    await app.expectNoSeriousA11yViolations();
  });
});
