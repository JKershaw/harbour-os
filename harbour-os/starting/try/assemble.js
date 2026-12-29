// Puts a `harbour-os` together in a folder of its own: the top files, as they lie in `top/`, Starting, the parts that stand next to it, and
// stand-ins for those that don't. `node try/assemble.js [FOLDER]` builds it too and prints the folder. That one is what the
// browser test uses: of the parts, only Commands and Runtime are real there.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const starting = path.resolve(here, '..');
const above = path.dirname(starting);
const TOP = ['build.js', 'server.js', 'package.json'];
const PARTS = ['records', 'controls', 'permissions', 'desktop', 'runtime', 'programs', 'files', 'apps', 'stack', 'sheep', 'doom', 'notes', 'settings', 'assistant', 'outside', 'commands'];

/** The pretend engine of Node in a tab, in the put-together folder's copy of Starting. */
export const engineStandIn = (into) => path.join(into, 'starting', 'try', 'parts', 'runtime', 'stand-ins', 'engine');

/** `wanted` are the parts to take as they are, if they stand next to it. */
export function layOut(into, wanted = PARTS) {
  fs.mkdirSync(into, { recursive: true });
  // The ones above, if they are there, and else those that are kept with Starting.
  for (const name of TOP) fs.copyFileSync([path.join(above, name), path.join(starting, 'top', name)].find((file) => fs.existsSync(file)), path.join(into, name));
  const without = (file) => path.basename(file) !== 'node_modules';
  fs.cpSync(starting, path.join(into, 'starting'), { recursive: true, filter: without });
  const standIns = [];
  for (const part of PARTS) {
    const real = wanted.includes(part) && [path.join(above, part), path.join(above, 'parts', part)].find((folder) => fs.existsSync(folder));
    if (!real) standIns.push(part);
    fs.cpSync(real || path.join(here, 'parts', part), path.join(into, part), { recursive: true, filter: without });
  }
  return { into, standIns };
}

export function assemble(into = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-try-'))) {
  layOut(into, ['commands', 'runtime']);
  const env = { ...process.env };
  // The real engine if Runtime has fetched it, as after `npm run build`, and else a stand-in
  if (!fs.existsSync(path.join(into, 'runtime', 'node-in-a-tab'))) env.NODE_IN_A_TAB ??= engineStandIn(into);
  if (fs.existsSync(path.join(above, 'node_modules'))) fs.symlinkSync(path.join(above, 'node_modules'), path.join(into, 'node_modules'));
  if (!fs.existsSync(path.join(into, 'node_modules'))) {
    const installed = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: into, env, encoding: 'utf8' });
    if (installed.status !== 0) throw new Error(installed.stdout + installed.stderr);
  }
  const built = spawnSync(process.execPath, ['build.js'], { cwd: into, env, encoding: 'utf8' });
  if (built.status !== 0) throw new Error(built.stdout + built.stderr);
  return into;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(assemble(process.argv[2]));
