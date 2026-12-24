/* photo.js: the sizing and checking that needs no browser. What a browser does with a
   chosen file (decoding, scaling, encoding) is covered by tests/e2e/photos.spec.js. */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  fitSize, squareCrop, thumbSrc, photoMeta, photoSrc,
  PHOTO_MAX_EDGE, THUMB_EDGE, MAX_DATA_CHARS, MAX_THUMB_CHARS,
} from '../../public/photo.js';

const THUMB = 'data:image/jpeg;base64,QUJDRA==';

describe('fitSize', () => {
  test('leaves a photo that already fits alone', () => {
    assert.deepEqual(fitSize(800, 600), { w: 800, h: 600 });
    assert.deepEqual(fitSize(PHOTO_MAX_EDGE, PHOTO_MAX_EDGE), { w: PHOTO_MAX_EDGE, h: PHOTO_MAX_EDGE });
    assert.deepEqual(fitSize(1, 1), { w: 1, h: 1 });
  });

  test('scales a larger photo so its longest edge is the limit, keeping its shape', () => {
    assert.deepEqual(fitSize(4000, 3000), { w: 1600, h: 1200 });
    assert.deepEqual(fitSize(3000, 4000), { w: 1200, h: 1600 });
    assert.deepEqual(fitSize(3000, 2000), { w: 1600, h: 1067 });
    assert.deepEqual(fitSize(4032, 3024, 1280), { w: 1280, h: 960 });
  });

  test('never enlarges', () => {
    assert.deepEqual(fitSize(200, 100, 1600), { w: 200, h: 100 });
  });

  test('never returns an edge of zero, however thin the photo', () => {
    assert.deepEqual(fitSize(10000, 2), { w: 1600, h: 1 });
    assert.deepEqual(fitSize(2, 10000), { w: 1, h: 1600 });
  });

  test('rounds sizes that are not whole numbers', () => {
    assert.deepEqual(fitSize(800.4, 599.6), { w: 800, h: 600 });
  });

  test('answers zero by zero for anything that is not a size', () => {
    for (const [w, h] of [[0, 100], [100, 0], [-5, 100], [NaN, 100], ['800', 600], [null, null], [Infinity, 10]]) {
      assert.deepEqual(fitSize(w, h), { w: 0, h: 0 }, `${w} x ${h}`);
    }
    assert.deepEqual(fitSize(800, 600, 0), { w: 0, h: 0 });
  });
});

describe('squareCrop', () => {
  test('takes the middle of a wide photo', () => {
    assert.deepEqual(squareCrop(300, 100), { x: 100, y: 0, side: 100 });
  });
  test('takes the middle of a tall photo', () => {
    assert.deepEqual(squareCrop(100, 301), { x: 0, y: 100, side: 100 });
  });
  test('takes all of a square one', () => {
    assert.deepEqual(squareCrop(128, 128), { x: 0, y: 0, side: 128 });
  });
  test('the crop always lies inside the photo', () => {
    for (const [w, h] of [[1, 1], [7, 3], [3, 7], [4032, 3024], [1001, 1000]]) {
      const c = squareCrop(w, h);
      assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.side <= w && c.y + c.side <= h, `${w} x ${h}`);
    }
  });
});

describe('thumbSrc', () => {
  test('passes a small inline JPEG, PNG or WebP through unchanged', () => {
    assert.equal(thumbSrc({ thumb: THUMB }), THUMB);
    assert.equal(thumbSrc({ thumb: 'data:image/png;base64,QUJD' }), 'data:image/png;base64,QUJD');
    assert.equal(thumbSrc({ thumb: 'data:image/webp;base64,QUJD' }), 'data:image/webp;base64,QUJD');
  });

  test('refuses anything that is not an inline image, so stored text can never become a request or a script', () => {
    const bad = [
      'https://example.com/a.jpg', '//example.com/a.jpg', 'javascript:alert(1)', 'a.jpg',
      'data:text/html;base64,QUJD', 'data:image/svg+xml;base64,QUJD', 'data:image/jpeg,QUJD',
      'data:image/jpeg;base64,', 'data:image/jpeg;base64,QUJD" onerror="x', 'data:image/jpeg;base64,QU JD',
      ' data:image/jpeg;base64,QUJD', 'data:image/jpeg;base64,QUJD\n', '',
    ];
    for (const thumb of bad) assert.equal(thumbSrc({ thumb }), '', JSON.stringify(thumb));
  });

  test('refuses a thumbnail too large to ride along with every recipe', () => {
    const head = 'data:image/jpeg;base64,';
    assert.notEqual(thumbSrc({ thumb: head + 'A'.repeat(MAX_THUMB_CHARS - head.length) }), '');
    assert.equal(thumbSrc({ thumb: head + 'A'.repeat(MAX_THUMB_CHARS) }), '');
  });

  test('answers nothing for a recipe with no photo, or a photo field of the wrong kind', () => {
    for (const photo of [null, undefined, '', 'photo', 7, [], {}, { thumb: 7 }, { thumb: null }]) assert.equal(thumbSrc(photo), '');
  });
});

