/* Menu Plan: routing and rendering.
   All data reaches the page through esc() or highlight(); nothing is trusted as HTML. */

import { createStore, weekIdOf, shiftDay, parseDay } from './store.js';
import {
  search, highlight, tagCounts, recipeTags, isHeading, headingText, normalize, byTitle,
  escapeHtml as esc,
} from './search.js';
import { MEALS, MEAL_NAMES, isFilled, mealItems, addToMeal, removeFromMeal, moveItem, dayFromStored, dayToStored } from './week.js';
import { photoMeta, photoSrc, thumbSrc, preparePhoto } from './photo.js';

const app = document.getElementById('app');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DEFAULT_GROUPS = ['Carb', 'Protein', 'Vegetable', 'Fruit'];
const STAPLE_GROUPS = ['Carb', 'Fruit', 'Vegetable', 'Protein'];
const GROUP_ICON = { carb: 'bread', protein: 'egg', vegetable: 'carrot', fruit: 'apple' };
/* The home page shows every tag until there are more than this many (plus two). */
const TAG_LIMIT = 30;
const SAVE_FAILED = 'Could not save that. Check your connection and try again.';
/* Full-size photos already fetched, by recipe id. Only the last few are kept. */
const PHOTO_CACHE = 12;
/* Stands in for a photo that has no thumbnail while the real one loads. */
const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const fmtLong = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' });

/* ---------- state ---------- */

let store = null;
let auth = { status: 'loading', user: null };
let recipes = null;            /* null until the first snapshot arrives */
let staples = null;            /* things with no recipe, like pears: stored with the recipes, as kind 'staple' */
let recipesError = false;
let byId = new Map();
let byNormTitle = new Map();
let unsubRecipes = null;
const weeks = new Map();       /* weekId -> { loaded, data, seed, seedState, unsub } */
let route = { view: 'find', mode: 'home', q: '' };
let currentHash = location.hash;
let navType = 'push';
const scrollMemo = new Map();
const drafts = new Map();      /* unsaved recipe form values, by recipe id or "new" */
const photos = new Map();      /* recipe id -> { v, src } */
let photoLoading = '';         /* "id:v" of the photo being fetched */
const freshPhotoUi = () => ({ open: false, busy: false, error: '', confirm: false });
const freshStaplesUi = () => ({ tag: '', add: null, edit: null, editIn: '' });
const wake = { on: false, sentinel: null };
const ui = {
  typed: '',
  showAllTags: false,
  submitted: false,
  formReady: false,
  justSaved: null,
  photo: freshPhotoUi(),
  staples: freshStaplesUi(),
  menu: { editDay: null, editAlso: false, editLunch: false, lunchDay: 0 },
};
const startIndex = window.navigation && navigation.currentEntry ? navigation.currentEntry.index : null;

/* ---------- small helpers ---------- */

const PATHS = {
  bowl: '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0z"/><path d="M9.5 8c0-1.4 1.3-1.6 1.3-3M13.5 8c0-1.4 1.3-1.6 1.3-3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  bolt: '<path d="M13 3L5.5 13.5H11L10 21l7.5-10.5H12L13 3z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chevron: '<path d="M9.5 6l6 6-6 6"/>',
  back: '<path d="M14.5 6l-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.3-2h6l1.3 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9z"/><circle cx="12" cy="13" r="3.4"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.4"/><path d="M4.5 17.5l4.5-4.5 3.5 3.5 3-3 4 4"/>',
  pencil: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19 4 20z"/><path d="M13.5 7l3.5 3.5"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.4-3 2.6-5 5.5-5s5.1 2 5.5 5"/><path d="M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.4c1.7.8 2.8 2.4 3 4.6"/>',
  screen: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M6 18l1.4-1.4M16.6 7.4L18 6"/>',
  external: '<path d="M13.5 5H19v5.5M19 5l-8 8M17 13.5v4a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5 17.5v-9A1.5 1.5 0 0 1 6.5 7h4"/>',
  bread: '<path d="M6 10.6a3.6 3.6 0 0 1 1-7.1h10a3.6 3.6 0 0 1 1 7.1V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19v-8.4z"/>',
  egg: '<path d="M12 3.5c3.3 0 6.5 5.2 6.5 9.8a6.5 6.5 0 0 1-13 0C5.5 8.7 8.7 3.5 12 3.5z"/>',
  carrot: '<path d="M9.2 8.8l6 6L4.5 19.5 9.2 8.8z"/><path d="M13 11l4.5-4.5M13 11l.5-5.5M13 11l5.5-.5"/>',
  apple: '<path d="M12 8c-1.2-1.2-2.6-1.5-4-1-2.2.8-3.3 3.3-2.8 6.2.5 3 2.3 6.3 4.6 6.3.9 0 1.4-.5 2.2-.5s1.3.5 2.2.5c2.3 0 4.1-3.3 4.6-6.3.5-2.9-.6-5.4-2.8-6.2-1.4-.5-2.8-.2-4 1z"/><path d="M12 8c0-1.8.8-3.3 2.5-4"/>',
};
const GOOGLE_G = '<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" focusable="false">' +
  '<path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/>' +
  '<path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"/>' +
  '<path fill="#FBBC05" d="M3.96 10.71A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l3-2.33z"/>' +
  '<path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"/></svg>';

function ico(name, size = 20, weight = 1.8) {
  return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="' + weight +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + PATHS[name] + '</svg>';
}
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
function list(v) {
  if (Array.isArray(v)) return v.map(str).filter(Boolean);
  if (typeof v === 'string') return v.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return [];
}
const isStaple = (r) => !!r && r.kind === 'staple';
const titleOf = (r) => r.title || 'Untitled recipe';
const recipeHref = (id) => '#/recipe/' + encodeURIComponent(id);
const searchHref = (q) => '#/search/' + encodeURIComponent(q);
const finePointer = () => !!window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
const loadingHtml = (text) => '<p class="loading">' + esc(text || 'Opening Menu Plan') + '</p>';

function timeLabel(minutes) {
  const m = Math.round(Number(minutes));
  if (minutes === null || minutes === '' || !Number.isFinite(m) || m <= 0) return '';
  if (m < 60) return m + ' min';
  return Math.floor(m / 60) + ' hr' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
}
const timeHtml = (label, size = 16) => '<span class="time">' + ico('clock', size) + esc(label) + '</span>';
const quickBadge = () => '<span class="quick">' + ico('bolt', 13) + 'Quick</span>';

function safeUrl(value) {
  let s = str(value);
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch (err) {
    return '';
  }
}
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (err) { return ''; }
}
/* The source as people would say it: its name, or the site's host name, never a long URL. */
function sourceParts(r) {
  const src = str(r.source);
  const srcIsUrl = /^https?:\/\//i.test(src);
  const url = safeUrl(r.sourceUrl) || (srcIsUrl ? safeUrl(src) : '');
  const label = src && !srcIsUrl ? src : url ? hostOf(url) : '';
  return { label, url };
}

let toastTimer = 0;
function announce(text) {
  const live = $('#live');
  if (live) live.textContent = text;
}
function toast(text) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('is-on');
  announce(text);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
}

/* Re-render part of the page without dropping keyboard focus. */
function keepFocus(root, render) {
  const active = document.activeElement;
  const key = active && root.contains(active) ? active.getAttribute('data-fk') : null;
  render();
  if (key) focusKey(key, root);
}
function focusKey(key, root = document) {
  const el = root.querySelector('[data-fk="' + key + '"]');
  if (el && el !== document.activeElement) el.focus({ preventScroll: true });
  return !!el;
}
function setBusy(form, on) {
  if (!form || !form.isConnected) return;
  $$('button, a.btn', form).forEach((b) => {
    if (b.tagName === 'BUTTON') b.disabled = on;
    else b.toggleAttribute('aria-disabled', on);
  });
  const submit = $('button[type="submit"]', form);
  if (submit) {
    if (on) { submit.dataset.label = submit.textContent; submit.textContent = 'Saving'; }
    else if (submit.dataset.label) submit.textContent = submit.dataset.label;
  }
}
function showError(el, message) {
  if (!el) return;
  el.textContent = message || '';
  el.hidden = !message;
}

/* ---------- routing ---------- */

