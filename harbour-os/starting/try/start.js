// `node try/start.js`, from the folder of Starting: serves it on PORT, or 3000. It puts a `harbour-os` together out of
// the three files at the top (or those in `top/`, if there are none), this folder, the parts that stand next to it, and
// stand-ins for those that don't. Then it does there what
// starting.md says: `npm install && npm run build && node server.js`.
// The runtime's engine is the one that NODE_IN_A_TAB names, or else the one that Runtime fetches. Where that can't be had,
// or Runtime isn't here, it is a stand-in, which runs nothing.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { engineStandIn, layOut } from './assemble.js';

const into = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-start-'));
const { standIns } = layOut(into);
console.log(`Put together in ${into}. Stand-ins: ${standIns.join(', ') || 'none'}.`);

const env = { ...process.env };
function fetched() {
  if (!fs.existsSync(path.join(into, 'runtime', 'bring.js'))) return false;
  const run = spawnSync(process.execPath, ['runtime/bring.js'], { cwd: into, env, encoding: 'utf8', stdio: ['inherit', 'inherit', 'pipe'] });
  // Only the line that says why, and not where in the code it was.
  if (run.status !== 0) console.log(run.stderr.split('\n').find((line) => /Error|error/.test(line) && !/^\s+at |captureStackTrace/.test(line))?.trim() ?? 'It couldn’t be fetched or built.');
  return run.status === 0;
}
if (!env.NODE_IN_A_TAB && !fetched()) {
  env.NODE_IN_A_TAB = engineStandIn(into);
  console.log('\nNode in a tab can’t be had here, so its engine is a stand-in: nothing really runs in a terminal.\n');
}
const npm = (...args) => execFileSync('npm', args, { cwd: into, env, stdio: 'inherit' });
npm('install', '--no-audit', '--no-fund');
npm('run', 'build');
const server = spawn(process.execPath, ['server.js'], { cwd: into, env, stdio: 'inherit' });
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
