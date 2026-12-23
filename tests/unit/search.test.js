/* search.js: grouping, ranking and matching rules of search(). */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { search } from '../../public/search.js';
import { recipes as demoRecipes } from '../../public/demo-data.js';
import { recipe, titles, grouped } from './helpers.js';

const EMPTY = { title: [], tag: [], ingredient: [], fuzzy: [] };

describe('result groups', () => {
  test('title matches, tag matches and ingredient matches come back as three separate groups', () => {
    const box = [
      recipe('Tomato soup'),
      recipe('Garden salad', { tags: ['Tomato'] }),
      recipe('Weeknight chili', { ingredients: ['1 can diced tomatoes'] }),
      recipe('Buttered toast', { tags: ['Breakfast'], ingredients: ['2 slices bread'] }),
    ];
    const res = search(box, 'tomato');
    assert.deepEqual(grouped(res), { title: ['Tomato soup'], tag: ['Garden salad'], ingredient: ['Weeknight chili'], fuzzy: [] });
    assert.equal(res.total, 3);
    assert.deepEqual(res.tagNames, ['Tomato']);
  });

  test('a recipe appears once, in the strongest group it qualifies for', () => {
    const everywhere = recipe('Tomato soup', { tags: ['Tomato'], ingredients: ['2 lb tomatoes'] });
    const tagAndLine = recipe('Garden salad', { tags: ['Tomato'], ingredients: ['3 tomatoes'] });
    const res = search([everywhere, tagAndLine], 'tomato');
    assert.deepEqual(grouped(res), { ...EMPTY, title: ['Tomato soup'], tag: ['Garden salad'] });
    assert.equal(res.total, 2);
  });

  test('total counts the three exact groups', () => {
    const res = search(demoRecipes, 'tomato');
    assert.equal(res.total, res.titleMatches.length + res.tagMatches.length + res.ingredientMatches.length);
    assert.equal(res.total, 3);
  });

  test('the query is echoed back trimmed', () => {
    assert.equal(search([], '  green beans ').query, 'green beans');
  });

  test('the recipes in the result are the very objects that were passed in', () => {
    const soup = recipe('Tomato soup');
    assert.equal(search([soup], 'soup').titleMatches[0].recipe, soup);
  });
});

describe('title matches', () => {
  test('rank: exact title, then titles starting with the query, then whole words, then word prefixes', () => {
    const box = [
      recipe('Mung beansprouts'),
      recipe('Green beans'),
      recipe('Black bean tacos'),
      recipe('Beansprout stir-fry'),
      recipe('Bean salad'),
      recipe('Bean'),
    ];
    assert.deepEqual(titles(search(box, 'bean').titleMatches), [
      'Bean',
      'Bean salad', 'Beansprout stir-fry',
      'Black bean tacos', 'Green beans',
      'Mung beansprouts',
    ]);
  });

  test('ties within a rank are alphabetical, ignoring case', () => {
    const box = [recipe('zucchini soup'), recipe('Carrot soup'), recipe('apple soup')];
    assert.deepEqual(titles(search(box, 'soup').titleMatches), ['apple soup', 'Carrot soup', 'zucchini soup']);
  });

  test('an exact title wins whatever its case, accents or punctuation', () => {
    const box = [recipe('Stir fry noodles'), recipe('Stir-Fry')];
    assert.deepEqual(titles(search(box, 'stir fry').titleMatches), ['Stir-Fry', 'Stir fry noodles']);
  });

  test('a recipe with every word in its title comes before one that needs its ingredients too', () => {
    const box = [
      recipe('Bean chili', { ingredients: ['2 cans pintos', '1 t cumin', '1 onion'] }),
      recipe('Cumin bean dip'),
    ];
    const res = search(box, 'bean cumin');
    assert.deepEqual(titles(res.titleMatches), ['Cumin bean dip', 'Bean chili']);
    assert.deepEqual(res.titleMatches[0].lines, []);
    assert.deepEqual(res.titleMatches[1].lines, ['1 t cumin'], 'only the words missing from the title are looked up in the ingredients');
  });

  test('plain title matches carry no ingredient lines', () => {
    const res = search([recipe('Tomato soup', { ingredients: ['2 lb tomatoes'] })], 'tomato');
    assert.deepEqual(res.titleMatches[0].lines, []);
  });
});