function parseRoute() {
  const raw = (location.hash || '#/').replace(/^#\/?/, '');
  const parts = raw.split('/');
  const dec = (s) => { try { return decodeURIComponent(s); } catch (err) { return s; } };
  const head = parts[0];
  if (head === 'search') return { view: 'find', mode: 'search', q: dec(parts.slice(1).join('/')).trim() };
  if (head === 'all') return { view: 'find', mode: 'all', q: '' };
  if (head === 'new') return { view: 'form', id: null };
  if (head === 'recipe' && parts[1]) {
    const id = dec(parts[1]);
    return parts[2] === 'edit' ? { view: 'form', id } : { view: 'recipe', id };
  }
  if (head === 'staples') return { view: 'staples' };
  if (head === 'menu') {
    const day = parts[1] ? parseDay(dec(parts[1])) : null;
    return { view: 'menu', weekId: day ? weekIdOf(day) : weekIdOf() };
  }
  return { view: 'find', mode: 'home', q: '' };
}

const canGoBack = () => startIndex !== null && !!navigation.currentEntry && navigation.currentEntry.index > startIndex;

function resetMenuUi() {
  const today = (new Date().getDay() + 6) % 7;
  ui.menu = {
    editDay: null,
    editAlso: false,
    editLunch: false,
    addLunch: false,
    lunchDay: route.view === 'menu' && route.weekId === weekIdOf() && today < 5 ? today : 0,
  };
}

function handleRoute() {
  const prev = route;
  scrollMemo.set(currentHash, window.scrollY);
  currentHash = location.hash;
  route = parseRoute();
  closeAccount();
  closeAdder();
  endDrag();
  if (prev.view === 'recipe' && (route.view !== 'recipe' || route.id !== prev.id)) setWake(false);
  if (prev.view !== 'recipe' || route.view !== 'recipe' || route.id !== prev.id) ui.photo = freshPhotoUi();
  if (auth.status !== 'signedIn') return;

  const sameMenu = prev.view === 'menu' && route.view === 'menu';
  const active = document.activeElement;
  const keepKey = sameMenu && active ? active.getAttribute('data-fk') : null;
  if (!sameMenu || prev.weekId !== route.weekId) resetMenuUi();
  if (route.view !== 'find') ui.showAllTags = false;
  ui.staples = freshStaplesUi();
  ui.formReady = false;
  renderRoute();

  if (!sameMenu) {
    const memo = navType === 'traverse' ? scrollMemo.get(currentHash) : 0;
    window.scrollTo(0, memo || 0);
  }
  focusAfterRoute(keepKey);
  ui.submitted = false;
}

function focusAfterRoute(keepKey) {
  if (keepKey && focusKey(keepKey)) return;
  const q = $('#q');
  if (q && route.view === 'find' && finePointer() && (route.mode === 'home' || ui.submitted)) {
    q.focus({ preventScroll: true });
    try { q.setSelectionRange(q.value.length, q.value.length); } catch (err) { /* not a text field */ }
    return;
  }
  app.focus({ preventScroll: true });
}

function renderRoute() {
  $$('[data-nav]').forEach((a) => {
    const on = a.getAttribute('data-nav') === (route.view === 'menu' || route.view === 'staples' ? route.view : 'recipes');
    a.classList.toggle('is-active', on);
    const exact = on && ((route.view === 'find' && route.mode === 'home') || route.view === 'staples' || (route.view === 'menu' && route.weekId === weekIdOf()));
    if (exact) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (route.view === 'find') renderFind();
  else if (route.view === 'recipe') renderRecipe();
  else if (route.view === 'form') renderForm();
  else if (route.view === 'staples') renderStaples();
  else renderMenu();
}

/* ---------- data wiring ---------- */

function startData() {
  recipes = null;
  recipesError = false;
  unsubRecipes = store.subscribeRecipes(onRecipes, () => {
    recipesError = true;
    if (recipes === null && auth.status === 'signedIn') renderRoute();
  });
}
function stopData() {
  if (unsubRecipes) unsubRecipes();
  unsubRecipes = null;
  weeks.forEach((w) => { if (w.unsub) w.unsub(); });
  weeks.clear();
  recipes = null;
  staples = null;
  byId = new Map();
  byNormTitle = new Map();
  drafts.clear();
  photos.clear();
  photoLoading = '';
  ui.photo = freshPhotoUi();
  closeAdder();
  endDrag();
  setWake(false);
}

function onRecipes(items) {
  const all = (Array.isArray(items) ? items : [])
    .filter((r) => r && typeof r === 'object' && r.id)
    .map((r) => ({ ...r, title: str(r.title) }))
    .sort(byTitle);
  recipesError = false;
  recipes = all.filter((r) => !isStaple(r));
  staples = all.filter(isStaple);
  byId = new Map(all.map((r) => [r.id, r]));
  byNormTitle = new Map();
  for (const r of [...recipes, ...staples]) {
    const key = normalize(r.title);
    if (key && !byNormTitle.has(key)) byNormTitle.set(key, r);
  }
  if (auth.status !== 'signedIn') return;
  if (adder.recipeId) renderAdder();
  if (route.view === 'find') {
    const lede = $('#find-lede');
    if (lede) lede.textContent = ledeText();
    renderFindBody();
  } else if (route.view === 'recipe') {
    keepFocus(app, renderRecipe);
  } else if (route.view === 'form') {
    if (!ui.formReady) renderForm();
  } else if (route.view === 'staples') {
    refreshStaples();
  } else if (route.view === 'menu') {
    fillTitleList();
    if (ui.menu.editDay === null && $('#menu-days')) renderDays();
  }
}

/* ----- weeks ----- */

function normItem(x) {
  if (typeof x === 'string') return { recipeId: null, text: x.trim() };
  const o = x && typeof x === 'object' ? x : {};
  return { recipeId: typeof o.recipeId === 'string' && o.recipeId ? o.recipeId : null, text: str(o.text) };
}
function normCategories(cats) {
  const out = (Array.isArray(cats) ? cats : [])
    .filter((c) => c && typeof c === 'object' && str(c.name))
    .map((c) => ({ name: str(c.name), options: list(c.options) }));
  return out.length ? out : DEFAULT_GROUPS.map((name) => ({ name, options: [] }));
}
function normWeek(data) {
  const d = data && typeof data === 'object' ? data : {};
  const days = DAYS.map((_, i) => {
    const day = dayFromStored(Array.isArray(d.days) ? d.days[i] : null);
    for (const meal of MEALS) day[meal] = day[meal].map(normItem).filter(isFilled);
    return day;
  });
  const lunch = d.lunch && typeof d.lunch === 'object' ? d.lunch : {};
  const picks = {};
  if (lunch.picks && typeof lunch.picks === 'object') {
    for (const [day, chosen] of Object.entries(lunch.picks)) {
      if (!/^[0-4]$/.test(day) || !chosen || typeof chosen !== 'object') continue;
      const kept = {};
      for (const [name, option] of Object.entries(chosen)) if (typeof option === 'string' && option) kept[name] = option;
      if (Object.keys(kept).length) picks[day] = kept;
    }
  }
  /* Days the school's own lunch is eaten, and what it is. */
  const school = {};
  for (const [day, note] of Object.entries(lunch.school && typeof lunch.school === 'object' ? lunch.school : {})) {
    if (/^[0-4]$/.test(day) && str(note)) school[day] = str(note);
  }
  return { days, also: list(d.also), lunch: { categories: normCategories(lunch.categories), picks, school } };
}

const saveWeek = (id, week) => store.saveWeek(id, { ...week, days: week.days.map(dayToStored) });

function weekEntry(id) {
  let w = weeks.get(id);
  if (!w) {
    w = { loaded: false, data: null, seed: null, seedState: 'none', unsub: null };
    weeks.set(id, w);
    w.unsub = store.subscribeWeek(id, (data) => {
      w.loaded = true;
      w.data = data ? normWeek(data) : null;
      onWeek(id);
    }, () => {
      w.loaded = true;
      onWeek(id);
    });
  }
  return w;
}
/* The week as shown on the menu: the saved doc, or an empty week whose lunch groups
   are copied from the most recent earlier week. Null while still loading. */
function weekState(id) {
  const w = weekEntry(id);
  if (!w.loaded) return null;
  if (w.data) return w.data;
  if (w.seedState === 'none') {
    w.seedState = 'loading';
    store.latestWeekBefore(id)
      .then((prev) => { w.seed = prev && prev.lunch ? normCategories(prev.lunch.categories) : null; }, () => { w.seed = null; })
      .then(() => { w.seedState = 'done'; onWeek(id); });
  }
  if (w.seedState !== 'done') return null;
  return normWeek({ lunch: { categories: w.seed } });
}
function onWeek(id) {
  if (auth.status !== 'signedIn') return;
  if (adder.recipeId && id === adderWeekId()) renderAdder();
  if (route.view === 'menu' && route.weekId === id) {
    if ($('#menu-days')) renderMenuSections(); else keepFocus(app, renderMenu);
  } else if (route.view === 'find' && route.mode === 'home' && id === weekIdOf() && !ui.typed.trim()) {
    renderFindBody();
  }
}

function resolveItem(item) {
  const recipe = item && item.recipeId ? byId.get(item.recipeId) || null : null;
  return { recipe, title: recipe ? titleOf(recipe) : (item && item.text) || '' };
}
const itemHtml = (x) => (x.recipe && !isStaple(x.recipe) ? '<a href="' + recipeHref(x.recipe.id) + '">' + esc(x.title) + '</a>' : esc(x.title));

/* Typed text becomes a link to a recipe, or a staple, when it is exactly its title. */
function toItem(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const r = byNormTitle.get(normalize(t));
  return r ? { recipeId: r.id, text: titleOf(r) } : { recipeId: null, text: t };
}
/* Things typed with commas between them. */
function parseItems(text) {
  const parts = String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < parts.length;) {
    /* a recipe title may itself hold commas: prefer the longest run that is a title */
    let used = 1;
    for (let j = parts.length; j > i + 1; j -= 1) {
      if (byNormTitle.has(normalize(parts.slice(i, j).join(' ')))) { used = j - i; break; }
    }
    out.push(toItem(parts.slice(i, i + used).join(', ')));
    i += used;
  }
  return out.filter(Boolean);
}

/* ---------- chrome: account menu, sign-in screens ---------- */

function updateChrome() {
  const signedIn = auth.status === 'signedIn';
  document.body.classList.toggle('is-gate', auth.status === 'signedOut' || auth.status === 'denied');
  $('#nav').hidden = !signedIn;
  $('#account').hidden = !signedIn;
  $('#demo-note').hidden = !(store && store.mode === 'demo' && signedIn);
  if (!signedIn) { closeAccount(); return; }
  const user = auth.user || {};
  const name = str(user.name) || str(user.email) || 'Account';
  $('#account-name').textContent = str(user.name) || 'Signed in';
  $('#account-email').textContent = str(user.email);
  const avatar = $('#avatar');
  avatar.textContent = name.charAt(0).toUpperCase();
  const photo = safeUrl(user.photoURL);
  if (photo) {
    const img = new Image();
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { avatar.textContent = ''; avatar.appendChild(img); };
    img.src = photo;
  }
}
function closeAccount() {
  const menu = $('#account-menu');
  if (!menu || menu.hidden) return false;
  menu.hidden = true;
  $('#account-btn').setAttribute('aria-expanded', 'false');
  return true;
}

function renderGate() {
  document.title = 'Menu Plan';
  const mark = '<span class="brand-mark">' + ico('bowl', 34) + '</span>';
  if (auth.status === 'loading') {
    app.innerHTML = loadingHtml();
    return;
  }
  if (auth.status === 'denied') {
    const email = auth.user && auth.user.email;
    app.innerHTML = '<div class="gate"><div class="gate-card">' + mark +
      '<h1>This Google account is not on the Menu Plan list</h1>' +
      '<p class="lede">' + (email ? 'You are signed in as <span class="gate-email">' + esc(email) + '</span>. ' : '') +
      'Ask the owner to add this address, or sign out and use a different account.</p>' +
      '<button type="button" class="btn" data-action="sign-out">Sign out</button>' +
      '</div></div>';
    return;
  }
  app.innerHTML = '<div class="gate"><div class="gate-card">' + mark +
    '<h1>Menu Plan</h1>' +
    '<p class="lede">The family recipe collection and weekly menu.</p>' +
    '<button type="button" class="btn btn-google" data-action="sign-in">' + GOOGLE_G + 'Sign in with Google</button>' +
    '<p class="form-error" id="gate-error" role="alert" hidden></p>' +
    '<p class="gate-note">Private. Only accounts on the list can open it.</p>' +
    '</div></div>';
}

function onAuth(state) {
  const was = auth.status;
  auth = state;
  if (state.status === 'signedIn') {
    if (!unsubRecipes) startData();
  } else {
    stopData();
  }
  updateChrome();
  if (state.status !== 'signedIn') {
    renderGate();
    if (was === 'signedIn') app.focus({ preventScroll: true });
  } else if (was !== 'signedIn') {
    route = parseRoute();
    currentHash = location.hash;
    resetMenuUi();
    ui.formReady = false; /* a form drawn before signing out is gone: draw it again once the recipes arrive */
    renderRoute();
    if (was !== 'loading') app.focus({ preventScroll: true });
    else if (route.view === 'find' && route.mode === 'home' && finePointer() && $('#q')) $('#q').focus({ preventScroll: true });
  }
}

/* ---------- home and search ---------- */

function searchForm(q) {
  return '<form class="search" role="search" data-form="search" action="#/">' +
    '<label class="vh" for="q">Search recipes by dish or ingredient</label>' +
    '<input id="q" name="q" type="search" value="' + esc(q || '') + '" placeholder="Dish or ingredient" ' +
    'autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search">' +
    '<button type="submit">' + ico('search', 20, 2.2) + '<span>Search</span></button>' +
    '</form>';
}
function ledeText() {
  if (recipes === null) return 'Search by dish or by ingredient.';
  if (!recipes.length) return 'Nothing in the box yet. Add the first recipe.';
  return 'Search ' + plural(recipes.length, 'recipe') + ' by dish or by ingredient.';
}

function renderFind() {
  const { mode, q } = route;
  ui.typed = q;
  document.title = mode === 'search' ? (q ? q + ', ' : '') + 'Search, Menu Plan' : mode === 'all' ? 'All recipes, Menu Plan' : 'Menu Plan';
  let h = '<div class="wrap' + (mode === 'home' ? '' : ' results') + '">';
  if (mode === 'home') {
    h += '<section class="finder" aria-labelledby="h-find">' +
      '<h1 id="h-find">Find a recipe</h1>' +
      '<p class="lede" id="find-lede">' + esc(ledeText()) + '</p>' +
      searchForm('') +
      '<p class="finder-actions"><a class="btn btn-line" href="#/new">' + ico('plus', 18, 2.4) + 'Add recipe</a>' +
      '<a class="more" href="#/all">All recipes' + ico('chevron', 16, 2.2) + '</a></p>' +
      '</section>';
  } else {
    h += searchForm(q);
  }
  app.innerHTML = h + '<div id="find-body"></div></div>';
  renderFindBody();
}

function renderFindBody() {
  const body = $('#find-body');
  if (!body || route.view !== 'find') return;
  const q = ui.typed.trim();
  const mode = route.mode;
  let h;
  if (recipes === null) {
    h = recipesError
      ? '<div class="panel empty"><h2>The recipes did not load</h2><p>Check your connection, then reload the page.</p></div>'
      : loadingHtml();
  } else if (q) {
    h = resultsHtml(q, mode === 'home');
  } else if (mode === 'home') {
    h = homePanels();
  } else if (mode === 'all') {
    h = '<h1 class="res-title">All recipes</h1><p class="res-count">' + plural(recipes.length, 'recipe') + ', A to Z</p>' +
      (recipes.length
        ? '<section><h2 class="vh">Recipes, A to Z</h2><ol class="cards cards-top">' + recipes.map((r) => card(r)).join('') + '</ol></section>'
        : emptyBox());
  } else {
    h = '<h1 class="res-title">Search</h1><div class="panel empty"><h2>What are you looking for?</h2>' +
      '<p>Type a dish or an ingredient' + (tagCounts(recipes).length ? ', or pick a tag.' : '.') + '</p>' + tagChips(8) + '</div>';
  }
  keepFocus(body, () => { body.innerHTML = h; });
}

const emptyBox = () => '<div class="panel empty"><h2>The box is empty</h2><p>Add the first recipe to get started.</p>' +
  '<p><a class="btn" href="#/new">' + ico('plus', 18, 2.4) + 'Add recipe</a></p></div>';

function tagChips(limit) {
  const counts = tagCounts(recipes).slice(0, limit);
  if (!counts.length) return '';
  return '<ul class="chips">' + counts.map((t) =>
    '<li><a class="chip chip-q" href="' + searchHref(t.tag) + '">' + esc(t.tag) + '</a></li>').join('') + '</ul>';
}

function homePanels() {
  if (!recipes.length) return emptyBox();
  const counts = tagCounts(recipes);
  const many = counts.length > TAG_LIMIT + 2;
  const shown = many && !ui.showAllTags ? counts.slice(0, TAG_LIMIT) : counts;
  let h = '<div class="home-grid">';
  h += '<section class="panel" aria-labelledby="h-tags"><div class="panel-head"><h2 id="h-tags">Browse by tag</h2></div>';
  if (counts.length) {
    h += '<ul class="chips">' + shown.map((t) =>
      '<li><a class="chip" href="' + searchHref(t.tag) + '">' + esc(t.tag) +
      '<span class="n"><span class="vh">, </span>' + t.count + '<span class="vh"> ' + (t.count === 1 ? 'recipe' : 'recipes') + '</span></span></a></li>').join('') + '</ul>';
    if (many) {
      h += '<p class="tag-more"><button type="button" class="link-btn" data-action="toggle-tags" data-fk="tags-more" aria-expanded="' + ui.showAllTags + '">' +
        (ui.showAllTags ? 'Fewer tags' : (counts.length - TAG_LIMIT) + ' more tags') + '</button></p>';
    }
  } else {
    h += '<p class="quiet">No tags yet. Add tags to a recipe and they show up here.</p>';
  }
  h += '</section>';
  h += '<section class="panel" aria-labelledby="h-week"><div class="panel-head"><h2 id="h-week">This week\'s dinners</h2>' +
    '<a class="more" href="#/menu">Full menu' + ico('chevron', 16, 2.2) + '</a></div>' + peekHtml() + '</section>';
  return h + '</div>';
}

function peekHtml() {
  const id = weekIdOf();
  const w = weekEntry(id);
  if (!w.loaded) return '<p class="quiet">Loading the menu</p>';
  const wk = w.data;
  const planned = wk && wk.days.some((d) => mealItems(d, 'dinner').some((x) => resolveItem(x).title));
  if (!planned) return '<p class="quiet">Nothing planned yet. <a href="#/menu">Plan this week</a></p>';
  const today = (new Date().getDay() + 6) % 7;
  const rows = [];
  for (let i = today; i < 7 && rows.length < 3; i += 1) {
    rows.push('<li class="day' + (i === today ? ' is-today' : '') + '">' + dayInner(wk.days[i], i, id, false) + '</li>');
  }
  return '<ol>' + rows.join('') + '</ol>';
}

function card(r, lines, q) {
  const time = timeLabel(r.minutes);
  const tags = recipeTags(r).filter((t) => t.toLowerCase() !== 'quick');
  const thumb = thumbSrc(r.photo);
  let h = '<li class="card"><article>' +
    '<div class="card-top">' +
    (thumb ? '<img class="card-thumb" src="' + esc(thumb) + '" alt="" width="56" height="56" loading="lazy" decoding="async">' : '') +
    '<h3><a class="card-link" href="' + recipeHref(r.id) + '">' + esc(titleOf(r)) + '</a></h3>' +
    '<div class="card-side">' + (r.quick === true ? quickBadge() : '') + addButton(r, true) + '</div></div>';
  if (time || tags.length) {
    h += '<p class="meta">' + (time ? timeHtml(time) : '') + (tags.length ? '<span>' + esc(tags.join(' \u00b7 ')) + '</span>' : '') + '</p>';
  }
  if (lines && lines.length) {
    h += '<ul class="lines" aria-label="Matching ingredients">' + lines.map((l) => '<li>' + highlight(l, q) + '</li>').join('') + '</ul>';
  }
  const note = str(r.notes);
  if (note) h += '<p class="note"><span class="label">Family note</span><span class="note-text">' + esc(note) + '</span></p>';
  const src = sourceParts(r).label;
  if (src) h += '<p class="source"><span class="label">Source</span>' + esc(src) + '</p>';
  return h + '</article></li>';
}

/* The plus that opens the day and meal picker for one recipe. */
function addButton(r, small, key = r.id) {
  const attrs = ' data-action="add-to-menu" data-id="' + esc(r.id) + '" data-fk="add-' + esc(key) + '" aria-haspopup="dialog"';
  return small
    ? '<button type="button" class="icon-btn icon-btn-line add-btn"' + attrs + ' title="Add to the menu" aria-label="Add ' + esc(titleOf(r)) + ' to the menu">' + ico('plus', 20, 2.2) + '</button>'
    : '<button type="button" class="btn btn-sm"' + attrs + '>' + ico('plus', 18, 2.4) + 'Add to menu</button>';
}

function section(title, n, quiet, body) {
  return '<section><div class="sec-head' + (quiet ? ' is-quiet' : '') + '"><h2>' + esc(title) + '</h2>' +
    '<span class="n"><span class="vh">Count: </span>' + n + '</span></div><ol class="cards">' + body + '</ol></section>';
}
function joinNames(names) {
  if (names.length <= 1) return names.join('');
  return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}

function resultsHtml(q, inline) {
  const res = search(recipes, q);
  const quoted = '\u201c' + esc(q) + '\u201d';
  let h = inline ? '' : '<h1 class="res-title">Results for ' + quoted + '</h1>';
  if (!res.total && !res.fuzzyMatches.length) {
    announce('No recipes found');
    return h + '<div class="panel empty"><h2>Nothing in the box for ' + (inline ? quoted : 'that') + ' yet</h2>' +
      '<p>Check the spelling, or try a single ingredient.</p>' +
      '<p><a class="btn btn-line" href="#/new">' + ico('plus', 18, 2.4) + 'Add recipe</a></p></div>';
  }
  if (!res.total) {
    const n = res.fuzzyMatches.length;
    announce('No exact matches, ' + n + (n === 1 ? ' close match' : ' close matches'));
    h += '<p class="res-count">No exact matches' + (inline ? ' for ' + quoted : '') + '. These are close.</p>';
    return h + section('Close matches', res.fuzzyMatches.length, false, res.fuzzyMatches.map((m) => card(m.recipe)).join(''));
  }
  announce(plural(res.total, 'recipe') + ' found');
  h += '<p class="res-count">' + plural(res.total, 'recipe') + (inline ? ' for ' + quoted : '') + '</p>';
  if (res.titleMatches.length) {
    h += section('Recipes', res.titleMatches.length, false, res.titleMatches.map((m) => card(m.recipe, m.lines, q)).join(''));
  }
  if (res.tagMatches.length) {
    const title = res.tagNames.length <= 3 ? 'Tagged ' + joinNames(res.tagNames) : 'Matching tags';
    h += section(title, res.tagMatches.length, res.titleMatches.length > 0, res.tagMatches.map((m) => card(m.recipe)).join(''));
  }
  if (res.ingredientMatches.length) {
    h += section('Made with ' + q, res.ingredientMatches.length, true, res.ingredientMatches.map((m) => card(m.recipe, m.lines, q)).join(''));
  }
  return h;
}

/* ---------- recipe ---------- */

function groupLines(lines) {
  const groups = [];
  let cur = null;
  for (const line of lines) {
    if (isHeading(line)) {
      cur = { heading: headingText(line), items: [] };
      groups.push(cur);
    } else {
      if (!cur) { cur = { heading: '', items: [] }; groups.push(cur); }
      cur.items.push(line);
    }
  }
  return groups.filter((g) => g.heading || g.items.length);
}
const STEP_NUMBER = /^\s*(?:step\s*)?\d{1,2}\s*[.):]\s+/i;

function notFoundHtml() {
  return '<div class="wrap"><div class="panel empty"><h1>That recipe is not in the box</h1>' +
    '<p>It may have been deleted.</p><p><a class="btn" href="#/">Back to recipes</a></p></div></div>';
}

function renderRecipe() {
  if (recipes === null) { app.innerHTML = loadingHtml(); return; }
  const r = byId.get(route.id);
  if (!r || isStaple(r)) {
    document.title = 'Menu Plan';
    app.innerHTML = ui.justSaved === route.id ? loadingHtml() : notFoundHtml();
    return;
  }
  if (ui.justSaved === r.id) ui.justSaved = null;
  document.title = titleOf(r) + ', Menu Plan';

  const tags = recipeTags(r).filter((t) => t.toLowerCase() !== 'quick');
  const time = timeLabel(r.minutes);
  const servings = str(r.servings);
  const src = sourceParts(r);
  const ingredients = groupLines(list(r.ingredients));
  let stepLines = list(r.steps);
  const plainSteps = stepLines.filter((s) => !isHeading(s));
  if (plainSteps.length && plainSteps.every((s) => STEP_NUMBER.test(s))) {
    stepLines = stepLines.map((s) => (isHeading(s) ? s : s.replace(STEP_NUMBER, '')));
  }
  const steps = groupLines(stepLines);
  const notes = typeof r.notes === 'string' ? r.notes.trim() : '';
  const editHref = recipeHref(r.id) + '/edit';
  const photo = photoMeta(r.photo);

  let facts = '';
  if (time) facts += '<li>' + timeHtml(time, 18) + '</li>';
  if (r.quick === true) facts += '<li>' + quickBadge() + '</li>';
  if (servings) {
    facts += '<li>' + ico('people', 18) + '<span>' +
      (/^\d+(\s*(to|-|\u2013)\s*\d+)?$/.test(servings) ? 'Serves ' + esc(servings) : '<span class="vh">Servings: </span>' + esc(servings)) + '</span></li>';
  }
  if (src.label) {
    facts += '<li><span>From</span>' + (src.url
      ? '<a href="' + esc(src.url) + '" target="_blank" rel="noopener noreferrer">' + esc(src.label) + ico('external', 15) + '<span class="vh"> (opens in a new tab)</span></a>'
      : '<span>' + esc(src.label) + '</span>') + '</li>';
  }

  let h = '<div class="wrap recipe">' +
    '<p class="crumbs"><a class="back" href="#/" data-action="back">' + ico('back', 16, 2.2) + (canGoBack() ? 'Back' : 'Recipes') + '</a></p>' +
    '<article><header class="recipe-head"><h1>' + esc(titleOf(r)) + '</h1>';
  if (facts) h += '<ul class="facts">' + facts + '</ul>';
  if (tags.length) {
    h += '<ul class="chips recipe-tags" aria-label="Tags">' + tags.map((t) =>
      '<li><a class="chip" href="' + searchHref(t) + '">' + esc(t) + '</a></li>').join('') + '</ul>';
  }
  h += '<div class="recipe-actions">' + addButton(r, false) +
    '<a class="btn btn-ghost btn-sm" href="' + editHref + '" data-fk="edit">' + ico('pencil', 18) + 'Edit</a>' +
    '<button type="button" class="btn btn-ghost btn-sm" data-action="photo-tools" data-fk="photo" aria-expanded="' + ui.photo.open +
    '" aria-controls="photo-tools">' + ico('camera', 18) + (photo ? 'Change photo' : 'Add photo') + '</button>';
  if ('wakeLock' in navigator) {
    h += '<button type="button" class="btn btn-ghost btn-sm" data-action="wake" data-fk="wake" aria-pressed="' + wake.on + '">' +
      ico('screen', 18) + 'Keep screen on</button>';
  }
  h += '</div>' + photoToolsHtml(photo) + '</header>';

  if (photo) {
    h += '<figure class="recipe-photo"><img id="recipe-photo" src="' + esc(photo.thumb || BLANK_IMAGE) + '" alt="Photo of ' + esc(titleOf(r)) +
      '" width="' + photo.w + '" height="' + photo.h + '" decoding="async">' +
      '<p class="photo-missing" id="photo-missing" hidden>The photo did not load. Check your connection.</p>' +
      (photo.credit ? '<figcaption>Photo: ' + esc(photo.credit) + '</figcaption>' : '') + '</figure>';
  }

  if (!ingredients.length && !steps.length) {
    h += '<div class="panel empty"><h2>No recipe written down yet</h2>' +
      '<p>So far this is just an idea for a meal. Add the ingredients and steps whenever you have them.</p>' +
      '<p><a class="btn btn-line" href="' + editHref + '">' + ico('pencil', 18) + 'Add the details</a></p></div>';
  } else {
    h += '<div class="recipe-cols' + (ingredients.length && steps.length ? ' has-both' : '') + '">';
    if (ingredients.length) {
      h += '<section class="ingredients panel" aria-labelledby="h-ing"><h2 id="h-ing">Ingredients</h2>' +
        ingredients.map((g) => (g.heading ? '<h3 class="sub">' + esc(g.heading) + '</h3>' : '') +
          (g.items.length ? '<ul class="ing-list">' + g.items.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '')).join('') +
        '</section>';
    }
    if (steps.length) {
      h += '<section class="steps" aria-labelledby="h-steps"><h2 id="h-steps">Steps</h2>' +
        steps.map((g) => (g.heading ? '<h3 class="sub">' + esc(g.heading) + '</h3>' : '') +
          (g.items.length ? '<ol class="step-list">' + g.items.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>' : '')).join('') +
        '</section>';
    }
    h += '</div>';
  }
  if (notes) h += '<section class="family-notes" aria-labelledby="h-notes"><h2 id="h-notes">Family notes</h2><p>' + esc(notes) + '</p></section>';
  app.innerHTML = h + '</article></div>';
  if (photo) fillPhoto(r.id, photo);
}

/* ----- the recipe's photo ----- */

/* A phone or tablet: somewhere "Take a photo" opens a camera, not a file window. */
const hasCamera = () => navigator.maxTouchPoints > 0 || (!!window.matchMedia && matchMedia('(any-pointer: coarse)').matches);
const redrawRecipe = () => { if (route.view === 'recipe') keepFocus(app, renderRecipe); };

/* The controls under the recipe's buttons: take or choose a photo, or remove the one there. */
function photoToolsHtml(photo) {
  const p = ui.photo;
  const off = p.busy ? ' disabled' : '';
  let h = '<div class="photo-tools" id="photo-tools" role="group" aria-label="Photo"' + (p.open ? '' : ' hidden') + '>';
  if (p.confirm && photo) {
    h += '<p class="photo-q">Remove this photo? This cannot be undone.</p><div class="photo-btns">' +
      '<button type="button" class="btn btn-danger btn-sm" data-action="photo-remove-yes" data-fk="photo-remove-yes"' + off + '>Yes, remove it</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="photo-remove-no" data-fk="photo-keep"' + off + '>Keep it</button></div>';
  } else {
    h += '<div class="photo-btns">';
    if (hasCamera()) {
      h += '<button type="button" class="btn btn-sm" data-action="photo-pick" data-input="photo-camera" data-fk="photo-camera"' + off + '>' +
        ico('camera', 18) + 'Take a photo</button>';
    }
    h += '<button type="button" class="btn btn-line btn-sm" data-action="photo-pick" data-input="photo-file" data-fk="photo-file"' + off + '>' +
      ico('image', 18) + 'Choose a photo</button>';
    if (photo) {
      h += '<button type="button" class="btn btn-ghost btn-sm" data-action="photo-remove-ask" data-fk="photo-remove"' + off + '>Remove photo</button>';
    }
    h += '</div>' +
      /* The buttons above open these. capture asks a phone for its back camera. */
      '<input class="vh" type="file" id="photo-camera" data-photo-input accept="image/*" capture="environment" tabindex="-1" aria-hidden="true">' +
      '<input class="vh" type="file" id="photo-file" data-photo-input accept="image/*" tabindex="-1" aria-hidden="true">';
  }
  if (p.busy) h += '<p class="photo-status">' + (p.confirm ? 'Removing the photo' : 'Saving the photo') + '</p>';
  h += '<p class="form-error" id="photo-error" role="alert"' + (p.error ? '' : ' hidden') + '>' + esc(p.error) + '</p>';
  return h + '</div>';
}

function rememberPhoto(id, v, src) {
  photos.delete(id);
  photos.set(id, { v, src });
  while (photos.size > PHOTO_CACHE) photos.delete(photos.keys().next().value);
}

/* Puts the full photo into the page: from memory when it was fetched before, otherwise
   from the store. Until it arrives the thumbnail stands in. */
function fillPhoto(id, meta) {
  const img = $('#recipe-photo');
  if (!img) return;
  const hit = photos.get(id);
  if (hit && hit.v === meta.v) { img.src = hit.src; return; }
  const token = id + ':' + meta.v;
  if (ui.photo.busy || photoLoading === token) return;
  photoLoading = token;
  const showing = () => route.view === 'recipe' && route.id === id;
  store.getPhoto(id).then((doc) => {
    const src = photoSrc(doc);
    if (!src) throw new Error('no photo stored');
    rememberPhoto(id, meta.v, src);
    const now = showing() ? $('#recipe-photo') : null;
    if (now) now.src = src;
  }).catch(() => {
    const missing = showing() ? $('#photo-missing') : null;
    if (missing) missing.hidden = false;
  }).finally(() => {
    if (photoLoading === token) photoLoading = '';
  });
}

async function addPhoto(file) {
  const id = route.id;
  if (!file || ui.photo.busy || route.view !== 'recipe') return;
  ui.photo = { open: true, busy: true, error: '', confirm: false };
  redrawRecipe();
  let failed = '';
  try {
    const photo = await preparePhoto(file);
    const meta = await store.savePhoto(id, photo);
    rememberPhoto(id, meta.v, photoSrc(photo));
  } catch (err) {
    failed = err && err.code === 'not-image'
      ? 'That file is not a photo this browser can read. Try a JPEG or PNG.'
      : 'Could not save the photo. Check your connection and try again.';
  }
  const here = route.view === 'recipe' && route.id === id;
  if (!here) { toast(failed || 'Photo saved'); return; }
  ui.photo = failed ? { open: true, busy: false, error: failed, confirm: false } : freshPhotoUi();
  redrawRecipe();
  if (failed) { focusKey('photo-file'); return; }
  toast('Photo saved');
  focusKey('photo');
}

async function removePhoto() {
  const id = route.id;
  if (ui.photo.busy || route.view !== 'recipe') return;
  ui.photo = { open: true, busy: true, error: '', confirm: true };
  redrawRecipe();
  let failed = '';
  try {
    await store.deletePhoto(id);
    photos.delete(id);
  } catch (err) {
    failed = 'Could not remove the photo. Check your connection and try again.';
  }
  const here = route.view === 'recipe' && route.id === id;
  if (!here) { toast(failed || 'Photo removed'); return; }
  ui.photo = failed ? { open: true, busy: false, error: failed, confirm: true } : freshPhotoUi();
  redrawRecipe();
  if (failed) { focusKey('photo-keep'); return; }
  toast('Photo removed');
  focusKey('photo');
}

async function setWake(on) {
  if (!on) {
    wake.on = false;
    const s = wake.sentinel;
    wake.sentinel = null;
    if (s) { try { await s.release(); } catch (err) { /* already released */ } }
  } else {
    wake.on = true;
    try {
      wake.sentinel = await navigator.wakeLock.request('screen');
    } catch (err) {
      wake.on = false;
      wake.sentinel = null;
      toast('This device would not keep the screen on');
    }
  }
  const btn = $('[data-action="wake"]');
  if (btn) btn.setAttribute('aria-pressed', String(wake.on));
}
document.addEventListener('visibilitychange', () => {
  /* the browser drops the lock when the tab is hidden: take it again on return */
  if (wake.on && document.visibilityState === 'visible' && route.view === 'recipe' && 'wakeLock' in navigator) {
    navigator.wakeLock.request('screen').then((s) => { wake.sentinel = s; }, () => {});
  }
});

/* ---------- add and edit ---------- */

const formKey = () => (route.id == null ? 'new' : route.id);

function formValues(r) {
  if (!r) return { title: '', tags: '', quick: 'unset', minutes: '', servings: '', source: '', sourceUrl: '', ingredients: '', steps: '', notes: '' };
  return {
    title: r.title,
    tags: list(r.tags).join(', '),
    quick: r.quick === true ? 'yes' : r.quick === false ? 'no' : 'unset',
    minutes: r.minutes != null && r.minutes !== '' && Number.isFinite(Number(r.minutes)) ? String(r.minutes) : '',
    servings: str(r.servings),
    source: str(r.source),
    sourceUrl: str(r.sourceUrl),
    ingredients: list(r.ingredients).join('\n'),
    steps: list(r.steps).join('\n'),
    notes: typeof r.notes === 'string' ? r.notes : '',
  };
}
function readForm(form) {
  const el = form.elements;
  return {
    title: el.title.value,
    tags: el.tags.value,
    quick: el.quick.value || 'unset',
    minutes: el.minutes.value,
    servings: el.servings.value,
    source: el.source.value,
    sourceUrl: el.sourceUrl.value,
    ingredients: el.ingredients.value,
    steps: el.steps.value,
    notes: el.notes.value,
  };
}
/* Tags in use, most used first, not counting the Quick that the quick marker implies. */
const tagsIn = (items) => tagCounts((items || []).map((r) => ({ tags: r.tags }))).map((t) => t.tag);
const knownTags = () => tagsIn(recipes);
function parseTags(text) {
  const known = new Map([...tagsIn(staples), ...knownTags()].map((t) => [t.toLowerCase(), t]));
  const seen = new Set();
  const out = [];
  for (const raw of String(text || '').split(',')) {
    const tag = raw.trim().replace(/\s+/g, ' ');
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(known.get(key) || tag);
  }
  return out;
}

function inputField(name, label, value, opts = {}) {
  const id = 'f-' + name;
  return '<div class="field"><label for="' + id + '">' + label + '</label>' +
    '<input class="input" id="' + id + '" name="' + name + '" type="' + (opts.type || 'text') + '" value="' + esc(value) + '"' +
    (opts.attrs ? ' ' + opts.attrs : '') + (opts.hint ? ' aria-describedby="' + id + '-hint"' : '') + '>' +
    (opts.hint ? '<p class="hint" id="' + id + '-hint">' + opts.hint + '</p>' : '') +
    '<p class="field-error" id="' + id + '-err" hidden></p></div>';
}
function areaField(name, label, value, opts = {}) {
  const id = 'f-' + name;
  return '<div class="field"><label for="' + id + '">' + label + '</label>' +
    '<textarea class="input' + (opts.tall ? ' input-tall' : '') + '" id="' + id + '" name="' + name + '" rows="' + (opts.rows || 5) + '"' +
    (opts.attrs ? ' ' + opts.attrs : '') + (opts.hint ? ' aria-describedby="' + id + '-hint"' : '') + '>' + esc(value) + '</textarea>' +
    (opts.hint ? '<p class="hint" id="' + id + '-hint">' + opts.hint + '</p>' : '') + '</div>';
}

function renderForm() {
  if (recipes === null) { app.innerHTML = loadingHtml(); return; }
  const editing = route.id != null;
  const r = editing && !isStaple(byId.get(route.id)) ? byId.get(route.id) : null;
  if (editing && !r) { document.title = 'Menu Plan'; app.innerHTML = notFoundHtml(); return; }
  document.title = (editing ? 'Edit ' + titleOf(r) : 'Add a recipe') + ', Menu Plan';
  const draft = drafts.get(formKey());
  const v = draft || formValues(r);
  const tags = knownTags().slice(0, 30);
  const seg = (value, label) => '<label><input type="radio" name="quick" value="' + value + '"' + (v.quick === value ? ' checked' : '') +
    '><span class="seg-face">' + label + '</span></label>';

  let h = '<div class="wrap"><header class="page-head"><h1>' + (editing ? 'Edit recipe' : 'Add a recipe') + '</h1></header>' +
    '<form class="form" data-form="recipe" novalidate>';
  if (draft) {
    h += '<p class="notice">These are your unsaved changes from a moment ago. ' +
      '<button type="button" class="text-btn" data-action="discard-draft">Start over</button></p>';
  }
  h += inputField('title', 'Title <span class="req">(required)</span>', v.title, { attrs: 'required autocomplete="off" enterkeyhint="next"' });
  h += '<div class="field"><label for="f-tags">Tags</label>' +
    '<input class="input" id="f-tags" name="tags" type="text" value="' + esc(v.tags) + '" autocomplete="off" autocapitalize="none" aria-describedby="f-tags-hint">' +
    '<p class="hint" id="f-tags-hint">Separate tags with commas' + (tags.length ? ', or tap to add one.' : '.') + '</p>' +
    (tags.length ? '<div class="suggest" role="group" aria-label="Tags in use">' + tags.map((t) =>
      '<button type="button" class="chip chip-toggle" data-action="toggle-tag" data-tag="' + esc(t) + '" aria-pressed="false">' + esc(t) + '</button>').join('') + '</div>' : '') +
    '</div>';
  h += '<fieldset class="field"><legend>Quick to make?</legend><div class="seg seg-quick">' +
    seg('yes', 'Yes') + seg('no', 'No') + seg('unset', 'Not set') + '</div></fieldset>';
  h += '<div class="field-row">' +
    inputField('minutes', 'Minutes', v.minutes, { attrs: 'inputmode="numeric" autocomplete="off"', hint: 'Total time, start to table.' }) +
    inputField('servings', 'Servings', v.servings, { attrs: 'autocomplete="off"' }) + '</div>';
  h += '<div class="field-row">' +
    inputField('source', 'Source', v.source, { attrs: 'autocomplete="off"', hint: 'A person, a book, a site.' }) +
    inputField('sourceUrl', 'Source link', v.sourceUrl, { type: 'url', attrs: 'inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://"' }) + '</div>';
  h += areaField('ingredients', 'Ingredients', v.ingredients, { rows: 8, tall: true, hint: 'One per line. A line that ends with a colon, like Sauce:, becomes a sub-heading.' });
  h += areaField('steps', 'Steps', v.steps, { rows: 8, tall: true, hint: 'One step per line. No need to number them. Sub-headings work here too.' });
  h += areaField('notes', 'Family notes', v.notes, { rows: 4, hint: 'What you changed, what to try next time.' });
  h += '<p class="form-error" id="form-error" role="alert" hidden></p>';
  h += '<div class="form-actions"><button type="submit" class="btn">' + (editing ? 'Save changes' : 'Save recipe') + '</button>' +
    '<a class="btn btn-ghost" href="' + (editing ? recipeHref(route.id) : '#/') + '" data-action="cancel-form">Cancel</a></div>';
  if (editing) {
    h += '<div class="danger-zone">' +
      '<button type="button" class="btn btn-danger-line btn-sm" data-action="delete-ask" data-fk="delete-ask">Delete recipe</button>' +
      '<div class="confirm" id="delete-confirm" role="group" aria-labelledby="delete-q" hidden>' +
      '<p id="delete-q">Delete \u201c' + esc(titleOf(r)) + '\u201d? This cannot be undone.</p>' +
      '<p class="form-error" id="delete-error" role="alert" hidden></p>' +
      '<div class="form-actions"><button type="button" class="btn btn-danger" data-action="delete-yes">Yes, delete it</button>' +
      '<button type="button" class="btn btn-ghost" data-action="delete-no" data-fk="delete-no">Keep it</button></div></div></div>';
  }
  app.innerHTML = h + '</form></div>';
  ui.formReady = true;
  syncTagChips();
}

function syncTagChips() {
  const input = $('#f-tags');
  if (!input) return;
  const have = new Set(parseTags(input.value).map((t) => t.toLowerCase()));
  $$('[data-action="toggle-tag"]').forEach((b) => b.setAttribute('aria-pressed', String(have.has(b.dataset.tag.toLowerCase()))));
}
function setFieldError(name, message) {
  const input = $('#f-' + name);
  const err = $('#f-' + name + '-err');
  if (!input || !err) return;
  const hint = $('#f-' + name + '-hint');
  showError(err, message);
  if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  const described = [hint && hint.id, message && err.id].filter(Boolean).join(' ');
  if (described) input.setAttribute('aria-describedby', described); else input.removeAttribute('aria-describedby');
}

async function submitRecipe(form) {
  const v = readForm(form);
  const editing = route.id != null;
  const id = route.id;
  const key = formKey();
  const title = v.title.trim().replace(/\s+/g, ' ');
  const minutesText = v.minutes.trim();
  const minutes = minutesText === '' ? null : Number(minutesText);
  const linkText = v.sourceUrl.trim();
  const link = linkText ? safeUrl(linkText) : '';

  const problems = [];
  if (!title) problems.push(['title', 'Give the recipe a title.']);
  if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 0 && minutes <= 10000)) problems.push(['minutes', 'Use a whole number of minutes, like 45.']);
  if (linkText && !link) problems.push(['sourceUrl', 'That link does not look right. It should start with https://']);
  ['title', 'minutes', 'sourceUrl'].forEach((name) => {
    const p = problems.find((x) => x[0] === name);
    setFieldError(name, p ? p[1] : '');
  });
  showError($('#form-error'), '');
  if (problems.length) { $('#f-' + problems[0][0]).focus(); return; }

  const recipe = {
    title,
    tags: parseTags(v.tags),
    quick: v.quick === 'yes' ? true : v.quick === 'no' ? false : null,
    minutes,
    servings: v.servings.trim(),
    source: v.source.trim(),
    sourceUrl: link,
    ingredients: list(v.ingredients),
    steps: list(v.steps),
    notes: v.notes.trim(),
  };
  if (editing) recipe.id = id;
  else { recipe.origin = 'app'; recipe.legacy = null; }

  setBusy(form, true);
  let savedId;
  try {
    savedId = await store.saveRecipe(recipe);
  } catch (err) {
    setBusy(form, false);
    showError($('#form-error'), 'Could not save the recipe. Nothing you typed is lost. Check your connection and try again.');
    return;
  }
  drafts.delete(key);
  ui.justSaved = savedId;
  toast(editing ? 'Changes saved' : 'Recipe saved');
  if (route.view === 'form' && formKey() === key) {
    history.replaceState(null, '', recipeHref(savedId));
    handleRoute();
  }
}

async function deleteRecipe(btn) {
  const id = route.id;
  const r = byId.get(id);
  const box = $('#delete-confirm');
  $$('button', box).forEach((b) => { b.disabled = true; });
  try {
    await store.deleteRecipe(id);
  } catch (err) {
    $$('button', box).forEach((b) => { b.disabled = false; });
    showError($('#delete-error'), 'Could not delete the recipe. Check your connection and try again.');
    return;
  }
  drafts.delete(id);
  toast('Deleted ' + (r ? titleOf(r) : 'the recipe'));
  if (route.view === 'form' && route.id === id) {
    history.replaceState(null, '', '#/');
    handleRoute();
  }
}

/* ---------- staples: things for the menu that need no recipe, browsed by food group ---------- */

const groupsOf = (s) => STAPLE_GROUPS.filter((g) => Array.isArray(s.groups) && s.groups.includes(g));
const stapleKey = (id, group) => 'staple-' + id + '-' + group;

function renderStaples() {
  document.title = 'Staples, Menu Plan';
  const head = '<div class="wrap"><header class="page-head"><h1>Staples</h1><p>Things for the menu that need no recipe.</p></header>';
  if (staples === null) {
    app.innerHTML = head + (recipesError
      ? '<div class="panel empty"><h2>The staples did not load</h2><p>Check your connection, then reload the page.</p></div>'
      : loadingHtml()) + '</div>';
    return;
  }
  app.innerHTML = head + '<div id="staples-body"></div></div>';
  drawStaples();
}

/* New data arrived. Leave an open form alone, unless the staple in it is gone. */
function refreshStaples() {
  if (!$('#staples-body')) { renderStaples(); return; }
  const { edit, add } = ui.staples;
  if (add || (edit && isStaple(byId.get(edit)))) return;
  drawStaples();
}

function drawStaples() {
  const el = $('#staples-body');
  if (!el || staples === null) return;
  const tags = tagsIn(staples);
  if (!tags.includes(ui.staples.tag)) ui.staples.tag = '';
  const { tag } = ui.staples;
  const shown = tag ? staples.filter((s) => recipeTags(s).some((t) => t.toLowerCase() === tag.toLowerCase())) : staples;
  const loose = shown.filter((s) => !groupsOf(s).length);
  const html = (tags.length
    ? '<div class="chips staple-tags" role="group" aria-label="Show only">' + tags.map((t, i) =>
      '<button type="button" class="chip chip-toggle" data-action="staple-tag" data-tag="' + esc(t) + '" data-fk="staple-tag-' + i + '" aria-pressed="' + (t === tag) + '">' + esc(t) + '</button>').join('') + '</div>'
    : '') +
    '<div class="staple-groups">' +
    STAPLE_GROUPS.map((g) => stapleGroup(g, shown.filter((s) => groupsOf(s).includes(g)))).join('') +
    (loose.length ? stapleGroup('', loose) : '') + '</div>';
  keepFocus(el, () => { el.innerHTML = html; });
}

/* One food group. With no name, the staples that are in none. */
function stapleGroup(group, items) {
  const id = 'h-staples-' + (group || 'other').toLowerCase();
  const icon = GROUP_ICON[group.toLowerCase()];
  let h = '<section class="panel staple-group" aria-labelledby="' + id + '"><div class="panel-head">' +
    '<h2 id="' + id + '" class="legend-in">' + (icon ? '<span class="g-ico">' + ico(icon, 20) + '</span>' : '') + (group || 'No group yet') + '</h2>' +
    (group && ui.staples.add !== group
      ? '<button type="button" class="link-btn" data-action="add-staple" data-group="' + group + '" data-fk="staple-add-' + group + '">Add<span class="vh"> to ' + group + '</span></button>'
      : '') + '</div>';
  if (group && ui.staples.add === group) {
    h += '<form class="staple-form" data-form="staple-new" data-group="' + group + '" novalidate>' +
      '<div class="field"><label for="staple-new">Add to ' + group + '</label>' +
      '<input class="input" id="staple-new" name="names" type="text" autocomplete="off" enterkeyhint="done" aria-describedby="staple-new-hint">' +
      '<p class="hint" id="staple-new-hint">Separate with commas to add a few at once.</p></div>' +
      '<p class="form-error" data-error role="alert" hidden></p>' +
      '<div class="form-actions"><button type="submit" class="btn btn-sm">Add</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="close-staple-add">Done</button></div></form>';
  }
  h += items.length
    ? '<ul class="staple-list" role="list">' + items.map((s) => stapleRow(s, group)).join('') + '</ul>'
    : '<p class="quiet">' + (ui.staples.tag ? 'Nothing here tagged ' + esc(ui.staples.tag) + '.' : 'Nothing here yet.') + '</p>';
  return h + '</section>';
}

function stapleRow(s, group) {
  const name = esc(titleOf(s));
  const tags = recipeTags(s);
  if (s.id === ui.staples.edit && group === ui.staples.editIn) {
    return '<li class="staple is-editing"><form class="staple-form" data-form="staple" data-id="' + esc(s.id) + '" novalidate>' +
      '<div class="field"><label for="staple-name">Name</label>' +
      '<input class="input" id="staple-name" name="name" type="text" value="' + name + '" autocomplete="off"></div>' +
      '<fieldset class="field"><legend>Food groups</legend><div class="checks">' + STAPLE_GROUPS.map((g) =>
        '<label class="check"><input type="checkbox" name="groups" value="' + g + '"' + (groupsOf(s).includes(g) ? ' checked' : '') + '>' + g + '</label>').join('') + '</div></fieldset>' +
      '<div class="field"><label for="staple-tags">Tags</label>' +
      '<input class="input" id="staple-tags" name="tags" type="text" value="' + esc(tags.join(', ')) + '" autocomplete="off" aria-describedby="staple-tags-hint">' +
      '<p class="hint" id="staple-tags-hint">Separate with commas, like Gluten-free, Vegetarian.</p></div>' +
      '<p class="form-error" data-error role="alert" hidden></p>' +
      '<div class="form-actions"><button type="submit" class="btn btn-sm">Save</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="cancel-staple">Cancel</button>' +
      '<button type="button" class="btn btn-danger-line btn-sm" data-action="delete-staple">Delete</button></div></form></li>';
  }
  return '<li class="staple"><div class="staple-text"><span class="staple-name">' + name + '</span>' +
    (tags.length ? '<span class="staple-meta">' + esc(tags.join(' \u00b7 ')) + '</span>' : '') + '</div>' +
    '<button type="button" class="icon-btn" data-action="edit-staple" data-id="' + esc(s.id) + '" data-group="' + group + '" data-fk="' + esc(stapleKey(s.id, group)) + '" aria-label="Edit ' + name + '">' + ico('pencil', 20) + '</button>' +
    addButton(s, true, s.id + '-' + group) + '</li>';
}

function closeStaple() {
  const { edit, editIn } = ui.staples;
  ui.staples = { ...ui.staples, edit: null, editIn: '' };
  drawStaples();
  const s = byId.get(edit);
  if (!focusKey(stapleKey(edit, editIn)) && !(s && focusKey(stapleKey(edit, groupsOf(s)[0] || '')))) app.focus({ preventScroll: true });
}
function closeStapleAdd() {
  const group = ui.staples.add;
  ui.staples = { ...ui.staples, add: null };
  drawStaples();
  focusKey('staple-add-' + group);
}

/* Adds each name typed to one food group. A staple already in another group joins this one too. */
async function addStaples(form) {
  const group = form.dataset.group;
  const typed = form.elements.names.value;
  const seen = new Set();
  const todo = [];
  const known = [];
  for (const name of typed.split(',').map((s) => s.trim()).filter(Boolean)) {
    const key = normalize(name);
    if (seen.has(key)) continue;
    seen.add(key);
    const same = key ? byNormTitle.get(key) : null;
    if (!same) {
      todo.push({ name, data: { kind: 'staple', title: name, groups: [group], tags: [], ingredients: [], steps: [], origin: 'app', legacy: null } });
    } else if (isStaple(same) && !groupsOf(same).includes(group)) {
      todo.push({ name: titleOf(same), data: { id: same.id, groups: [...groupsOf(same), group] } });
    } else {
      known.push(titleOf(same) + (isStaple(same) ? '' : ' (a recipe)'));
    }
  }
  const already = known.length ? 'Already have ' + joinNames(known) + '.' : '';
  if (!todo.length) {
    showError($('[data-error]', form), already || 'Type a name first.');
    form.elements.names.focus();
    return;
  }
  setBusy(form, true);
  const results = await Promise.allSettled(todo.map((x) => store.saveRecipe(x.data)));
  const names = (status) => todo.filter((_, i) => results[i].status === status).map((x) => x.name);
  const failed = names('rejected');
  if (failed.length < todo.length) toast('Added ' + joinNames(names('fulfilled')) + ' to ' + group);
  if (route.view !== 'staples' || ui.staples.add !== group) return;
  drawStaples();
  const input = $('#staple-new');
  if (!input) return;
  input.value = failed.join(', ');
  showError($('[data-error]', input.form), failed.length ? SAVE_FAILED : already);
  input.focus();
}

async function saveStaple(form) {
  const id = form.dataset.id;
  const title = form.elements.name.value.trim();
  const groups = $$('input[name="groups"]:checked', form).map((x) => x.value);
  const error = $('[data-error]', form);
  const same = byNormTitle.get(normalize(title));
  const problem = !title ? 'Type a name first.'
    : same && same.id !== id ? 'Already have ' + titleOf(same) + (isStaple(same) ? '.' : ' (a recipe).')
    : !groups.length ? 'Pick at least one food group.' : '';
  showError(error, problem);
  if (problem) { (title && !groups.length ? $('input[name="groups"]', form) : form.elements.name).focus(); return; }
  const tags = parseTags(form.elements.tags.value);
  setBusy(form, true);
  try {
    await store.saveRecipe({ id, title, groups, tags });
  } catch (err) {
    setBusy(form, false);
    showError(error, SAVE_FAILED);
    return;
  }
  if (route.view === 'staples' && ui.staples.edit === id) closeStaple();
}

/* Days that already have it keep its name, as plain words. */
async function deleteStaple(form) {
  const id = form.dataset.id;
  const name = titleOf(byId.get(id) || {});
  setBusy(form, true);
  try {
    await store.deleteRecipe(id);
  } catch (err) {
    setBusy(form, false);
    showError($('[data-error]', form), 'Could not delete it. Check your connection and try again.');
    return;
  }
  toast('Deleted ' + name);
  if (route.view === 'staples' && (ui.staples.edit === id || !ui.staples.edit)) {
    ui.staples = { ...ui.staples, edit: null, editIn: '' };
    drawStaples();
    app.focus({ preventScroll: true });
  }
}

/* ---------- menu ---------- */

/* One thing on the menu. On the menu page it can be dragged to another day. */
function menuItem(x, meal, canDrag) {
  return canDrag
    ? '<span class="mi" draggable="true" data-meal="' + meal + '" data-at="' + x.at + '" title="Drag to another day">' + itemHtml(x) + '</span>'
    : itemHtml(x);
}
function itemMeta(recipe) {
  const time = recipe ? timeLabel(recipe.minutes) : '';
  const meta = (time ? timeHtml(time, 15) : '') + (recipe && recipe.quick === true ? quickBadge() : '');
  return meta ? ' <span class="day-meta">' + meta + '</span>' : '';
}
/* `full` is the menu page: every meal, times, and items that can be dragged.
   Without it this is the short dinner row on the home page. */
function dayInner(day, i, weekId, full) {
  const date = parseDay(shiftDay(weekId, i));
  const resolved = (meal) => mealItems(day, meal).map((x, at) => ({ ...resolveItem(x), at }));
  const dinner = resolved('dinner').filter((x) => x.title);
  const others = full
    ? ['breakfast', 'lunch'].map((meal) => ({ meal, items: resolved(meal).filter((x) => x.title) })).filter((m) => m.items.length)
    : [];
  const label = '<span class="vh">' + DAYS[i] + ', ' + fmtLong.format(date) + ': </span>';
  let h = '<div class="tile"><span class="dow">' + DAYS[i].slice(0, 3) + '</span><span class="num">' + date.getDate() + '</span></div><div class="day-body">';
  if (weekId === weekIdOf() && i === (new Date().getDay() + 6) % 7) h += '<p class="tonight">Tonight</p>';
  /* One line for each thing, with how long it takes when it is a recipe that says. */
  h += dinner.length
    ? dinner.map((x, n) => '<p class="dish">' + (n ? '' : label) + menuItem(x, 'dinner', full) + (full ? itemMeta(x.recipe) : '') + '</p>').join('')
    : '<p class="dish is-empty">' + label + (others.length ? 'No dinner planned' : 'Nothing planned') + '</p>';
  for (const m of others) {
    h += '<p class="meal"><span class="label">' + MEAL_NAMES[m.meal] + '</span>' + m.items.map((x) => menuItem(x, m.meal, full)).join(', ') + '</p>';
  }
  return h + '</div>';
}

function renderMenu() {
  const id = route.weekId;
  const cur = weekIdOf();
  const mon = parseDay(id);
  const sun = parseDay(shiftDay(id, 6));
  const title = id === cur ? 'This week\'s menu' : id === shiftDay(cur, 7) ? 'Next week\'s menu' : id === shiftDay(cur, -7) ? 'Last week\'s menu' : 'Week of ' + fmtLong.format(mon);
  document.title = (id === cur ? 'Menu' : 'Menu, week of ' + fmtLong.format(mon)) + ', Menu Plan';
  const wk = weekState(id);

  let h = '<div class="wrap">' +
    '<header class="page-head menu-head"><div><h1>' + title + '</h1><p>' + fmtLong.format(mon) + ' to ' + fmtLong.format(sun) + '</p></div>' +
    '<div class="week-nav" role="group" aria-label="Change week">' +
    '<a class="icon-btn icon-btn-line" href="#/menu/' + shiftDay(id, -7) + '" data-fk="week-prev" aria-label="Previous week">' + ico('back', 20, 2.2) + '</a>' +
    (id === cur ? '' : '<a class="btn btn-ghost btn-sm" href="#/menu" data-fk="week-now">This week</a>') +
    '<a class="icon-btn icon-btn-line" href="#/menu/' + shiftDay(id, 7) + '" data-fk="week-next" aria-label="Next week">' + ico('chevron', 20, 2.2) + '</a>' +
    '</div></header>';
  if (!wk) {
    app.innerHTML = h + loadingHtml('Loading the menu') + '</div>';
    return;
  }
  h += '<p class="form-error menu-error" id="menu-error" role="alert" hidden></p>' +
    '<div class="week"><ol class="days" id="menu-days" role="list" aria-label="Dinners"></ol>' +
    '<section class="panel also" id="menu-also" aria-labelledby="h-also"></section></div>' +
    '<section class="lunch" id="menu-lunch" aria-labelledby="h-lunch"></section>' +
    '<datalist id="recipe-titles"></datalist></div>';
  app.innerHTML = h;
  fillTitleList();
  renderDays();
  renderAlso();
  renderLunch();
}
function renderMenuSections() {
  if (ui.menu.editDay === null) renderDays();
  if (!ui.menu.editAlso) renderAlso();
  if (!ui.menu.editLunch) renderLunch();
}
/* Suggestions for the last thing typed in a meal, keeping what comes before it. */
function fillTitleList(typed = '') {
  const dl = $('#recipe-titles');
  const before = typed.slice(0, typed.lastIndexOf(',') + 1).trim();
  if (dl) dl.innerHTML = [...(recipes || []), ...(staples || [])].map((r) => '<option value="' + esc((before ? before + ' ' : '') + titleOf(r)) + '"></option>').join('');
}

function renderDays() {
  const el = $('#menu-days');
  const wk = weekState(route.weekId);
  if (!el || !wk) return;
  const editing = ui.menu.editDay;
  const html = wk.days.map((day, i) => {
    if (i !== editing) {
      return '<li class="day' + (route.weekId === weekIdOf() && i === (new Date().getDay() + 6) % 7 ? ' is-today' : '') + '" data-day="' + i + '">' +
        dayInner(day, i, route.weekId, true) +
        '<button type="button" class="icon-btn" data-action="edit-day" data-day="' + i + '" data-fk="day-' + i + '" aria-label="Edit ' + DAYS[i] + '">' + ico('pencil', 20) + '</button></li>';
    }
    const date = parseDay(shiftDay(route.weekId, i));
    const names = (meal) => mealItems(day, meal).map((x) => resolveItem(x).title).filter(Boolean).join(', ');
    const field = (meal, label) => '<div class="field"><label for="day-' + meal + '">' + label + '</label>' +
      '<input class="input" id="day-' + meal + '" name="' + meal + '" type="text" list="recipe-titles" data-meal-field value="' + esc(names(meal)) + '" autocomplete="off" aria-describedby="day-hint"></div>';
    return '<li class="day is-editing" data-day="' + i + '">' +
      '<div class="tile"><span class="dow">' + DAYS[i].slice(0, 3) + '</span><span class="num">' + date.getDate() + '</span></div>' +
      '<form class="day-form" data-form="day" data-day="' + i + '" novalidate>' +
      field('dinner', DAYS[i] + ' dinner') + field('breakfast', 'Breakfast') + field('lunch', 'Lunch') +
      '<p class="hint" id="day-hint">Separate things with commas. Recipes are linked by name.</p>' +
      '<p class="form-error" data-error role="alert" hidden></p>' +
      '<div class="form-actions"><button type="submit" class="btn btn-sm">Save</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="cancel-day">Cancel</button></div>' +
      '</form></li>';
  }).join('');
  keepFocus(el, () => { el.innerHTML = html; });
}
function renderAlso() {
  const el = $('#menu-also');
  const wk = weekState(route.weekId);
  if (!el || !wk) return;
  let h;
  if (ui.menu.editAlso) {
    h = '<form data-form="also" novalidate><h2 id="h-also">Also this week</h2><div class="field">' +
      '<textarea class="input" id="also-text" name="also" rows="4" aria-labelledby="h-also" aria-describedby="also-hint">' + esc(wk.also.join('\n')) + '</textarea>' +
      '<p class="hint" id="also-hint">One thing per line.</p></div>' +
      '<p class="form-error" data-error role="alert" hidden></p>' +
      '<div class="form-actions"><button type="submit" class="btn btn-sm">Save</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="cancel-also">Cancel</button></div></form>';
  } else {
    h = '<div class="panel-head"><h2 id="h-also">Also this week</h2>' +
      '<button type="button" class="link-btn" data-action="edit-also" data-fk="also-edit">Edit<span class="vh"> also this week</span></button></div>' +
      (wk.also.length
        ? '<ul class="also-list">' + wk.also.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>'
        : '<p class="quiet">Nothing extra yet. Baking, lunches, a snack for the weekend.</p>');
  }
  keepFocus(el, () => { el.innerHTML = h; });
}

function renderLunch() {
  const el = $('#menu-lunch');
  const wk = weekState(route.weekId);
  if (!el || !wk) return;
  const cats = wk.lunch.categories;
  const groupHead = (c) => {
    const icon = GROUP_ICON[c.name.toLowerCase()];
    return '<span class="legend-in">' + (icon ? '<span class="g-ico">' + ico(icon, 20) + '</span>' : '') + esc(c.name) + '</span>';
  };
  let h;
  if (ui.menu.editLunch) {
    h = '<form class="lunch-form" data-form="lunch" novalidate>' +
      '<div class="lunch-head"><div><h2 id="h-lunch">School lunch options</h2><p class="hint">One option per line in each group.</p></div></div>' +
      '<div class="groups">' + cats.map((c, ci) =>
        '<div class="group"><div class="field"><label for="lunch-opts-' + ci + '">' + groupHead(c) + '</label>' +
        '<textarea class="input" id="lunch-opts-' + ci + '" name="cat-' + ci + '" rows="6">' + esc(c.options.join('\n')) + '</textarea></div></div>').join('') + '</div>' +
      '<p class="form-error" data-error role="alert" hidden></p>' +
      '<div class="form-actions"><button type="submit" class="btn btn-sm">Save options</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="cancel-lunch">Cancel</button></div></form>';
    keepFocus(el, () => { el.innerHTML = h; });
    return;
  }

  const day = ui.menu.lunchDay;
  const picks = wk.lunch.picks[String(day)] || {};
  const fillable = cats.filter((c) => c.options.length || picks[c.name]);
  const schoolOn = (d) => wk.lunch.school[String(d)] || '';
  const doneOn = (d) => {
    const p = wk.lunch.picks[String(d)] || {};
    return fillable.length > 0 && fillable.every((c) => p[c.name]);
  };
  const count = cats.filter((c) => picks[c.name]).length;
  const school = schoolOn(day);
  /* Eating at school usually means nothing to pack, so the options wait until asked for. */
  const packing = !school || count > 0 || ui.menu.addLunch;
  const progress = school ? (count ? count + ' to pack' : '')
    : !fillable.length ? '' : doneOn(day) ? 'All ' + fillable.length + ' picked. Lunch is ready.' : count + ' of ' + fillable.length + ' picked';

  h = '<div class="lunch-head"><div><h2 id="h-lunch">School lunches</h2><p class="hint">Pick one from each group.</p></div>' +
    '<button type="button" class="link-btn" data-action="edit-lunch" data-fk="lunch-edit">Edit options</button></div>';
  h += '<fieldset class="seg daypick"><legend class="vh">Day</legend>' + DAYS.slice(0, 5).map((name, d) =>
    '<label><input type="radio" name="lunch-day" value="' + d + '" data-fk="lday-' + d + '"' + (d === day ? ' checked' : '') + '>' +
    '<span class="seg-face"><span aria-hidden="true">' + name.slice(0, 3) + '</span><span class="vh">' + name + (schoolOn(d) ? ', school lunch' : doneOn(d) ? ', all picked' : '') + '</span>' +
    (schoolOn(d) || doneOn(d) ? ico('check', 14, 3) : '') + '</span></label>').join('') + '</fieldset>';
  /* A redraw for new data keeps a note that is still being typed. */
  const old = $('#school-lunch');
  const typed = old && Number(old.dataset.day) === day ? old.value : '';
  h += school
    ? '<div class="school-lunch"><div class="school-what"><span class="label">School lunch</span><p>' + esc(school) + '</p></div>' +
      '<div class="school-do">' + (packing ? '' : '<button type="button" class="link-btn" data-action="add-lunch" data-fk="lunch-add">Add something</button>') +
      '<button type="button" class="link-btn" data-action="clear-school" data-fk="school-clear">Pack lunch instead</button></div></div>'
    : '<form class="school-lunch" data-form="school-lunch" novalidate><div class="field"><label for="school-lunch">Having the school lunch? Type what it is</label>' +
      '<div class="school-row"><input class="input" id="school-lunch" name="note" type="text" data-day="' + day + '" data-fk="school-note" value="' + esc(typed) + '" autocomplete="off" enterkeyhint="done">' +
      '<button type="submit" class="btn btn-sm">Save</button></div></div><p class="form-error" data-error role="alert" hidden></p></form>';
  if (!packing) {
    keepFocus(el, () => { el.innerHTML = h; });
    return;
  }
  h += '<div class="groups">' + cats.map((c, ci) => {
    const opts = c.options.length
      ? '<div class="opts">' + c.options.map((o, oi) =>
        '<button type="button" class="opt" data-action="pick" data-cat="' + ci + '" data-opt="' + oi + '" data-fk="opt-' + ci + '-' + oi + '" aria-pressed="' + (picks[c.name] === o) + '">' +
        '<span class="opt-face"><span class="ring">' + ico('check', 14, 3.2) + '</span><span>' + esc(o) + '</span></span></button>').join('') + '</div>'
      : '<p class="quiet">No options yet. Use Edit options to add some.</p>';
    return '<fieldset class="group"><legend>' + groupHead(c) + '</legend>' + opts + '</fieldset>';
  }).join('') + '</div>';
  h += '<div class="lunchbox"><div class="lb-head"><h3>' + DAYS[day] + '\'s lunch box</h3>' +
    '<div class="lb-side"><p class="progress">' + esc(progress) + '</p>' +
    (count ? '<button type="button" class="link-btn" data-action="clear-lunch" data-fk="lunch-clear">Start over</button>' : '') + '</div></div>' +
    '<ul class="slots">' + cats.map((c) =>
      '<li class="slot' + (picks[c.name] ? ' is-filled' : '') + '"><span class="label">' + esc(c.name) + '</span>' +
      '<span class="slot-pick">' + esc(picks[c.name] || 'Not picked yet') + '</span></li>').join('') + '</ul></div>';
  keepFocus(el, () => { el.innerHTML = h; });
}

/* Applies a change to the week on screen and saves the whole week doc. The doc is
   only ever written here, so a week with no edits is never created. */
async function commitWeek(mutate, { form = null, instant = null, after = null } = {}) {
  const id = route.weekId;
  const w = weeks.get(id);
  const base = weekState(id);
  if (!w || !base) return;
  const next = structuredClone(base);
  mutate(next);
  const prev = w.data;
  w.data = next;
  const here = () => auth.status === 'signedIn' && route.view === 'menu' && route.weekId === id;
  showError($('#menu-error'), '');
  if (form) { showError($('[data-error]', form), ''); setBusy(form, true); }
  if (instant) instant();
  try {
    await saveWeek(id, next);
  } catch (err) {
    if (w.data === next) w.data = prev;
    if (!here()) return;
    if (form && form.isConnected) {
      setBusy(form, false);
      showError($('[data-error]', form), SAVE_FAILED);
    } else {
      showError($('#menu-error'), SAVE_FAILED);
      renderMenuSections();
    }
    return;
  }
  if (!here()) return;
  if (form) setBusy(form, false);
  if (after) after();
}

function openDay(i) {
  ui.menu.editDay = i;
  renderDays();
  const input = $('#day-dinner');
  if (input) { input.focus(); input.select(); }
}
function closeDay(i) {
  ui.menu.editDay = null;
  renderDays();
  focusKey('day-' + i);
}

/* ---------- add to menu: pick a day and a meal for one recipe ---------- */

const adderEl = document.getElementById('adder');
const adder = { recipeId: null, week: 'this', meal: 'dinner', fk: null, anchor: null, focusDay: false };
const adderWeekId = () => (adder.week === 'next' ? shiftDay(weekIdOf(), 7) : weekIdOf());

function openAdder(btn) {
  const r = byId.get(btn.dataset.id);
  if (!r || !adderEl || typeof adderEl.showModal !== 'function' || adderEl.open) return;
  adder.recipeId = r.id;
  adder.meal = 'dinner';
  adder.fk = btn.getAttribute('data-fk');
  adder.anchor = btn.getBoundingClientRect();
  adder.focusDay = true;
  renderAdder();
  adderEl.showModal();
  settleAdder();
}

function closeAdder() {
  if (adderEl && adderEl.open) adderEl.close();
}

/* A sheet from the bottom on a phone. On a wider screen, a panel next to the button. */
function placeAdder() {
  adderEl.style.top = '';
  adderEl.style.left = '';
  const wide = !!window.matchMedia && matchMedia('(min-width: 720px)').matches;
  adderEl.classList.toggle('is-anchored', wide);
  if (!wide || !adder.anchor) return;
  const edge = 12;
  const b = adder.anchor;
  const w = adderEl.offsetWidth;
  const h = adderEl.offsetHeight;
  let left = b.left + w <= window.innerWidth - edge ? b.left : b.right - w;
  left = Math.max(edge, Math.min(left, window.innerWidth - w - edge));
  let top = b.bottom + 8;
  if (top + h > window.innerHeight - edge) top = Math.max(edge, Math.min(b.top - 8 - h, window.innerHeight - h - edge));
  if (top < edge) top = edge;
  adderEl.style.left = Math.round(left) + 'px';
  adderEl.style.top = Math.round(top) + 'px';
}

/* Once the panel is showing: put it by its button, and start on today (or Monday). */
function settleAdder() {
  if (!adderEl.open) return;
  placeAdder();
  if (!adder.focusDay) return;
  const today = (new Date().getDay() + 6) % 7;
  if (focusKey('adder-day-' + (adder.week === 'this' ? today : 0), adderEl)) adder.focusDay = false;
}

function renderAdder() {
  const r = byId.get(adder.recipeId);
  if (!r) { closeAdder(); return; }
  const id = adderWeekId();
  const wk = weekState(id);
  const today = (new Date().getDay() + 6) % 7;
  const seg = (name, legend, options, value) => '<fieldset class="seg"><legend class="vh">' + legend + '</legend>' +
    options.map(([v, text]) => '<label><input type="radio" name="' + name + '" value="' + v + '" data-fk="' + name + '-' + v + '"' +
      (v === value ? ' checked' : '') + '><span class="seg-face">' + text + '</span></label>').join('') + '</fieldset>';
  let h = '<div class="adder-in">' +
    '<div class="adder-head"><div><h2 id="adder-title">Add to the menu</h2><p class="adder-what">' + esc(titleOf(r)) + '</p></div>' +
    '<button type="button" class="icon-btn" data-action="adder-close" data-fk="adder-close" aria-label="Close">' + ico('close', 20, 2.2) + '</button></div>' +
    seg('adder-week', 'Week', [['this', 'This week'], ['next', 'Next week']], adder.week) +
    seg('adder-meal', 'Meal', MEALS.map((m) => [m, MEAL_NAMES[m]]), adder.meal);
  if (!wk) {
    h += '<p class="quiet adder-wait">Loading the menu</p>';
  } else {
    h += '<ul class="adder-days" aria-label="Day">' + wk.days.map((day, i) => {
      const date = parseDay(shiftDay(id, i));
      const isToday = adder.week === 'this' && i === today;
      const have = mealItems(day, adder.meal).map((x) => resolveItem(x).title).filter(Boolean);
      return '<li><button type="button" class="adder-day' + (isToday ? ' is-today' : '') + '" data-action="adder-day" data-day="' + i + '" data-fk="adder-day-' + i + '">' +
        '<span class="tile" aria-hidden="true"><span class="dow">' + DAYS[i].slice(0, 3) + '</span><span class="num">' + date.getDate() + '</span></span>' +
        '<span class="adder-have"><span class="vh">' + DAYS[i] + ', ' + fmtLong.format(date) + (isToday ? ', today' : '') + ': </span>' +
        (have.length ? esc(have.join(', ')) : '<span class="quiet">Nothing yet</span>') + '</span>' +
        '<span class="adder-plus">' + ico('plus', 18, 2.4) + '</span></button></li>';
    }).join('') + '</ul>';
  }
  h += '<p class="form-error" id="adder-error" role="alert" hidden></p></div>';
  keepFocus(adderEl, () => { adderEl.innerHTML = h; });
  settleAdder();
}

async function addFromAdder(i) {
  const r = byId.get(adder.recipeId);
  const id = adderWeekId();
  const w = weeks.get(id);
  const base = weekState(id);
  if (!r || !w || !base || !base.days[i]) return;
  const where = DAYS[i] + ' ' + adder.meal + (adder.week === 'next' ? ', next week' : '');
  const next = structuredClone(base);
  if (!addToMeal(next.days[i], adder.meal, { recipeId: r.id, text: titleOf(r) })) {
    closeAdder();
    toast('Already on ' + where);
    return;
  }
  const prev = w.data;
  w.data = next;
  $$('button, input', adderEl).forEach((el) => { el.disabled = true; });
  try {
    await saveWeek(id, next);
  } catch (err) {
    if (w.data === next) w.data = prev;
    if (adder.recipeId === r.id) {
      renderAdder();
      showError($('#adder-error'), SAVE_FAILED);
    }
    return;
  }
  closeAdder();
  if (auth.status !== 'signedIn') return;
  onWeek(id);
  toast('Added to ' + where);
}

if (adderEl) {
  adderEl.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'adder-week') adder.week = t.value === 'next' ? 'next' : 'this';
    else if (t.name === 'adder-meal' && MEALS.includes(t.value)) adder.meal = t.value;
    else return;
    renderAdder();
  });
  /* A click on the dimmed page around the panel closes it. */
  adderEl.addEventListener('click', (e) => { if (e.target === adderEl) closeAdder(); });
  adderEl.addEventListener('close', () => {
    if (adderEl.open) return; /* opened again for another recipe before this ran */
    const fk = adder.fk;
    adder.recipeId = null;
    adder.fk = null;
    adder.anchor = null;
    adder.focusDay = false;
    adderEl.innerHTML = '';
    const active = document.activeElement;
    if (fk && !(active && active.getAttribute('data-fk') === fk)) focusKey(fk);
  });
}

