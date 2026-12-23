/* Stand-in for the Firebase Auth SDK. The signed-in user and the outcome of the next
   sign-in attempt come from the shared state that the test set up. */

const state = () => globalThis.__firebase;

function tellListeners() {
  const user = state().user;
  for (const next of [...state().authListeners]) queueMicrotask(() => next(user));
}

export function getAuth(app) {
  return { app };
}

export function onAuthStateChanged(auth, next) {
  state().authListeners.add(next);
  queueMicrotask(() => { if (state().authListeners.has(next)) next(state().user); });
  return () => state().authListeners.delete(next);
}

export class GoogleAuthProvider {
  setCustomParameters(params) {
    state().providerParams = params;
  }
}

export async function signInWithPopup() {
  const outcome = state().nextSignIn;
  state().signInAttempts += 1;
  if (!outcome || outcome.error) {
    const err = new Error('sign-in failed');
    err.code = outcome ? outcome.error : 'auth/internal-error';
    throw err;
  }
  state().user = outcome.user;
  tellListeners();
  return { user: outcome.user };
}

export async function signOut() {
  state().user = null;
  tellListeners();
}