describe('tag matches', () => {
  test('lists recipes alphabetically and names the tags that matched, in their own spelling', () => {
    const box = [
      recipe('Pancakes', { tags: ['Breakfast'] }),
      recipe('Granola', { tags: ['breakfast', 'Snack'] }),
      recipe('Roast carrots', { tags: ['Side'] }),
    ];
    const res = search(box, 'breakfast');
    assert.deepEqual(titles(res.tagMatches), ['Granola', 'Pancakes']);
    assert.deepEqual(res.tagNames, ['Breakfast'], 'spelling differences collapse to the first one seen');
  });

  test('the words of a query may be spread over several tags', () => {
    const box = [
      recipe('Lentil stew', { tags: ['Dinner', 'Vegetarian'] }),
      recipe('Roast chicken', { tags: ['Dinner'] }),
    ];
    const res = search(box, 'vegetarian dinner');
    assert.deepEqual(grouped(res), { ...EMPTY, tag: ['Lentil stew'] });
    assert.deepEqual(res.tagNames, ['Vegetarian', 'Dinner'], 'in the order of the query words');
  });

  test('a hyphenated tag matches with or without the hyphen', () => {
    const box = [recipe('Rice bowl', { tags: ['Gluten-free'] })];
    for (const q of ['gluten-free', 'gluten free', 'Gluten', 'free']) {
      assert.deepEqual(titles(search(box, q).tagMatches), ['Rice bowl'], q);
    }
  });

  test('searching for quick finds recipes marked quick, as if they were tagged', () => {
    const box = [recipe('Fried rice', { quick: true }), recipe('Slow roast', { quick: false }), recipe('Toast', { quick: null })];
    const res = search(box, 'quick');
    assert.deepEqual(titles(res.tagMatches), ['Fried rice']);
    assert.deepEqual(res.tagNames, ['Quick']);
  });
});

describe('ingredient matches', () => {
  test('carry the lines that matched so they can be shown', () => {
    const box = [recipe('Weeknight chili', { ingredients: ['1 can black beans', '1 onion', '1 can kidney beans'] })];
    const res = search(box, 'bean');
    assert.deepEqual(res.ingredientMatches[0].lines, ['1 can black beans', '1 can kidney beans']);
  });

  test('prefer a line holding every query word over lines holding one each', () => {
    const box = [recipe('Weeknight chili', { ingredients: ['1 can black beans', '1 black pepper', '2 cans kidney beans'] })];
    assert.deepEqual(search(box, 'black bean').ingredientMatches[0].lines, ['1 can black beans']);
  });

  test('fall back to lines holding any query word when no single line has them all', () => {
    const box = [recipe('Roast chicken', { ingredients: ['2 lemons', '1 chicken', '4 cloves garlic'] })];
    assert.deepEqual(search(box, 'garlic lemon').ingredientMatches[0].lines, ['2 lemons', '4 cloves garlic']);
  });

  test('show at most five lines', () => {
    const lines = Array.from({ length: 8 }, (_, i) => `${i + 1} cups stock`);
    assert.deepEqual(search([recipe('Big soup', { ingredients: lines })], 'stock').ingredientMatches[0].lines, lines.slice(0, 5));
  });

  test('are sorted by title', () => {
    const box = [
      recipe('Zesty rice', { ingredients: ['1 lime'] }),
      recipe('Avocado toast', { ingredients: ['half a lime'] }),
    ];
    assert.deepEqual(titles(search(box, 'lime').ingredientMatches), ['Avocado toast', 'Zesty rice']);
  });

  test('a sub-heading is neither searched nor shown as a matching line', () => {
    const box = [
      recipe('Plain noodles', { ingredients: ['Sauce:', '1 cup stock'] }),
      recipe('Saucy noodles', { ingredients: ['Sauce:', '2 T soy sauce'] }),
    ];
    const res = search(box, 'sauce');
    assert.deepEqual(titles(res.ingredientMatches), ['Saucy noodles']);
    assert.deepEqual(res.ingredientMatches[0].lines, ['2 T soy sauce']);
  });

  test('a recipe with every word in its ingredients is an ingredient match even when its title has one of them', () => {
    const box = [recipe('Bean chili', { ingredients: ['1 can beans', '1 t cumin'] })];
    const res = search(box, 'bean cumin');
    assert.deepEqual(grouped(res), { ...EMPTY, ingredient: ['Bean chili'] });
    assert.deepEqual(res.ingredientMatches[0].lines, ['1 can beans', '1 t cumin']);
  });

  test('query words may be spread over tags and ingredients', () => {
    const box = [recipe('Weeknight chili', { tags: ['Soup'], ingredients: ['1 can tomatoes', '1 onion'] })];
    const res = search(box, 'soup tomato');
    assert.deepEqual(grouped(res), { ...EMPTY, ingredient: ['Weeknight chili'] });
    assert.deepEqual(res.ingredientMatches[0].lines, ['1 can tomatoes']);
  });

  test('ingredients written as one block of text are read line by line', () => {
    const box = [recipe('Flatbread', { ingredients: '2 cups flour\r\n1 t salt\nwater' })];
    assert.deepEqual(search(box, 'salt').ingredientMatches[0].lines, ['1 t salt']);
  });
});