describe('photoMeta', () => {
  test('tidies a stored summary', () => {
    assert.deepEqual(photoMeta({ w: 1600, h: 1200, v: 1798000000000, thumb: THUMB }), { w: 1600, h: 1200, v: 1798000000000, thumb: THUMB, credit: '' });
  });

  test('keeps a credit, trimmed and cut to a sensible length', () => {
    assert.equal(photoMeta({ w: 4, h: 3, v: 1, credit: '  A cookbook ' }).credit, 'A cookbook');
    assert.equal(photoMeta({ w: 4, h: 3, v: 1, credit: 'x'.repeat(500) }).credit.length, 120);
    assert.equal(photoMeta({ w: 4, h: 3, v: 1, credit: 7 }).credit, '');
  });

  test('accepts a version that is text, as an import script might write', () => {
    assert.equal(photoMeta({ w: 4, h: 3, v: 'import-1' }).v, 'import-1');
  });

  test('drops a thumbnail that is not safe to show, and keeps the photo', () => {
    assert.deepEqual(photoMeta({ w: 4, h: 3, v: 1, thumb: 'https://example.com/a.jpg' }), { w: 4, h: 3, v: 1, thumb: '', credit: '' });
  });

  test('says there is no photo when the summary is missing or incomplete', () => {
    const none = [null, undefined, '', 'yes', true, {}, { w: 4, h: 3 }, { w: 0, h: 3, v: 1 }, { w: 4, h: -3, v: 1 },
      { w: '4', h: 3, v: 1 }, { w: 4, h: 3, v: '' }, { w: 4, h: 3, v: null }, { w: 4, h: 3, v: NaN }];
    for (const photo of none) assert.equal(photoMeta(photo), null, JSON.stringify(photo));
  });
});

describe('photoSrc', () => {
  test('turns a stored photo into an image address', () => {
    assert.equal(photoSrc({ data: 'QUJD', type: 'image/jpeg', w: 4, h: 3 }), 'data:image/jpeg;base64,QUJD');
    assert.equal(photoSrc({ data: 'QUJDRA==', type: 'image/png' }), 'data:image/png;base64,QUJDRA==');
  });

  test('treats an unknown type as JPEG rather than trusting it', () => {
    assert.equal(photoSrc({ data: 'QUJD', type: 'text/html' }), 'data:image/jpeg;base64,QUJD');
    assert.equal(photoSrc({ data: 'QUJD' }), 'data:image/jpeg;base64,QUJD');
  });

  test('answers nothing when there is no usable photo', () => {
    const none = [null, undefined, 'QUJD', {}, { data: '' }, { data: 7 }, { data: 'not base64!' }, { data: 'QUJD"><script>' },
      { data: 'A'.repeat(MAX_DATA_CHARS + 5) }];
    for (const doc of none) assert.equal(photoSrc(doc), '', String(JSON.stringify(doc)).slice(0, 60));
  });

  test('accepts a photo right at the size limit', () => {
    assert.notEqual(photoSrc({ data: 'A'.repeat(MAX_DATA_CHARS) }), '');
  });
});

describe('the limits fit together', () => {
  test('a stored photo fits in a Firestore document with room to spare', () => {
    assert.ok(MAX_DATA_CHARS < 1024 * 1024 - 50000);
  });
  test('a thumbnail is at least as large, in pixels, as the list shows it on a sharp screen', () => {
    assert.ok(THUMB_EDGE >= 112);
  });
});
