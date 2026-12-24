/* Menu Plan data layer.
   createStore() returns the Firebase store when firebase-config.js is present,
   and an in-memory demo store otherwise (or when the address has ?demo).
   Both expose the same interface:

     mode                          'firebase' | 'demo'
     onAuth(cb)                    cb({ status, user }) with status 'loading' | 'signedOut' | 'signedIn' | 'denied'
     signIn(), signOut()
     subscribeRecipes(cb, onError) live array of recipes, each with id; returns unsubscribe
     saveRecipe(recipe)            creates without an id, updates with one; returns the id
     deleteRecipe(id)              also deletes the recipe's photo
     getPhoto(recipeId)            the stored photo { data, type, w, h } or null
     savePhoto(recipeId, photo)    photo is { data, type, w, h, thumb, credit? }; returns the summary kept on the recipe
     deletePhoto(recipeId)
     subscribeWeek(weekId, cb, onError)   live week doc or null; returns unsubscribe
     saveWeek(weekId, data)
     latestWeekBefore(weekId)      most recent earlier week doc, or null
     onError(cb)                   a write that failed after the app stopped waiting for it
*/

const FIREBASE_VERSION = '13.5.1';
const SDK = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';

/* A write waits this long for the server. After that it is treated as queued:
   with offline persistence it is already saved on the device and will sync later. */
const WRITE_WAIT_MS = 4000;

/* ---------- dates: weeks are keyed by their Monday, as a local YYYY-MM-DD ---------- */

export function dayId(date) {
  const p = (n) => String(n).padStart(2, '0');
  return date.getFullYear() + '-' + p(date.getMonth() + 1) + '-' + p(date.getDate());
}
export function parseDay(id) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(id ?? ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}
export function shiftDay(id, days) {
  const d = parseDay(id);
  d.setDate(d.getDate() + days);
  return dayId(d);
}
export function weekIdOf(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayId(d);
}

/* ---------- entry point ---------- */

export async function createStore() {
  const wantsDemo = new URLSearchParams(location.search).has('demo');
  let config = null;
  if (!wantsDemo) {
    try {
      const mod = await import('./firebase-config.js');
      config = mod.firebaseConfig || mod.default || null;
    } catch (err) {
      config = null; /* no config file: run on demo data */
    }
  }
  if (!config || typeof config !== 'object' || !config.apiKey || !config.projectId) return createDemoStore();
  return createFirebaseStore(config);
}

/* Firestore rejects undefined values; drop them. */
function clean(value) {
  if (Array.isArray(value)) return value.map((v) => (v === undefined ? null : clean(v)));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = clean(v);
    return out;
  }
  return value;
}

/* What a recipe remembers about its photo. `v` changes with every new photo, so a
   page showing the old one knows to fetch again. */
function photoSummary(photo) {
  const meta = { w: photo.w, h: photo.h, v: Date.now(), thumb: photo.thumb || '' };
  if (photo.credit) meta.credit = photo.credit;
  return meta;
}

/* ---------- Firebase store ---------- */