describe('every query word must match', () => {
  const box = [
    recipe('Tomato basil soup', { ingredients: ['2 cans tomatoes', '1 handful basil'] }),
    recipe('Tomato salad', { ingredients: ['3 tomatoes', '1 cucumber'] }),
    recipe('Pesto', { tags: ['Sauce'], ingredients: ['2 cups basil'] }),
  ];

  test('a recipe matching only some of the words is left out', () => {
    assert.deepEqual(grouped(search(box, 'tomato basil')), { ...EMPTY, title: ['Tomato basil soup'] });
  });

  test('one unknown word empties the results', () => {
    const res = search(box, 'tomato xyzzy');
    assert.equal(res.total, 0);
    assert.deepEqual(grouped(res), EMPTY);
  });

  test('word order in the query does not matter', () => {
    assert.deepEqual(grouped(search(box, 'basil tomato')), grouped(search(box, 'tomato basil')));
  });

  test('a repeated word changes nothing', () => {
    assert.deepEqual(grouped(search(box, 'basil basil')), grouped(search(box, 'basil')));
  });
});

describe('singular and plural', () => {
  const pairs = [
    ['bean', 'beans'],
    ['tomato', 'tomatoes'],
    ['berry', 'berries'],
    ['leaf', 'leaves'],
    ['peach', 'peaches'],
    ['cookie', 'cookies'],
  ];
  for (const [one, many] of pairs) {
    test(`${one} finds ${many} and ${many} finds ${one}, in titles and in ingredients`, () => {
      const box = () => [
        recipe(`Roasted ${one}`), recipe(`Roasted ${many}`),
        recipe('Singular line', { ingredients: [`1 ${one}`] }), recipe('Plural line', { ingredients: [`2 cups ${many}`] }),
      ];
      const expected = { ...EMPTY, title: [`Roasted ${one}`, `Roasted ${many}`].sort(), ingredient: ['Plural line', 'Singular line'] };
      assert.deepEqual(grouped(search(box(), one)), expected);
      assert.deepEqual(grouped(search(box(), many)), expected);
    });
  }

  test('the demo collection: bean and beans give the same answer', () => {
    assert.deepEqual(titles(search(demoRecipes, 'bean').titleMatches), ['Garlic green beans', 'Three bean chili']);
    assert.deepEqual(grouped(search(demoRecipes, 'beans')), grouped(search(demoRecipes, 'bean')));
    assert.deepEqual(grouped(search(demoRecipes, 'berries')), grouped(search(demoRecipes, 'berry')));
    assert.deepEqual(new Set(titles(search(demoRecipes, 'tomatoes').titleMatches)), new Set(titles(search(demoRecipes, 'tomato').titleMatches)));
  });

  test('a plural query means that word, not every word that starts the same way', () => {
    const box = () => [recipe('Peach cobbler'), recipe('Minted peas')];
    assert.deepEqual(titles(search(box(), 'peas').titleMatches), ['Minted peas']);
    assert.deepEqual(titles(search(box(), 'pea').titleMatches), ['Peach cobbler', 'Minted peas']);
  });
});

describe('accents and case', () => {
  test('an unaccented query finds an accented title', () => {
    assert.deepEqual(titles(search(demoRecipes, 'bunuelos').titleMatches), ['Bu\u00f1uelos']);
  });

  test('an accented query finds an unaccented title', () => {
    assert.deepEqual(titles(search([recipe('Creme brulee')], 'cr\u00e8me br\u00fbl\u00e9e').titleMatches), ['Creme brulee']);
  });

  test('accents are ignored in ingredients too', () => {
    const res = search([recipe('Cornbread', { ingredients: ['2 jalape\u00f1os, diced'] })], 'jalapeno');
    assert.deepEqual(res.ingredientMatches[0].lines, ['2 jalape\u00f1os, diced']);
  });

  test('it makes no difference whether an accent is one character or a combining mark', () => {
    const composed = 'bu\u00f1uelos';
    const decomposed = 'bun\u0303uelos';
    assert.deepEqual(titles(search([recipe('Bun\u0303uelos')], composed).titleMatches), ['Bun\u0303uelos']);
    assert.deepEqual(titles(search([recipe('Bu\u00f1uelos')], decomposed).titleMatches), ['Bu\u00f1uelos']);
  });

  test('case is ignored', () => {
    assert.deepEqual(grouped(search(demoRecipes, 'TOMATO Basil')), grouped(search(demoRecipes, 'tomato basil')));
  });

  test('apostrophes are ignored on both sides', () => {
    const box = () => [recipe("Grandma's stew"), recipe('Grandmas pie')];
    assert.deepEqual(titles(search(box(), 'grandmas').titleMatches), ["Grandma's stew", 'Grandmas pie']);
    assert.deepEqual(titles(search(box(), "grandma's").titleMatches), ["Grandma's stew", 'Grandmas pie']);
  });
});