/* ---------- drag something on the menu to another day, or to the trash ---------- */

let drag = null; /* { weekId, day, meal, item, el } while a menu item is being dragged */
const trashEl = document.getElementById('trash');
const elementOf = (node) => (node instanceof Element ? node : node && node.parentElement ? node.parentElement : null);

function clearDrop() {
  $$('#menu-days .is-drop, #trash.is-drop').forEach((el) => el.classList.remove('is-drop'));
}
function endDrag() {
  if (!drag) return;
  drag.el.classList.remove('is-dragging');
  drag = null;
  trashEl.classList.remove('is-on');
  clearDrop();
}
/* The day under the pointer, when the dragged item may land there. */
function dropDay(e) {
  const from = elementOf(e.target);
  const li = from ? from.closest('#menu-days .day') : null;
  if (!drag || !li || li.classList.contains('is-editing')) return null;
  if (route.view !== 'menu' || route.weekId !== drag.weekId || Number(li.dataset.day) === drag.day) return null;
  return li;
}
/* The trash, when it is under the pointer. */
function dropTrash(e) {
  const from = elementOf(e.target);
  if (!drag || !from || !from.closest('#trash')) return null;
  return route.view === 'menu' && route.weekId === drag.weekId ? trashEl : null;
}

app.addEventListener('dragstart', (e) => {
  const from = elementOf(e.target);
  const el = from ? from.closest('#menu-days .mi') : null;
  if (!el) return;
  const li = el.closest('.day');
  const wk = weekState(route.weekId);
  const day = li ? Number(li.dataset.day) : -1;
  const item = wk && wk.days[day] ? mealItems(wk.days[day], el.dataset.meal)[Number(el.dataset.at)] : null;
  if (!item || ui.menu.editDay !== null) { e.preventDefault(); return; }
  endDrag();
  drag = { weekId: route.weekId, day, meal: el.dataset.meal, item, el };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', resolveItem(item).title);
  el.addEventListener('dragend', endDrag, { once: true });
  /* Once the drag is under way: changing the page sooner can cancel it. */
  setTimeout(() => {
    if (!drag || drag.el !== el) return;
    el.classList.add('is-dragging');
    trashEl.classList.add('is-on');
  }, 0);
});

