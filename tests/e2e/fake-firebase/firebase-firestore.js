/* Stand-in for the Firestore SDK: documents in memory, live listeners, and the same
   access rule as firestore.rules (a verified address on the config/access list).
   How writes behave ("ok", "fail", "hang", "late-fail") is set by the test. */

const state = () => globalThis.__firebase;

function denied() {
  const err = new Error('Missing or insufficient permissions.');
  err.code = 'permission-denied';
  return err;
}
function unavailable() {
  const err = new Error('The service is unavailable.');
  err.code = 'unavailable';
  return err;
}

/* firestore.rules, in miniature. */
function allowed(path) {
  const s = state();
  const u = s.user;
  const access = s.docs['config/access'];
  const onList = !!u && u.emailVerified !== false && !!access && Array.isArray(access.emails)
    && access.emails.includes(String(u.email || '').toLowerCase());
  if (!onList) return { read: false, write: false };
  const top = path.split('/')[0];
  if (top === 'config') return { read: true, write: false };
  if (top === 'recipes' || top === 'weeks' || top === 'photos') return { read: true, write: true };
  return { read: false, write: false };
}

const copy = (value) => JSON.parse(JSON.stringify(value));
const snapshotOf = (path) => {
  const data = state().docs[path];
  return { id: path.split('/').pop(), exists: () => data !== undefined, data: () => (data === undefined ? undefined : copy(data)) };
};
const docsIn = (collectionPath) => Object.keys(state().docs)
  .filter((path) => path.startsWith(collectionPath + '/') && !path.slice(collectionPath.length + 1).includes('/'))
  .sort()
  .map(snapshotOf);

function notify(path) {
  for (const listener of [...state().listeners]) {
    if (listener.ref.type === 'doc' && listener.ref.path === path) queueMicrotask(() => listener.active && listener.next(snapshotOf(path)));
    if (listener.ref.type === 'collection' && path.startsWith(listener.ref.path + '/')) {
      queueMicrotask(() => listener.active && listener.next({ docs: docsIn(listener.ref.path) }));
    }
  }
}

/* ---------- setup ---------- */

export function initializeFirestore(app, settings) {
  state().firestoreSettings = settings;
  return { app };
}
export const getFirestore = (app) => ({ app });
export const persistentLocalCache = (settings) => ({ kind: 'persistent', ...settings });
export const persistentMultipleTabManager = () => ({ kind: 'multiple-tabs' });

/* ---------- references and queries ---------- */

export function collection(db, name) {
  return { type: 'collection', path: name };
}
export function doc(parent, ...segments) {
  if (parent && parent.type === 'collection') {
    const id = segments[0] || 'auto-' + (state().nextId += 1);
    return { type: 'doc', path: parent.path + '/' + id, id };
  }
  return { type: 'doc', path: segments.join('/'), id: segments[segments.length - 1] };
}
export const documentId = () => '__name__';
export const where = (field, op, value) => ({ field, op, value });
export const query = (col, ...filters) => ({ type: 'query', path: col.path, filters });
export const serverTimestamp = () => ({ __serverTimestamp: true });

/* ---------- reads ---------- */

export function onSnapshot(ref, next, error) {
  const listener = { ref, next, active: true };
  state().listeners.add(listener);
  state().log.push({ op: 'listen', path: ref.path });
  queueMicrotask(() => {
    if (!listener.active) return;
    const fail = state().readMode === 'fail' ? unavailable() : !allowed(ref.path).read ? denied() : null;
    if (fail) {
      listener.active = false;
      state().listeners.delete(listener);
      if (error) error(fail);
      return;
    }
    next(ref.type === 'doc' ? snapshotOf(ref.path) : { docs: docsIn(ref.path) });
  });
  return () => { listener.active = false; state().listeners.delete(listener); };
}