describe('prefix matching', () => {
  test('the start of a word is enough, so results appear while typing', () => {
    for (const q of ['t', 'to', 'tom', 'toma', 'tomat', 'tomato']) {
      assert.ok(titles(search(demoRecipes, q).titleMatches).includes('Tomato basil soup'), q);
    }
  });

  test('the middle or the end of a word does not match', () => {
    const box = () => [recipe('Tomato soup', { tags: ['Tomato'], ingredients: ['tomatoes'] })];
    assert.equal(search(box(), 'mato').total, 0);
    assert.equal(search(box(), 'oup').total, 0);
  });

  test('each query word is matched as a prefix on its own', () => {
    assert.deepEqual(titles(search(demoRecipes, 'tom bas so').titleMatches), ['Tomato basil soup']);
  });

  test('a prefix can match different words', () => {
    const box = [recipe('Chicken pie'), recipe('Chickpea curry'), recipe('Cheese toast')];
    assert.deepEqual(titles(search(box, 'chick').titleMatches), ['Chicken pie', 'Chickpea curry']);
  });
});

describe('typo-tolerant fallback', () => {
  const box = () => [
    recipe('Lemon roast chicken', { ingredients: ['1 chicken', '1 t cumin'] }),
    recipe('Creamy mushroom pasta'),
    recipe('Three bean chili'),
  ];
  const fuzzy = (q, list = box()) => {
    const res = search(list, q);
    assert.equal(res.total, 0, `"${q}" should have no exact matches`);
    return titles(res.fuzzyMatches);
  };

  test('two letters swapped', () => assert.deepEqual(fuzzy('chikcen'), ['Lemon roast chicken']));
  test('a letter missing', () => assert.deepEqual(fuzzy('mushrom'), ['Creamy mushroom pasta']));
  test('a letter too many', () => assert.deepEqual(fuzzy('chickken'), ['Lemon roast chicken']));
  test('a wrong letter', () => assert.deepEqual(fuzzy('chicjen'), ['Lemon roast chicken']));
  test('a typo in the first letter', () => assert.deepEqual(fuzzy('xhicken'), ['Lemon roast chicken']));

  test('a typo in a word that is still being typed', () => {
    assert.deepEqual(fuzzy('chikc'), ['Lemon roast chicken']);
    assert.deepEqual(fuzzy('mushrm'), ['Creamy mushroom pasta']);
  });

  test('a typo in a plural is compared without the plural ending', () => {
    assert.deepEqual(fuzzy('chikcens'), ['Lemon roast chicken']);
  });

  test('every word of the query must be right or nearly right', () => {
    assert.deepEqual(fuzzy('three bean chilli'), ['Three bean chili']);
    assert.deepEqual(fuzzy('thee bean chilli'), [], 'a four-letter word gets no typo tolerance');
    assert.deepEqual(fuzzy('chilli xyzzy'), []);
  });

  test('close matches are sorted by title', () => {
    const list = [recipe('Pasta salad'), recipe('Baked pasta'), recipe('Pasta'), recipe('Rice')];
    assert.deepEqual(fuzzy('pasat', list), ['Baked pasta', 'Pasta', 'Pasta salad']);
  });

  test('does not fire when anything matched exactly', () => {
    const list = [recipe('Chicken soup'), recipe('Chickens of the sea'), recipe('Thicken a gravy')];
    const res = search(list, 'chicken');
    assert.deepEqual(titles(res.titleMatches), ['Chicken soup', 'Chickens of the sea']);
    assert.deepEqual(res.fuzzyMatches, [], 'Thicken is one letter away but exact matches exist');
  });

  test('does not fire when the only exact match is a tag or an ingredient', () => {
    const list = [recipe('Granola', { tags: ['Pasty'] }), recipe('Pasta')];
    const res = search(list, 'pasty');
    assert.deepEqual(grouped(res), { ...EMPTY, tag: ['Granola'] });
  });

  test('does not fire for words shorter than five letters', () => {
    assert.deepEqual(fuzzy('chli'), []);
    assert.deepEqual(fuzzy('baen'), []);
  });

  test('does not fire when two letters are wrong', () => {
    assert.deepEqual(fuzzy('chkcn'), []);
    assert.deepEqual(fuzzy('mushrrrom'), []);
    assert.deepEqual(fuzzy('kitchen'), []);
  });

  test('only looks at titles, never at tags or ingredients', () => {
    assert.deepEqual(fuzzy('cumim'), []);
    assert.deepEqual(fuzzy('dinnre', [recipe('Stew', { tags: ['Dinner'] })]), []);
  });

  test('close matches never count toward the total', () => {
    const res = search(box(), 'chikcen');
    assert.equal(res.total, 0);
    assert.equal(res.fuzzyMatches.length, 1);
  });
});

