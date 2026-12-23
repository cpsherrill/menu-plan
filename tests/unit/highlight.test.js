/* search.js: highlight() turns untrusted recipe text into HTML. Its output goes
   straight into innerHTML, so the tests are strict about what may come out. */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { highlight } from '../../public/search.js';

/* The text a browser would show for a piece of highlight() output. Fails if the
   output holds any markup other than <mark> or any character that should have been escaped. */
function shownText(html) {
  const withoutMarks = html.replaceAll('<mark>', '').replaceAll('</mark>', '');
  assert.doesNotMatch(withoutMarks, /[<>"']/, 'raw markup characters in: ' + html);
  assert.doesNotMatch(withoutMarks, /&(?!(amp|lt|gt|quot|#39);)/, 'stray ampersand in: ' + html);
  return withoutMarks
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
}
const marked = (html) => [...html.matchAll(/<mark>(.*?)<\/mark>/g)].map((m) => m[1]);

describe('highlight: what gets marked', () => {
  test('wraps the matching word and leaves the rest of the line as it was', () => {
    assert.equal(highlight('1 can black beans, drained', 'bean'), '1 can black <mark>beans</mark>, drained');
  });

  test('marks the whole word when the query is only its start', () => {
    assert.equal(highlight('2 lb tomatoes', 'tom'), '2 lb <mark>tomatoes</mark>');
  });

  test('marks singular for a plural query and plural for a singular query', () => {
    assert.deepEqual(marked(highlight('1 tomato, or 2 small tomatoes', 'tomatoes')), ['tomato', 'tomatoes']);
    assert.deepEqual(marked(highlight('1 berry, 2 berries', 'berry')), ['berry', 'berries']);
  });

  test('marks every query word, wherever it appears', () => {
    assert.deepEqual(marked(highlight('1 can black beans, or canned pinto beans', 'bean can')), ['can', 'beans', 'canned', 'beans']);
  });

  test('keeps the case and accents of the original text', () => {
    assert.equal(highlight('2 Jalape\u00f1os, seeded', 'jalapeno'), '2 <mark>Jalape\u00f1os</mark>, seeded');
  });

  test('marks an accented word written with combining marks', () => {
    assert.equal(highlight('2 jalapen\u0303os, seeded', 'jalapeno'), '2 <mark>jalapen\u0303os</mark>, seeded');
  });

  test('treats a word with an apostrophe as one word', () => {
    assert.equal(highlight("1 jar Nonna's sauce", 'nonnas'), '1 jar <mark>Nonna&#39;s</mark> sauce');
    assert.equal(highlight('1 jar Nonna\u2019s sauce', "nonna's"), '1 jar <mark>Nonna\u2019s</mark> sauce');
  });

  test('marks nothing when no word matches', () => {
    assert.equal(highlight('1 cup rolled oats', 'bean'), '1 cup rolled oats');
  });

  test('does not mark the middle of a word', () => {
    assert.equal(highlight('1 cup buttermilk', 'milk'), '1 cup buttermilk');
  });

  test('marks nothing for an empty query', () => {
    for (const q of ['', '   ', null, undefined, '?!']) {
      assert.equal(highlight('1 can beans', q), '1 can beans');
    }
  });

  test('returns an empty string for missing text', () => {
    assert.equal(highlight(null, 'bean'), '');
    assert.equal(highlight(undefined, 'bean'), '');
    assert.equal(highlight('', 'bean'), '');
  });

  test('accepts a number as the text', () => {
    assert.equal(highlight(12, '12'), '<mark>12</mark>');
  });
});

describe('highlight: output is safe to use as HTML', () => {
  test('escapes markup in the text, including inside a marked word', () => {
    assert.equal(highlight('<script>alert("beans")</script>', 'bean'),
      '&lt;script&gt;alert(&quot;<mark>beans</mark>&quot;)&lt;/script&gt;');
  });

  test('escapes quotes and ampersands', () => {
    assert.equal(highlight(`salt & "pepper" 'n' <herbs>`, 'pepper'),
      `salt &amp; &quot;<mark>pepper</mark>&quot; &#39;n&#39; &lt;herbs&gt;`);
  });

  test('a tag name that matches the query is marked but stays inert', () => {
    assert.equal(highlight('<img src=x onerror=alert(1)>', 'img onerror'),
      '&lt;<mark>img</mark> src=x <mark>onerror</mark>=alert(1)&gt;');
  });

  test('never copies the query into the output', () => {
    const html = highlight('1 can beans', '<script>alert(document.cookie)</script> "bean" <i>');
    assert.equal(html, '1 can <mark>beans</mark>');
  });

  test('text that already contains <mark> is escaped, not trusted', () => {
    assert.equal(highlight('<mark>beans</mark>', 'bean'), '&lt;mark&gt;<mark>beans</mark>&lt;/mark&gt;');
  });

  test('hostile text never produces markup and is shown exactly as written, whatever the query', () => {
    const texts = [
      '<script>alert(1)</script>',
      '"><img src=x onerror=alert(1)>',
      "'; DROP TABLE recipes; --",
      '</mark><script>x</script>',
      '&lt;b&gt; &amp; &#39; &quot;',
      '<<>>""\'\'&&',
      'javascript:alert(1)',
      '2 cups <b>flour</b> & 1 "pinch" of salt',
      'tab\tand\nnewline <br>',
      '\u202Eevil\u202C <a href="x">y</a>',
      'bu\u00f1uelos <i>bun\u0303uelos</i>',
    ];
    const queries = ['', 'script', '<script>', 'alert img b', '" \' & < >', 'mark', 'flour salt', 'a', 'x y', 'bunuelos'];
    for (const text of texts) {
      for (const q of queries) {
        assert.equal(shownText(highlight(text, q)), text, `text ${JSON.stringify(text)} with query ${JSON.stringify(q)}`);
      }
    }
  });

  test('mark tags are always balanced and never nested', () => {
    const html = highlight('beans <beans> "beans" beans&beans', 'bean');
    assert.equal(html.split('<mark>').length, html.split('</mark>').length);
    assert.doesNotMatch(html, /<mark>[^<]*<mark>/);
    assert.equal(marked(html).length, 5);
  });
});