export async function getDoc(ref) {
  state().log.push({ op: 'get', path: ref.path });
  if (state().readMode === 'fail') throw unavailable();
  if (!allowed(ref.path).read) throw denied();
  return snapshotOf(ref.path);
}
export const getDocFromServer = getDoc;
export async function getDocFromCache(ref) {
  if (!state().cached.includes(ref.path)) throw unavailable();
  return snapshotOf(ref.path);
}

export async function getDocs(q) {
  state().log.push({ op: 'query', path: q.path, filters: q.filters || [] });
  if (!allowed(q.path).read) throw denied();
  const keep = (snap) => (q.filters || []).every(({ field, op, value }) => {
    if (field !== '__name__') throw new Error('the fake only filters on document ids');
    return op === '>=' ? snap.id >= value : op === '<' ? snap.id < value : false;
  });
  return { docs: docsIn(q.path).filter(keep) };
}

/* ---------- writes ---------- */

const stamped = (data) => JSON.parse(JSON.stringify(data, (key, value) => (value && value.__serverTimestamp ? '<server time>' : value)));

function write(op, ref, data, apply) {
  const s = state();
  for (const value of Object.values(data || {})) {
    if (value === undefined) return Promise.reject(new Error('Unsupported field value: undefined'));
  }
  s.log.push({ op, path: ref.path, ...(data ? { data: stamped(data) } : {}) });
  if (!allowed(ref.path).write) return Promise.reject(denied());
  if (s.writeMode === 'fail') return Promise.reject(unavailable());
  /* Like the real SDK with an offline cache: the change shows locally at once. */
  apply();
  notify(ref.path);
  if (s.writeMode === 'hang') return new Promise(() => {});
  if (s.writeMode === 'late-fail') return new Promise((resolve, reject) => { s.failLater.push(() => reject(unavailable())); });
  return Promise.resolve();
}

export function setDoc(ref, data) {
  return write('set', ref, data, () => { state().docs[ref.path] = stamped(data); });
}
export function updateDoc(ref, data) {
  if (state().docs[ref.path] === undefined) {
    const err = new Error('No document to update');
    err.code = 'not-found';
    state().log.push({ op: 'update', path: ref.path, data: stamped(data) });
    return Promise.reject(err);
  }
  return write('update', ref, data, () => { state().docs[ref.path] = { ...state().docs[ref.path], ...stamped(data) }; });
}
export function deleteDoc(ref) {
  return write('delete', ref, null, () => { delete state().docs[ref.path]; });
}

/* A batch: every write lands or none does. Each one is logged as the write it is. */
export function writeBatch() {
  const ops = [];
  const batch = {
    set(ref, data) { ops.push({ op: 'set', ref, data }); return batch; },
    update(ref, data) { ops.push({ op: 'update', ref, data }); return batch; },
    delete(ref) { ops.push({ op: 'delete', ref, data: null }); return batch; },
    commit() {
      const s = state();
      for (const { op, ref, data } of ops) {
        for (const value of Object.values(data || {})) {
          if (value === undefined) return Promise.reject(new Error('Unsupported field value: undefined'));
        }
        s.log.push({ op, path: ref.path, ...(data ? { data: stamped(data) } : {}) });
      }
      if (ops.some(({ ref }) => !allowed(ref.path).write)) return Promise.reject(denied());
      if (s.writeMode === 'fail') return Promise.reject(unavailable());
      const missing = ops.find(({ op, ref }) => op === 'update' && s.docs[ref.path] === undefined);
      if (missing) {
        const err = new Error('No document to update');
        err.code = 'not-found';
        return Promise.reject(err);
      }
      for (const { op, ref, data } of ops) {
        if (op === 'set') s.docs[ref.path] = stamped(data);
        else if (op === 'update') s.docs[ref.path] = { ...s.docs[ref.path], ...stamped(data) };
        else delete s.docs[ref.path];
      }
      for (const { ref } of ops) notify(ref.path);
      if (s.writeMode === 'hang') return new Promise(() => {});
      if (s.writeMode === 'late-fail') return new Promise((resolve, reject) => { s.failLater.push(() => reject(unavailable())); });
      return Promise.resolve();
    },
  };
  return batch;
}