describe('empty queries', () => {
  for (const [name, q] of [['an empty string', ''], ['white space', '  \t\n '], ['null', null], ['undefined', undefined]]) {
    test(`${name} matches nothing and returns every group empty`, () => {
      assert.deepEqual(search(demoRecipes, q), {
        query: '', total: 0, titleMatches: [], tagMatches: [], tagNames: [], ingredientMatches: [], fuzzyMatches: [],
      });
    });
  }

  test('punctuation alone matches nothing', () => {
    const res = search(demoRecipes, ' ?!, ');
    assert.equal(res.query, '?!,');
    assert.equal(res.total, 0);
    assert.deepEqual(grouped(res), EMPTY);
  });
});

describe('recipes with missing or odd fields', () => {
  test('a recipe with nothing but a title is searchable by title', () => {
    assert.deepEqual(grouped(search([recipe('Taco night')], 'taco')), { ...EMPTY, title: ['Taco night'] });
    assert.deepEqual(grouped(search([recipe('Taco night')], 'salsa')), EMPTY);
  });

  test('null tags, ingredients and title do not break the search', () => {
    const box = [
      recipe(null, { tags: null, ingredients: null, quick: null }),
      recipe(undefined),
      recipe('', { tags: [], ingredients: [] }),
      recipe('Bean dip', { tags: null, ingredients: null, notes: null }),
    ];
    assert.deepEqual(grouped(search(box, 'bean')), { ...EMPTY, title: ['Bean dip'] });
    assert.deepEqual(grouped(search(box, 'null')), EMPTY, 'a missing title is not the word null');
    assert.deepEqual(grouped(search(box, 'undefined')), EMPTY);
    assert.deepEqual(grouped(search(box, 'beam dipp')), EMPTY);
  });

  test('entries that are not text are skipped, numbers are read as text', () => {
    const box = [recipe('Odd one', { tags: [null, 42, { a: 1 }, 'Snack'], ingredients: [null, 12, ['nested'], '', '  ', 'salt'] })];
    assert.deepEqual(titles(search(box, 'snack').tagMatches), ['Odd one']);
    assert.deepEqual(search(box, 'salt').ingredientMatches[0].lines, ['salt']);
    assert.deepEqual(search(box, '12').ingredientMatches[0].lines, ['12']);
    assert.equal(search(box, 'nested').total, 0);
  });

  test('a missing or empty recipe list gives an empty result', () => {
    for (const list of [null, undefined, []]) {
      const res = search(list, 'beans');
      assert.equal(res.total, 0);
      assert.deepEqual(grouped(res), EMPTY);
    }
  });

  test('searching twice gives the same answer', () => {
    assert.deepEqual(grouped(search(demoRecipes, 'garlic')), grouped(search(demoRecipes, 'garlic')));
  });
});

describe('the demo collection', () => {
  test('soup: the soup by name first, then the recipe tagged Soup', () => {
    const res = search(demoRecipes, 'soup');
    assert.deepEqual(grouped(res), { ...EMPTY, title: ['Tomato basil soup'], tag: ['Three bean chili'] });
    assert.deepEqual(res.tagNames, ['Soup']);
  });

  test('tomato: two titles, then the chili that contains tomatoes', () => {
    const res = search(demoRecipes, 'tomato');
    assert.deepEqual(titles(res.titleMatches), ['Tomato basil soup', 'Cucumber tomato salad']);
    assert.deepEqual(res.ingredientMatches.map((m) => [m.recipe.title, m.lines]), [['Three bean chili', ['1 can diced tomatoes']]]);
  });

  test('every demo recipe is found by its own full title, ranked first', () => {
    for (const r of demoRecipes) {
      assert.equal(search(demoRecipes, r.title).titleMatches[0].recipe.id, r.id, r.title);
    }
  });
});