async function createFirebaseStore(config) {
  /* Loaded on demand so demo mode never touches the SDK. */
  const [appSdk, authSdk, fs] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore.js'),
  ]);

  const app = appSdk.initializeApp(config);
  const auth = authSdk.getAuth(app);
  let db;
  try {
    /* Offline cache shared across tabs, so the collection opens with bad signal. */
    db = fs.initializeFirestore(app, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    });
  } catch (err) {
    db = fs.getFirestore(app);
  }

  const recipesCol = fs.collection(db, 'recipes');
  const photoRef = (id) => fs.doc(db, 'photos', id);
  const weekRef = (weekId) => fs.doc(db, 'weeks', weekId);
  const accessRef = fs.doc(db, 'config', 'access');

  const errorSubs = new Set();
  function settle(promise) {
    let late = false;
    const tracked = promise.catch((err) => {
      if (!late) throw err;
      errorSubs.forEach((cb) => cb(err));
    });
    const timer = new Promise((resolve) => setTimeout(() => { late = true; resolve(); }, WRITE_WAIT_MS));
    return Promise.race([tracked, timer]);
  }

  /* Remembers that this account passed the access check, so a later visit with
     no signal can open straight from the offline cache. */
  const knownKey = (uid) => 'menuplan.access.' + uid;
  const isKnown = (uid) => { try { return localStorage.getItem(knownKey(uid)) === '1'; } catch (e) { return false; } };
  const setKnown = (uid, yes) => {
    try { if (yes) localStorage.setItem(knownKey(uid), '1'); else localStorage.removeItem(knownKey(uid)); } catch (e) { /* storage unavailable */ }
  };

  return {
    mode: 'firebase',

    onAuth(cb) {
      cb({ status: 'loading', user: null });
      let seq = 0;
      return authSdk.onAuthStateChanged(auth, async (u) => {
        const mine = ++seq;
        if (!u) { cb({ status: 'signedOut', user: null }); return; }
        const user = { name: u.displayName || '', email: u.email || '', photoURL: u.photoURL || '' };
        const report = (status) => { if (mine === seq) cb({ status, user }); };
        const denied = (err) => !!err && err.code === 'permission-denied';

        /* The access list is readable only by accounts that are on it. */
        if (isKnown(u.uid)) {
          let cached = false;
          try { await fs.getDocFromCache(accessRef); cached = true; } catch (err) { cached = false; }
          if (cached) {
            report('signedIn');
            fs.getDocFromServer(accessRef).catch((err) => {
              if (denied(err)) { setKnown(u.uid, false); report('denied'); }
            });
            return;
          }
        }
        try {
          await fs.getDoc(accessRef);
          setKnown(u.uid, true);
          report('signedIn');
        } catch (err) {
          if (denied(err)) { setKnown(u.uid, false); report('denied'); }
          else report('signedIn'); /* offline or a passing fault: the security rules still guard the data */
        }
      }, () => cb({ status: 'signedOut', user: null }));
    },

    async signIn() {
      const provider = new authSdk.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await authSdk.signInWithPopup(auth, provider);
    },

    signOut() {
      return authSdk.signOut(auth);
    },

    subscribeRecipes(cb, onError) {
      return fs.onSnapshot(
        recipesCol,
        (snap) => cb(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
        (err) => { if (onError) onError(err); },
      );
    },

    async saveRecipe(recipe) {
      const { id, ...fields } = recipe;
      delete fields.createdAt;
      delete fields.updatedAt;
      if (!id) {
        const ref = fs.doc(recipesCol);
        await settle(fs.setDoc(ref, {
          origin: 'app',
          legacy: null,
          ...clean(fields),
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        }));
        return ref.id;
      }
      /* origin and legacy belong to the import; an edit leaves them as they are. */
      delete fields.origin;
      delete fields.legacy;
      await settle(fs.updateDoc(fs.doc(recipesCol, id), { ...clean(fields), updatedAt: fs.serverTimestamp() }));
      return id;
    },

    async deleteRecipe(id) {
      const batch = fs.writeBatch(db);
      batch.delete(fs.doc(recipesCol, id));
      batch.delete(photoRef(id));
      await settle(batch.commit());
    },

    async getPhoto(id) {
      const snap = await fs.getDoc(photoRef(id));
      return snap.exists() ? snap.data() : null;
    },

    /* The photo and the recipe's summary of it change together or not at all. */
    async savePhoto(id, photo) {
      const meta = photoSummary(photo);
      const batch = fs.writeBatch(db);
      batch.set(photoRef(id), { data: photo.data, type: photo.type, w: photo.w, h: photo.h, updatedAt: fs.serverTimestamp() });
      batch.update(fs.doc(recipesCol, id), { photo: meta, updatedAt: fs.serverTimestamp() });
      await settle(batch.commit());
      return meta;
    },

    async deletePhoto(id) {
      const batch = fs.writeBatch(db);
      batch.delete(photoRef(id));
      batch.update(fs.doc(recipesCol, id), { photo: null, updatedAt: fs.serverTimestamp() });
      await settle(batch.commit());
    },

    subscribeWeek(weekId, cb, onError) {
      return fs.onSnapshot(
        weekRef(weekId),
        (snap) => cb(snap.exists() ? snap.data() : null),
        (err) => { if (onError) onError(err); },
      );
    },

    async saveWeek(weekId, data) {
      const { updatedAt, ...fields } = data;
      /* A full overwrite, so cleared lunch picks really go away. */
      await settle(fs.setDoc(weekRef(weekId), { ...clean(fields), updatedAt: fs.serverTimestamp() }));
    },

    async latestWeekBefore(weekId) {
      /* Document ids sort by date. Ascending order needs no extra index, so this reads
         the earlier weeks of the past year and keeps the last one. */
      const floor = shiftDay(weekId, -371);
      try {
        const snap = await fs.getDocs(fs.query(
          fs.collection(db, 'weeks'),
          fs.where(fs.documentId(), '>=', floor),
          fs.where(fs.documentId(), '<', weekId),
        ));
        const last = snap.docs[snap.docs.length - 1];
        return last ? last.data() : null;
      } catch (err) {
        return null;
      }
    },

    onError(cb) {
      errorSubs.add(cb);
      return () => errorSubs.delete(cb);
    },
  };
}

