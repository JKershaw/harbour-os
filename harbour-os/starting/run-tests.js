// Built from canon/packs/plain-javascript.md and canon/parts.md, "For the build": runs the tests of every part.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { files } from './build-rules.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = process.argv.includes('--browser');
const ending = browser ? '.browser.js' : '.test.js';

const parts = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !['node_modules', 'dist', 'dist.new'].includes(e.name) && !e.name.startsWith('.'));
// A test folder is left out of the build, but not out of the tests.
const all = parts.flatMap((part) => [
  ...files(path.join(root, part.name), (name) => name.endsWith(ending)),
  ...['test', 'tests'].flatMap((folder) => files(path.join(root, part.name, folder), (name) => name.endsWith(ending))),
]);

// The tests run side by side, so a part's own libraries have to be there, whole, before the first of them starts.
for (const { name } of parts) {
  const cwd = path.join(root, name);
  if (!fs.existsSync(path.join(cwd, 'package-lock.json')) || fs.existsSync(path.join(cwd, 'node_modules/.package-lock.json'))) continue;
  const { status } = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (status !== 0) throw new Error(`the libraries of ${name} could not be installed: run npm ci in ${cwd}`);
}

const node = (args) => spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' }).status === 0;
let ok = true;
if (!all.length) console.log(`No ${ending} files`);
else if (!browser) ok = node(['--test', ...all]);
else {
  // One at a time: each starts a browser and a server.
  for (const file of all) {
    console.log(`\n== ${path.relative(root, file)}`);
    if (!node([file])) ok = false;
  }
}
process.exit(ok ? 0 : 1);