document.addEventListener('dragover', (e) => {
  if (!drag) return;
  const over = dropTrash(e) || dropDay(e);
  if (!over) { clearDrop(); return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  if (!over.classList.contains('is-drop')) { clearDrop(); over.classList.add('is-drop'); }
});

document.addEventListener('drop', (e) => {
  if (!drag) return;
  const trash = dropTrash(e);
  const li = dropDay(e);
  const moved = drag;
  endDrag();
  if (!trash && !li) return;
  e.preventDefault();
  const title = resolveItem(moved.item).title;
  if (trash) {
    commitWeek((wk) => { removeFromMeal(wk.days[moved.day], moved.meal, moved.item); }, {
      instant: () => { renderDays(); toast(title + ' removed from ' + DAYS[moved.day]); },
    });
    return;
  }
  const to = Number(li.dataset.day);
  commitWeek((wk) => {
    moveItem(wk.days, { day: moved.day, meal: moved.meal }, { day: to, meal: moved.meal }, moved.item);
  }, {
    instant: () => { renderDays(); announce(title + ' moved to ' + DAYS[to]); },
  });
});
document.addEventListener('dragend', endDrag);

/* ---------- events ---------- */

const actions = {
  'sign-in': async (btn) => {
    showError($('#gate-error'), '');
    btn.disabled = true;
    try {
      await store.signIn();
    } catch (err) {
      const code = (err && err.code) || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        showError($('#gate-error'), code === 'auth/popup-blocked'
          ? 'The sign-in window was blocked. Allow pop-ups for this site, then try again.'
          : 'Sign-in did not finish. Check your connection and try again.');
      }
    }
    if (btn.isConnected) btn.disabled = false;
  },
  reload: () => location.reload(),
  'sign-out': async () => {
    closeAccount();
    try { await store.signOut(); } catch (err) { toast('Could not sign out. Try again.'); }
  },
  'toggle-tags': () => {
    ui.showAllTags = !ui.showAllTags;
    renderFindBody();
  },
  back: (el, e) => {
    if (canGoBack()) { e.preventDefault(); history.back(); }
  },
  wake: () => setWake(!wake.on),

  'toggle-tag': (btn) => {
    const input = $('#f-tags');
    const tag = btn.dataset.tag;
    const tags = parseTags(input.value);
    const at = tags.findIndex((t) => t.toLowerCase() === tag.toLowerCase());
    if (at >= 0) tags.splice(at, 1); else tags.push(tag);
    input.value = tags.join(', ');
    syncTagChips();
    drafts.set(formKey(), readForm(input.form));
  },
  'discard-draft': () => {
    drafts.delete(formKey());
    renderForm();
    const title = $('#f-title');
    if (title) title.focus();
  },
  'cancel-form': (el, e) => {
    if (el.hasAttribute('aria-disabled')) { e.preventDefault(); return; }
    drafts.delete(formKey());
    if (canGoBack()) { e.preventDefault(); history.back(); }
  },
  'delete-ask': (btn) => {
    btn.hidden = true;
    $('#delete-confirm').hidden = false;
    focusKey('delete-no');
  },
  'delete-no': () => {
    $('#delete-confirm').hidden = true;
    const ask = $('[data-action="delete-ask"]');
    ask.hidden = false;
    ask.focus();
  },
  'delete-yes': (btn) => deleteRecipe(btn),

  'photo-tools': () => {
    if (ui.photo.busy) return;
    ui.photo = { ...freshPhotoUi(), open: !ui.photo.open };
    redrawRecipe();
  },
  'photo-pick': (btn) => {
    const input = document.getElementById(btn.dataset.input);
    if (input) input.click();
  },
  'photo-remove-ask': () => {
    ui.photo = { ...ui.photo, confirm: true, error: '' };
    redrawRecipe();
    focusKey('photo-keep');
  },
  'photo-remove-no': () => {
    ui.photo = { ...ui.photo, confirm: false, error: '' };
    redrawRecipe();
    focusKey('photo-remove');
  },
  'photo-remove-yes': () => removePhoto(),

  'add-to-menu': (btn) => openAdder(btn),
  'adder-close': () => closeAdder(),
  'adder-day': (btn) => addFromAdder(Number(btn.dataset.day)),

  'staple-tag': (btn) => {
    ui.staples = { ...freshStaplesUi(), tag: ui.staples.tag === btn.dataset.tag ? '' : btn.dataset.tag };
    drawStaples();
  },
  'add-staple': (btn) => {
    ui.staples = { ...freshStaplesUi(), tag: ui.staples.tag, add: btn.dataset.group };
    drawStaples();
    const input = $('#staple-new');
    if (input) input.focus();
  },
  'close-staple-add': () => closeStapleAdd(),
  'edit-staple': (btn) => {
    ui.staples = { ...freshStaplesUi(), tag: ui.staples.tag, edit: btn.dataset.id, editIn: btn.dataset.group };
    drawStaples();
    const input = $('#staple-name');
    if (input) { input.focus(); input.select(); }
  },
  'cancel-staple': () => closeStaple(),
  'delete-staple': (btn) => deleteStaple(btn.form),

  'edit-day': (btn) => openDay(Number(btn.dataset.day)),
  'cancel-day': () => closeDay(ui.menu.editDay),
  'edit-also': () => {
    ui.menu.editAlso = true;
    renderAlso();
    const t = $('#also-text');
    if (t) t.focus();
  },
  'cancel-also': () => {
    ui.menu.editAlso = false;
    renderAlso();
    focusKey('also-edit');
  },
  'edit-lunch': () => {
    ui.menu.editLunch = true;
    renderLunch();
    const t = $('#lunch-opts-0');
    if (t) t.focus();
  },
  'cancel-lunch': () => {
    ui.menu.editLunch = false;
    renderLunch();
    focusKey('lunch-edit');
  },
  pick: (btn) => {
    const ci = Number(btn.dataset.cat);
    const oi = Number(btn.dataset.opt);
    const day = String(ui.menu.lunchDay);
    commitWeek((wk) => {
      const cat = wk.lunch.categories[ci];
      if (!cat || cat.options[oi] === undefined) return;
      const chosen = { ...(wk.lunch.picks[day] || {}) };
      if (chosen[cat.name] === cat.options[oi]) delete chosen[cat.name]; else chosen[cat.name] = cat.options[oi];
      if (Object.keys(chosen).length) wk.lunch.picks[day] = chosen; else delete wk.lunch.picks[day];
    }, { instant: renderLunch });
  },
  'add-lunch': () => {
    ui.menu.addLunch = true;
    renderLunch();
    focusKey('opt-0-0');
  },
  'clear-school': () => {
    const day = String(ui.menu.lunchDay);
    ui.menu.addLunch = false;
    commitWeek((wk) => { delete wk.lunch.school[day]; }, {
      instant: () => { renderLunch(); focusKey('school-note'); },
    });
  },
  'clear-lunch': () => {
    const day = String(ui.menu.lunchDay);
    commitWeek((wk) => { delete wk.lunch.picks[day]; }, {
      instant: () => { renderLunch(); focusKey('opt-0-0') || focusKey('lunch-edit'); },
    });
  },
};

