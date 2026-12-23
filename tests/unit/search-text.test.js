/* search.js: the small text helpers that everything else is built on. */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml, normalize, stem, tokens, isHeading, headingText, recipeTags, tagCounts, byTitle,
} from '../../public/search.js';

describe('escapeHtml', () => {
  test('escapes the five characters that matter in HTML text and attributes', () => {
    assert.equal(escapeHtml(`<a href="x" title='y'>Salt & pepper</a>`),
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;Salt &amp; pepper&lt;/a&gt;');
  });

  test('escapes an ampersand that is already part of an entity', () => {
    assert.equal(escapeHtml('&lt;'), '&amp;lt;');
  });

  test('turns null and undefined into an empty string', () => {
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
  });

  test('accepts values that are not strings', () => {
    assert.equal(escapeHtml(45), '45');
    assert.equal(escapeHtml(0), '0');
    assert.equal(escapeHtml(false), 'false');
  });
});

describe('normalize', () => {
  test('lowercases', () => {
    assert.equal(normalize('Three BEAN Chili'), 'three bean chili');
  });

  test('removes accents, whether typed as one character or as a letter plus a combining mark', () => {
    assert.equal(normalize('Bu\u00f1uelos'), 'bunuelos');
    assert.equal(normalize('Bun\u0303uelos'), 'bunuelos');
    assert.equal(normalize('Cr\u00e8me br\u00fbl\u00e9e'), 'creme brulee');
  });

  test('drops apostrophes so a possessive stays one word', () => {
    assert.equal(normalize("Mom's chili"), 'moms chili');
    assert.equal(normalize('Mom\u2019s chili'), 'moms chili');
  });

  test('turns punctuation into spaces and collapses runs of white space', () => {
    assert.equal(normalize('  stir-fry,  (weeknight)!\n'), 'stir fry weeknight');
    assert.equal(normalize('1/2 cup'), '1 2 cup');
  });

  test('keeps digits and letters from other scripts', () => {
    assert.equal(normalize('7-Layer Dip'), '7 layer dip');
    assert.equal(normalize('\u9903\u5b50 dumplings'), '\u9903\u5b50 dumplings');
  });

  test('returns an empty string for nothing, white space, or punctuation alone', () => {
    for (const value of [null, undefined, '', '   ', '!!!', '\t\n']) assert.equal(normalize(value), '');
  });

  test('accepts numbers', () => {
    assert.equal(normalize(12), '12');
  });
});

describe('stem', () => {
  const cases = [
    ['beans', 'bean'], ['bean', 'bean'],
    ['tomatoes', 'tomato'], ['tomato', 'tomato'], ['potatoes', 'potato'],
    ['berries', 'berry'], ['berry', 'berry'],
    ['cookies', 'cooky'], ['cookie', 'cooky'],
    ['pies', 'pie'], ['pie', 'pie'],
    ['radishes', 'radish'], ['peaches', 'peach'], ['boxes', 'box'], ['glasses', 'glass'],
    ['leaves', 'leaf'], ['loaves', 'loaf'], ['halves', 'half'], ['knives', 'knife'],
    ['chilies', 'chili'], ['chillies', 'chilli'], ['chiles', 'chile'],
    ['eggs', 'egg'], ['peas', 'pea'], ['oats', 'oat'],
  ];
  for (const [word, expected] of cases) {
    test(`${word} becomes ${expected}`, () => assert.equal(stem(word), expected));
  }

  test('leaves words alone that only look plural', () => {
    for (const word of ['hummus', 'asparagus', 'couscous', 'swiss', 'glass', 'bus', 'gas', 'rice']) {
      assert.equal(stem(word), word);
    }
  });

  test('gives a singular and its plural the same stem', () => {
    const pairs = [
      ['bean', 'beans'], ['tomato', 'tomatoes'], ['berry', 'berries'], ['cookie', 'cookies'],
      ['pie', 'pies'], ['leaf', 'leaves'], ['dish', 'dishes'], ['carrot', 'carrots'], ['egg', 'eggs'],
    ];
    for (const [one, many] of pairs) assert.equal(stem(one), stem(many), `${one} / ${many}`);
  });
});

describe('tokens', () => {
  test('splits normalized text into words, each with its stem', () => {
    assert.deepEqual(tokens('  Black  BEANS, drained '), [
      { raw: 'black', stem: 'black' },
      { raw: 'beans', stem: 'bean' },
      { raw: 'drained', stem: 'drained' },
    ]);
  });

  test('returns no tokens for empty input', () => {
    assert.deepEqual(tokens(''), []);
    assert.deepEqual(tokens('  ...  '), []);
    assert.deepEqual(tokens(null), []);
  });
});

describe('ingredient sub-headings', () => {
  test('a line ending in a colon is a heading', () => {
    assert.equal(isHeading('Sauce:'), true);
    assert.equal(isHeading('  For the topping:  '), true);
    assert.equal(isHeading('Sauce\uFF1A'), true);
  });

  test('a colon in the middle of a line does not make a heading', () => {
    assert.equal(isHeading('Note: use ripe tomatoes'), false);
    assert.equal(isHeading('1 cup flour'), false);
  });

  test('a lone colon, an empty line and a missing value are not headings', () => {
    assert.equal(isHeading(':'), false);
    assert.equal(isHeading(''), false);
    assert.equal(isHeading(null), false);
    assert.equal(isHeading(undefined), false);
  });

  test('headingText strips the colon and the surrounding space', () => {
    assert.equal(headingText('  For the topping:  '), 'For the topping');
    assert.equal(headingText('Sauce\uFF1A'), 'Sauce');
    assert.equal(headingText(null), '');
  });
});

describe('recipeTags', () => {
  test('returns the tags trimmed, in their original order', () => {
    assert.deepEqual(recipeTags({ tags: [' Dinner ', 'Vegetarian'] }), ['Dinner', 'Vegetarian']);
  });

  test('drops blanks and repeats that differ only by case, keeping the first spelling', () => {
    assert.deepEqual(recipeTags({ tags: ['Soup', '', '  ', 'soup', 'SOUP', 'Lunch'] }), ['Soup', 'Lunch']);
  });

  test('a recipe marked quick counts as tagged Quick', () => {
    assert.deepEqual(recipeTags({ tags: ['Dinner'], quick: true }), ['Dinner', 'Quick']);
    assert.deepEqual(recipeTags({ quick: true }), ['Quick']);
  });

  test('does not add Quick twice when the tag is already there', () => {
    assert.deepEqual(recipeTags({ tags: ['quick', 'Dinner'], quick: true }), ['quick', 'Dinner']);
  });

  test('only a real true marks a recipe as quick', () => {
    for (const quick of [false, null, undefined, 'true', 1]) {
      assert.deepEqual(recipeTags({ tags: ['Dinner'], quick }), ['Dinner']);
    }
  });

  test('copes with missing or malformed tags', () => {
    assert.deepEqual(recipeTags({}), []);
    assert.deepEqual(recipeTags({ tags: null }), []);
    assert.deepEqual(recipeTags({ tags: 7 }), []);
    assert.deepEqual(recipeTags(null), []);
    assert.deepEqual(recipeTags(undefined), []);
    assert.deepEqual(recipeTags({ tags: ['Soup', null, { name: 'x' }, ['nested'], 2024] }), ['Soup', '2024']);
  });
});

describe('tagCounts', () => {
  test('counts recipes per tag, most used first, ties in alphabetical order', () => {
    const list = [
      { tags: ['Dinner', 'Soup'] },
      { tags: ['Dinner', 'Baking'] },
      { tags: ['Dinner'] },
      { tags: ['Soup', 'Baking'] },
      { tags: ['Appetizer'] },
    ];
    assert.deepEqual(tagCounts(list), [
      { tag: 'Dinner', count: 3 },
      { tag: 'Baking', count: 2 },
      { tag: 'Soup', count: 2 },
      { tag: 'Appetizer', count: 1 },
    ]);
  });

  test('groups tags that differ only by case under the first spelling seen', () => {
    assert.deepEqual(tagCounts([{ tags: ['Soup'] }, { tags: ['soup'] }, { tags: ['SOUP'] }]), [{ tag: 'Soup', count: 3 }]);
  });

  test('counts the implied Quick tag', () => {
    assert.deepEqual(tagCounts([{ quick: true }, { quick: true, tags: ['Quick'] }, { quick: false }]), [{ tag: 'Quick', count: 2 }]);
  });

  test('counts a tag once per recipe even when the recipe repeats it', () => {
    assert.deepEqual(tagCounts([{ tags: ['Soup', 'soup'] }]), [{ tag: 'Soup', count: 1 }]);
  });

  test('returns an empty list for no recipes', () => {
    assert.deepEqual(tagCounts([]), []);
    assert.deepEqual(tagCounts(null), []);
    assert.deepEqual(tagCounts(undefined), []);
  });
});

describe('byTitle', () => {
  const sorted = (list) => list.map((title) => ({ title })).sort(byTitle).map((r) => r.title);

  test('sorts ignoring case and accents', () => {
    assert.deepEqual(sorted(['banana bread', 'Apple pie', '\u00c1rbol salsa', 'Carrot cake']),
      ['Apple pie', '\u00c1rbol salsa', 'banana bread', 'Carrot cake']);
  });

  test('sorts numbers by value, not digit by digit', () => {
    assert.deepEqual(sorted(['Soup 10', 'Soup 9', 'Soup 2']), ['Soup 2', 'Soup 9', 'Soup 10']);
  });

  test('puts recipes with no title first instead of throwing', () => {
    assert.deepEqual([{ title: 'Beans' }, {}, { title: null }].sort(byTitle).map((r) => r.title ?? ''), ['', '', 'Beans']);
  });
});
