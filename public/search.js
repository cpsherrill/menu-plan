/* Menu Plan search: pure functions, no DOM.
   Matching rules: every query word must match; words match by prefix;
   singular and plural match each other; accents and case are ignored. */

const IRREGULAR = {
  leaves: 'leaf', loaves: 'loaf', halves: 'half', knives: 'knife',
  chilies: 'chili', chillies: 'chilli', chiles: 'chile',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/* Lower case, accents removed, punctuation turned into spaces. */
export function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Reduces a normalized word to its singular form. */
export function stem(word) {
  const w = word;
  if (w.length <= 3) return w;
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (w.endsWith('ies')) return w.length <= 4 ? w.slice(0, -1) : w.slice(0, -3) + 'y';
  if (w.endsWith('ie') && w.length > 4) return w.slice(0, -2) + 'y';
  if (w.endsWith('oes')) return w.slice(0, -2);
  if (/(ch|sh|ss|x|zz)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}

export function tokens(value) {
  const n = normalize(value);
  if (!n) return [];
  return n.split(' ').map((raw) => ({ raw, stem: stem(raw) }));
}

/* Does a word from the text satisfy a word from the query? */
function tokenMatches(t, q) {
  if (t.raw.startsWith(q.raw)) return true;
  /* A plural query word ("beans") means that word, not everything starting with "bean". */
  return q.stem !== q.raw ? t.stem === q.stem : t.stem.startsWith(q.stem);
}

const anyMatch = (toks, q) => toks.some((t) => tokenMatches(t, q));

/* A line that ends with a colon ("Sauce:") is a group sub-heading, not an item. */
export function isHeading(line) {
  return /[:\uFF1A]\s*$/.test(String(line ?? '')) && String(line).trim().length > 1;
}
export function headingText(line) {
  return String(line ?? '').trim().replace(/[:\uFF1A]\s*$/, '').trim();
}

function strings(value) {
  if (Array.isArray(value)) return value.filter((x) => typeof x === 'string' || typeof x === 'number').map(String);
  if (typeof value === 'string') return value.split(/\r?\n/);
  return [];
}

/* Tags for display and search. A recipe marked quick counts as tagged Quick. */
export function recipeTags(recipe) {
  const out = [];
  const seen = new Set();
  for (const raw of strings(recipe && recipe.tags)) {
    const tag = raw.trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  if (recipe && recipe.quick === true && !seen.has('quick')) out.push('Quick');
  return out;
}

/* [{ tag, count }] with the most used first. Tags are grouped ignoring case. */
export function tagCounts(recipes) {
  const map = new Map();
  for (const r of recipes || []) {
    for (const tag of recipeTags(r)) {
      const key = tag.toLowerCase();
      const entry = map.get(key);
      if (entry) entry.count += 1; else map.set(key, { tag, count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function byTitle(a, b) {
  return String(a.title ?? '').localeCompare(String(b.title ?? ''), undefined, { sensitivity: 'base', numeric: true });
}

const indexCache = new WeakMap();
function indexOf(recipe) {
  let ix = indexCache.get(recipe);
  if (ix) return ix;
  ix = {
    normTitle: normalize(recipe.title),
    title: tokens(recipe.title),
    tags: recipeTags(recipe).map((name) => ({ name, toks: tokens(name) })),
    lines: strings(recipe.ingredients)
      .map((text) => text.trim())
      .filter((text) => text && !isHeading(text))
      .map((text) => ({ text, toks: tokens(text) })),
  };
  indexCache.set(recipe, ix);
  return ix;
}

const MAX_LINES = 5;
/* Ingredient lines to show for a set of query words: lines holding all of them, else any of them. */
function matchedLines(ix, words) {
  if (!words.length) return [];
  let lines = ix.lines.filter((l) => words.every((w) => anyMatch(l.toks, w)));
  if (!lines.length) lines = ix.lines.filter((l) => words.some((w) => anyMatch(l.toks, w)));
  return lines.slice(0, MAX_LINES).map((l) => l.text);
}

/* Optimal string alignment distance, capped: returns 2 for anything above 1. */
function nearlyEqual(a, b) {
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i += 1;
  if (la === lb) {
    /* one substitution, or one swap of neighbours */
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  /* one insertion or deletion */
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

const FUZZY_MIN = 5;
function fuzzyTokenMatches(t, q) {
  if (tokenMatches(t, q)) return true;
  if (q.raw.length < FUZZY_MIN) return false;
  if (nearlyEqual(q.raw, t.raw) || nearlyEqual(q.stem, t.stem)) return true;
  /* still typing: compare against the start of the word */
  const n = q.raw.length;
  return t.raw.length > n && (nearlyEqual(q.raw, t.raw.slice(0, n)) || nearlyEqual(q.raw, t.raw.slice(0, n + 1)));
}

/* Returns the grouped results for a query:
   {
     query, total,
     titleMatches:      [{ recipe, lines }]   best title matches first
     tagMatches:        [{ recipe }]          every word found in the recipe's tags
     tagNames:          [string]              the tags that matched, for the group heading
     ingredientMatches: [{ recipe, lines }]   matched ingredient lines to highlight
     fuzzyMatches:      [{ recipe }]          near-miss titles, only when nothing else matched
   } */
export function search(recipes, query) {
  const q = tokens(query);
  const out = {
    query: String(query ?? '').trim(),
    total: 0,
    titleMatches: [],
    tagMatches: [],
    tagNames: [],
    ingredientMatches: [],
    fuzzyMatches: [],
  };
  if (!q.length) return out;
  const normQuery = normalize(query);
  const tagNames = new Map();
  const titled = [];

  for (const recipe of recipes || []) {
    const ix = indexOf(recipe);
    const inTitle = q.map((w) => anyMatch(ix.title, w));
    const tagHits = q.map((w) => ix.tags.filter((tag) => anyMatch(tag.toks, w)));
    const inLines = q.map((w) => ix.lines.some((l) => anyMatch(l.toks, w)));

    if (inTitle.every(Boolean)) {
      let rank = 3;
      if (ix.normTitle === normQuery) rank = 0;
      else if (ix.normTitle.startsWith(normQuery)) rank = 1;
      else if (q.every((w) => ix.title.some((t) => t.stem === w.stem))) rank = 2;
      titled.push({ recipe, lines: [], rank });
    } else if (tagHits.every((hits) => hits.length)) {
      out.tagMatches.push({ recipe });
      for (const hits of tagHits) for (const tag of hits) {
        const key = tag.name.toLowerCase();
        if (!tagNames.has(key)) tagNames.set(key, tag.name);
      }
    } else if (inLines.every(Boolean)) {
      out.ingredientMatches.push({ recipe, lines: matchedLines(ix, q) });
    } else if (q.every((w, i) => inTitle[i] || tagHits[i].length || inLines[i])) {
      /* the words are spread over the title, the tags and the ingredients */
      const lines = matchedLines(ix, q.filter((w, i) => !inTitle[i] && inLines[i]));
      if (inTitle.some(Boolean)) titled.push({ recipe, lines, rank: 4 });
      else out.ingredientMatches.push({ recipe, lines });
    }
  }

  titled.sort((a, b) => a.rank - b.rank || byTitle(a.recipe, b.recipe));
  out.titleMatches = titled.map(({ recipe, lines }) => ({ recipe, lines }));
  out.tagMatches.sort((a, b) => byTitle(a.recipe, b.recipe));
  out.ingredientMatches.sort((a, b) => byTitle(a.recipe, b.recipe));
  out.tagNames = [...tagNames.values()];
  out.total = out.titleMatches.length + out.tagMatches.length + out.ingredientMatches.length;

  if (!out.total) {
    for (const recipe of recipes || []) {
      const ix = indexOf(recipe);
      if (q.every((w) => ix.title.some((t) => fuzzyTokenMatches(t, w)))) out.fuzzyMatches.push({ recipe });
    }
    out.fuzzyMatches.sort((a, b) => byTitle(a.recipe, b.recipe));
  }
  return out;
}

/* Safe HTML for a line of text with the words that match the query wrapped in <mark>. */
export function highlight(text, query) {
  const q = tokens(query);
  return String(text ?? '')
    .split(/([\p{L}\p{M}\p{N}'\u2019]+)/u)
    .map((part, i) => {
      if (i % 2 === 0 || !q.length) return escapeHtml(part);
      const toks = tokens(part);
      return toks.length && q.some((w) => anyMatch(toks, w))
        ? '<mark>' + escapeHtml(part) + '</mark>'
        : escapeHtml(part);
    })
    .join('');
}