const forms = {
  search: (form) => {
    const input = $('input', form);
    const q = input.value.trim();
    clearTimeout(typeTimer);
    ui.typed = input.value;
    if (!q) { renderFindBody(); input.focus(); return; }
    const target = searchHref(q);
    if (location.hash === target || (route.view === 'find' && route.mode === 'search' && route.q === q)) {
      renderFindBody();
    } else {
      ui.submitted = true;
      location.hash = target;
    }
    if (!finePointer()) input.blur();
  },
  recipe: (form) => submitRecipe(form),
  'staple-new': (form) => addStaples(form),
  staple: (form) => saveStaple(form),
  day: (form) => {
    const i = Number(form.dataset.day);
    const day = Object.fromEntries(MEALS.map((meal) => [meal, parseItems(form.elements[meal].value)]));
    commitWeek((wk) => { wk.days[i] = day; }, { form, after: () => closeDay(i) });
  },
  also: (form) => {
    const also = list(form.elements.also.value);
    commitWeek((wk) => { wk.also = also; }, {
      form,
      after: () => { ui.menu.editAlso = false; renderAlso(); focusKey('also-edit'); },
    });
  },
  'school-lunch': (form) => {
    const day = String(ui.menu.lunchDay);
    const note = form.elements.note.value.trim();
    if (!note) {
      showError($('[data-error]', form), 'Type what it is, like pizza.');
      form.elements.note.focus();
      return;
    }
    ui.menu.addLunch = false;
    commitWeek((wk) => { wk.lunch.school[day] = note; }, {
      form,
      after: () => { renderLunch(); focusKey('school-clear'); toast(DAYS[day] + ': school lunch, ' + note); },
    });
  },
  lunch: (form) => {
    commitWeek((wk) => {
      wk.lunch.categories.forEach((c, ci) => {
        const field = form.elements['cat-' + ci];
        if (!field) return;
        c.options = [...new Set(list(field.value))];
      });
      /* drop picks whose option no longer exists */
      const options = new Map(wk.lunch.categories.map((c) => [c.name, c.options]));
      for (const [day, chosen] of Object.entries(wk.lunch.picks)) {
        for (const [name, option] of Object.entries(chosen)) {
          if (!options.has(name) || !options.get(name).includes(option)) delete chosen[name];
        }
        if (!Object.keys(chosen).length) delete wk.lunch.picks[day];
      }
    }, {
      form,
      after: () => { ui.menu.editLunch = false; renderLunch(); focusKey('lunch-edit'); },
    });
  },
};

