/* Stand-in for the Firebase app SDK, loaded by the browser tests in place of the real one. */

export function initializeApp(config) {
  globalThis.__firebase.config = config;
  return { name: '[fake]', options: config };
}
