/* Syntax-checks every JavaScript file the browser will load, with `node --check`.
   The app has no build step, so this is the only thing standing between a typo and a blank page. */

import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const root = fileURLToPath(new URL('../..', import.meta.url));
const publicDir = join(root, 'public');

const files = readdirSync(publicDir, { recursive: true })
  .map(String)
  .filter((name) => name.endsWith('.js'))
  /* The real deployment config is not part of this repository and is never read by the tests. */
  .filter((name) => name !== 'firebase-config.js')
  .sort()
  .map((name) => join(publicDir, name));

if (!files.length) {
  console.error('check-syntax: no JavaScript files found in public/');
  process.exit(1);
}

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  const name = relative(root, file);
  if (result.status === 0) {
    console.log('ok    ' + name);
  } else {
    failed += 1;
    console.error('FAIL  ' + name + '\n' + (result.stderr || '').trim());
  }
}

if (failed) {
  console.error(`check-syntax: ${failed} of ${files.length} files have syntax errors`);
  process.exit(1);
}
console.log(`check-syntax: ${files.length} files parse`);