let typeTimer = 0;

document.addEventListener('click', (e) => {
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;

  const accountBtn = target.closest('#account-btn');
  if (accountBtn) {
    const menu = $('#account-menu');
    menu.hidden = !menu.hidden;
    accountBtn.setAttribute('aria-expanded', String(!menu.hidden));
    return;
  }
  if (!target.closest('#account-menu')) closeAccount();

  if (target.closest('.skip')) { e.preventDefault(); app.focus(); return; }

  const actor = target.closest('[data-action]');
  if (actor) {
    const fn = actions[actor.dataset.action];
    if (fn) fn(actor, e);
    return;
  }

  /* Opening a result from live results: make Back return to those results. */
  const result = target.closest('#find-body a.card-link');
  if (result && route.view === 'find') {
    const q = ui.typed.trim();
    const want = q ? searchHref(q) : '';
    if (want && location.hash !== want) {
      history.replaceState(null, '', want);
      currentHash = location.hash;
    }
    return;
  }

  /* Tapping anywhere on a menu day opens its editor. */
  const day = target.closest('#menu-days .day:not(.is-editing)');
  if (day && !target.closest('a, button, input, label')) openDay(Number(day.dataset.day));
});

document.addEventListener('submit', (e) => {
  const form = e.target;
  const kind = form && form.dataset ? form.dataset.form : '';
  if (!kind || !forms[kind]) return;
  e.preventDefault();
  forms[kind](form);
});

