# Menu Plan

[![Tests](https://github.com/cpsherrill/menu-plan/actions/workflows/test.yml/badge.svg)](https://github.com/cpsherrill/menu-plan/actions/workflows/test.yml)

A calm, private recipe collection and weekly meal planner for one household. Search comes first: your own recipes, by name or by ingredient, with no ads, no stories, and no recommendations.

It is a static web app (hand-written HTML, CSS, and JavaScript, no build step) on Firebase: Hosting serves it, Firestore stores it, and Google sign-in guards it.

## What it does

- **Search.** Title matches first, then tag matches, then recipes that contain the ingredient. Singular and plural match each other, accents are ignored, and results appear as you type.
- **Recipes.** Title, tags, time, servings, source, ingredients, steps, and family notes. Add, edit, and delete. A line ending in a colon ("Sauce:") becomes a sub-heading.
- **Staples.** Pears, tortillas, crackers and cheese: things with no recipe, browsed by food group (carb, fruit, vegetable, protein). One can be in several groups and carry tags, and goes on the menu just as a recipe does.
- **Photos.** One photo per recipe, taken with the phone's camera or chosen from its library, shown on the recipe and as a small square in the lists. Photos are scaled down in the browser and kept in Firestore itself, so the free plan is enough and there is no file storage to set up.
- **Weekly menu.** Dinner for each day, plus breakfast and lunch when you want them. A meal is a plain list of things: recipes, which open when clicked, staples, or any words. The plus on any recipe puts it on a day and meal of this week or next, and anything on the menu can be dragged to another day, or to the trash that appears while dragging.
- **School lunches.** Options in groups (carb, protein, vegetable, fruit), with one pick per group for each school day. On a day the school's own lunch is eaten, a note of what it is ("Pizza") stands in for packing one.
- **Phone and desktop.** Works offline once it has loaded, for the grocery store.

## Try it

Serve `public/` with any static server and add `?demo` to the address:

```sh
python3 -m http.server 8000 --directory public
```

Then open http://localhost:8000/?demo. Demo mode runs on sample data in memory and saves nothing. The app also falls back to demo mode whenever `public/firebase-config.js` is missing.

## Run your own

1. Create a Firebase project. Add a web app, create a Firestore database, and enable Google as a sign-in provider.
2. Copy `public/firebase-config.example.js` to `public/firebase-config.js` and fill in your web app's config.
3. In Firestore, create the document `config/access` with one field, `emails`: an array of the lowercase Google addresses allowed in.
4. `firebase deploy --only hosting,firestore:rules --project <your-project>`

`firestore.rules` lets only the addresses in `config/access` read or write, and nobody can change that list from the app.

## Data

| Path | Holds |
|---|---|
| `recipes/{id}` | `title`, `tags[]`, `quick`, `minutes`, `servings`, `source`, `sourceUrl`, `ingredients[]`, `steps[]`, `notes`, `origin`, `legacy`, `createdAt`, `updatedAt`, and `photo` when it has one: a summary with `w`, `h`, a version `v`, a small `thumb` and an optional `credit` |
| `recipes/{id}` with `kind: 'staple'` | A staple: `title`, `groups[]` (any of `Carb`, `Fruit`, `Vegetable`, `Protein`) and `tags[]`. The menu links to it by id, as it does to a recipe |
| `photos/{recipeId}` | The photo itself: `data` (base64 text, at most 950,000 characters), `type`, `w`, `h`, `updatedAt` |
| `weeks/{YYYY-MM-DD}` | Keyed by the week's Monday: `days[7]` (each a `dinner`, `sides[]`, `breakfast[]` and `lunch[]`; the first dinner item is stored in `dinner` and the rest in `sides`, though the app treats them alike), `also[]`, and `lunch` (`categories[]`, `picks`, and `school`: a note for each day the school's lunch is eaten) |
| `config/access` | `emails[]`, the sign-in list |

## Layout

| File | Role |
|---|---|
| `public/index.html`, `styles.css`, `app.js` | The app: routing and views |
| `public/search.js` | Search and ranking, pure functions |
| `public/store.js` | Data layer: Firebase store and in-memory demo store |
| `public/week.js` | The meals of a day and moving them between days, pure functions |
| `public/photo.js` | Scaling a chosen picture down to fit, and checking stored photos before they are shown |
| `public/demo-data.js` | Sample data for demo mode |
| `firestore.rules`, `firebase.json` | Security rules and hosting config |
| `tests/`, `playwright.config.js`, `package.json` | The test suite and its tooling. Nothing here is deployed |

## Tests

The app has no dependencies. The tests do, so install them first:

```sh
npm install
npm test
```

`npm test` runs the checks, the unit tests and the browser tests, and the rules tests when Java is installed. Each layer also runs on its own:

| Command | What it covers |
|---|---|
| `npm run check` | Every script in `public/` parses, and the repository boundary holds: no API keys, no real Firebase hosts, no email addresses outside `example.com`, no deployment config. |
| `npm run test:unit` | Search and ranking, highlighting (including that its output is safe HTML), the week and date helpers across time zones and clock changes, photo sizing and checking, and the demo store. Runs on Node's built-in test runner. |
| `npm run test:rules` | `firestore.rules` against the Firestore emulator: signed out, not on the list, unverified, on the list, upper and lower case, a missing access list, what counts as a photo, and collections the rules do not name. Needs Java 21 or newer. |
| `npm run test:e2e` | The app in a real browser with Playwright, at a desktop and a phone size: search, recipes, photos, the menu, lunches, navigation, an accessibility pass with axe, and no sideways scrolling. Any console error fails a test. |

The browser tests serve `public/` from a small server of their own and open the app with `?demo`. That server always answers 404 for `firebase-config.js`, so the tests see what a clean checkout serves and never load a real config. One file, `tests/e2e/firebase-mode.spec.js`, covers sign-in and what gets written to Firestore, against a stand-in for the Firebase SDK that lives in `tests/e2e/fake-firebase/`. No test talks to a real Firebase project.

Locally the browser tests use the Google Chrome that is already installed. If there is none, run `npx playwright install chromium` and set `CI=1`.

The rules tests start the emulator themselves, under the project id `demo-menu-plan`. Without Java, `npm run test:rules` stops with one line saying so, and `npm test` skips them. CI runs all four layers on every push and pull request.

### Smoke test of a live site

To check a deployed copy from the outside, give the smoke test its address and its Firebase project id:

```sh
SMOKE_URL=https://your-site.example SMOKE_PROJECT_ID=your-project npm run smoke
```

It checks that the site answers with the app, that the app's files load, and that Firestore refuses an anonymous read of `recipes`, `weeks`, `photos` and `config/access`. It only sends anonymous GET requests, and it is never run in CI. With the variables unset it prints how to use it and does nothing.

## Repository boundary

This repository holds reusable application code only. It must never contain household recipes, credentials, private assets, source-account exports, or deployment config. Those belong in a separate private repository. Use synthetic examples here.

## Status

Early and working.

## License

MIT. See [LICENSE](LICENSE).
