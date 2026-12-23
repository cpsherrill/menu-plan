/* Runs the security rules tests inside the Firestore emulator.
   The emulator is a Java program. Without Java this prints one line and stops:
   as a failure for `npm run test:rules`, as a skip when called with --skip-without-java. */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const skipWithoutJava = process.argv.includes('--skip-without-java');

/* On macOS /usr/bin/java exists even with no runtime installed, so ask it to run. */
function hasJava() {
  const result = spawnSync('java', ['-version'], { stdio: 'ignore' });
  return !result.error && result.status === 0;
}

if (!hasJava()) {
  if (skipWithoutJava) {
    console.log('Rules tests skipped: the Firestore emulator needs Java and none was found. CI runs them.');
    process.exit(0);
  }
  console.error('Rules tests need Java 25 or newer for the Firestore emulator, and none was found. Install a JDK, or let CI run them.');
  process.exit(1);
}

/* A demo- project id keeps the emulator offline: it never contacts a real project. */
const bin = process.platform === 'win32' ? 'firebase.cmd' : 'firebase';
const result = spawnSync(
  fileURLToPath(new URL('../../node_modules/.bin/' + bin, import.meta.url)),
  ['emulators:exec', '--only', 'firestore', '--project', 'demo-menu-plan', 'node --test --test-force-exit "tests/rules/*.test.js"'],
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' },
);
if (result.error) {
  console.error('Could not start the Firebase emulator: ' + result.error.message);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
