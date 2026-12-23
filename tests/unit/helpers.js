/* Shared helpers for the unit tests. Everything here is synthetic. */

let seq = 0;

/* A fresh recipe object. search() caches its index per object, so tests never reuse one. */
export function recipe(title, fields = {}) {
  seq += 1;
  return { id: 'test-' + seq, title, ...fields };
}

export const titles = (matches) => matches.map((m) => m.recipe.title);

/* The groups of a search result as plain title lists, for one-line assertions. */
export function grouped(result) {
  return {
    title: titles(result.titleMatches),
    tag: titles(result.tagMatches),
    ingredient: titles(result.ingredientMatches),
    fuzzy: titles(result.fuzzyMatches),
  };
}

/* Runs fn with the process in another time zone, then puts the old one back. */
export function inTimeZone(zone, fn) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
}

/* Resolves after the microtask queue has drained, which is when the demo store delivers snapshots. */
export const settled = () => new Promise((resolve) => setImmediate(resolve));