/* ---------- demo store: in memory, nothing persists ---------- */

async function createDemoStore() {
  const demo = await import('./demo-data.js');
  const copy = (value) => JSON.parse(JSON.stringify(value));

  const recipes = new Map(demo.recipes.map((r) => [r.id, { ...copy(r), createdAt: new Date(), updatedAt: new Date() }]));
  const weeks = new Map([[weekIdOf(), { ...copy(demo.week), updatedAt: new Date() }]]);
  const photos = new Map();
  const recipeSubs = new Set();
  const weekSubs = new Map();
  const authSubs = new Set();
  const user = { name: 'Demo cook', email: 'demo@example.com', photoURL: '' };
  let signedIn = true;
  let nextId = 1;

  const allRecipes = () => [...recipes.values()].map(copy);
  const emitRecipes = () => recipeSubs.forEach((cb) => cb(allRecipes()));
  const emitWeek = (weekId) => (weekSubs.get(weekId) || []).forEach((cb) => cb(weeks.has(weekId) ? copy(weeks.get(weekId)) : null));
  const authState = () => (signedIn ? { status: 'signedIn', user } : { status: 'signedOut', user: null });
  const emitAuth = () => authSubs.forEach((cb) => cb(authState()));

  return {
    mode: 'demo',

    onAuth(cb) {
      authSubs.add(cb);
      cb(authState());
      return () => authSubs.delete(cb);
    },
    async signIn() { signedIn = true; emitAuth(); },
    async signOut() { signedIn = false; emitAuth(); },

    subscribeRecipes(cb) {
      recipeSubs.add(cb);
      queueMicrotask(() => { if (recipeSubs.has(cb)) cb(allRecipes()); });
      return () => recipeSubs.delete(cb);
    },

    async saveRecipe(recipe) {
      const { id, ...fields } = copy(recipe);
      delete fields.createdAt;
      delete fields.updatedAt;
      if (!id) {
        const newId = 'demo-new-' + nextId++;
        recipes.set(newId, { origin: 'app', legacy: null, ...fields, id: newId, createdAt: new Date(), updatedAt: new Date() });
        emitRecipes();
        return newId;
      }
      if (!recipes.has(id)) throw new Error('That recipe no longer exists.');
      delete fields.origin;
      delete fields.legacy;
      recipes.set(id, { ...recipes.get(id), ...fields, id, updatedAt: new Date() });
      emitRecipes();
      return id;
    },

    async deleteRecipe(id) {
      recipes.delete(id);
      photos.delete(id);
      emitRecipes();
    },

    async getPhoto(id) {
      return photos.has(id) ? copy(photos.get(id)) : null;
    },

    async savePhoto(id, photo) {
      if (!recipes.has(id)) throw new Error('That recipe no longer exists.');
      const meta = photoSummary(photo);
      photos.set(id, { data: photo.data, type: photo.type, w: photo.w, h: photo.h });
      recipes.set(id, { ...recipes.get(id), photo: meta, updatedAt: new Date() });
      emitRecipes();
      return copy(meta);
    },

    async deletePhoto(id) {
      if (!recipes.has(id)) throw new Error('That recipe no longer exists.');
      photos.delete(id);
      recipes.set(id, { ...recipes.get(id), photo: null, updatedAt: new Date() });
      emitRecipes();
    },

    subscribeWeek(weekId, cb) {
      if (!weekSubs.has(weekId)) weekSubs.set(weekId, new Set());
      const subs = weekSubs.get(weekId);
      subs.add(cb);
      queueMicrotask(() => { if (subs.has(cb)) cb(weeks.has(weekId) ? copy(weeks.get(weekId)) : null); });
      return () => subs.delete(cb);
    },

    async saveWeek(weekId, data) {
      const { updatedAt, ...fields } = copy(data);
      weeks.set(weekId, { ...fields, updatedAt: new Date() });
      emitWeek(weekId);
    },

    async latestWeekBefore(weekId) {
      const earlier = [...weeks.keys()].filter((id) => id < weekId).sort();
      return earlier.length ? copy(weeks.get(earlier[earlier.length - 1])) : null;
    },

    onError() {
      return () => {};
    },
  };
}
