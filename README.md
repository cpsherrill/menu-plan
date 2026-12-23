# Menu Plan

A calm, private recipe collection and weekly meal planner for one household. Search comes first: your own recipes, by name or by ingredient, with no ads, no stories, and no recommendations.

It is a static web app (hand-written HTML, CSS, and JavaScript, no build step) on Firebase: Hosting serves it, Firestore stores it, and Google sign-in guards it.

## What it does

- **Search.** Title matches first, then tag matches, then recipes that contain the ingredient. Singular and plural match each other, accents are ignored, and results appear as you type.
- **Recipes.** Title, tags, time, servings, source, ingredients, steps, and family notes. Add, edit, and delete. A line ending in a colon ("Sauce:") becomes a sub-heading.
- **Weekly menu.** Dinners and sides for each day, linked to recipes or written as plain text.
- **School lunches.** Options in groups (carb, protein, vegetable, fruit), with one pick per group for each school day.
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
| `recipes/{id}` | `title`, `tags[]`, `quick`, `minutes`, `servings`, `source`, `sourceUrl`, `ingredients[]`, `steps[]`, `notes`, `origin`, `legacy`, `createdAt`, `updatedAt` |
| `weeks/{YYYY-MM-DD}` | Keyed by the week's Monday: `days[7]` (each a `dinner` and `sides[]`), `also[]`, and `lunch` (`categories[]` and `picks`) |
| `config/access` | `emails[]`, the sign-in list |

## Layout

| File | Role |
|---|---|
| `public/index.html`, `styles.css`, `app.js` | The app: routing and views |
| `public/search.js` | Search and ranking, pure functions |
| `public/store.js` | Data layer: Firebase store and in-memory demo store |
| `public/demo-data.js` | Sample data for demo mode |
| `firestore.rules`, `firebase.json` | Security rules and hosting config |

## Repository boundary

This repository holds reusable application code only. It must never contain household recipes, credentials, private assets, source-account exports, or deployment config. Those belong in a separate private repository. Use synthetic examples here.

## Status

Early and working.

## License

MIT. See [LICENSE](LICENSE).