app.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') {
    ui.typed = t.value;
    clearTimeout(typeTimer);
    typeTimer = setTimeout(renderFindBody, 140);
    return;
  }
  if (t.hasAttribute('data-meal-field')) { fillTitleList(t.value); return; }
  const form = t.form;
  if (form && form.dataset.form === 'recipe') {
    drafts.set(formKey(), readForm(form));
    if (t.id === 'f-tags') syncTagChips();
    if (t.getAttribute('aria-invalid') === 'true') setFieldError(t.name, '');
  }
});

app.addEventListener('focusin', (e) => {
  if (e.target.hasAttribute('data-meal-field')) fillTitleList(e.target.value);
});

app.addEventListener('change', (e) => {
  const t = e.target;
  if (t.hasAttribute('data-photo-input')) {
    const file = t.files && t.files[0];
    t.value = '';
    addPhoto(file);
    return;
  }
  if (t.name === 'lunch-day') {
    ui.menu.lunchDay = Number(t.value);
    ui.menu.addLunch = false;
    renderLunch();
  } else if (t.name === 'quick' && t.form) {
    drafts.set(formKey(), readForm(t.form));
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (closeAccount()) { $('#account-btn').focus(); return; }
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;
  if (t.closest('[data-form="day"]')) closeDay(ui.menu.editDay);
  else if (t.closest('[data-form="staple"]')) closeStaple();
  else if (t.closest('[data-form="staple-new"]')) closeStapleAdd();
  else if (t.closest('[data-form="also"]')) actions['cancel-also']();
  else if (t.closest('[data-form="lunch"]')) actions['cancel-lunch']();
  else if (t.closest('#delete-confirm')) actions['delete-no']();
  else if (t.closest('#photo-tools') && !ui.photo.busy) {
    if (ui.photo.confirm) actions['photo-remove-no']();
    else { ui.photo = freshPhotoUi(); redrawRecipe(); focusKey('photo'); }
  }
});

/* ---------- start ---------- */

async function start() {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (window.navigation) navigation.addEventListener('navigate', (e) => { navType = e.navigationType; });
  try {
    store = await createStore();
  } catch (err) {
    document.body.classList.add('is-gate');
    app.innerHTML = '<div class="gate"><div class="gate-card"><h1>Menu Plan could not start</h1>' +
      '<p class="lede">Check your connection, then reload the page.</p>' +
      '<button type="button" class="btn" data-action="reload">Reload</button></div></div>';
    return;
  }
  store.onError(() => toast('A change did not save. Check your connection.'));
  window.addEventListener('hashchange', handleRoute);
  store.onAuth(onAuth);
}

start();
