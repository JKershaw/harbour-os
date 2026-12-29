// Built from canon/harbour-os/runtime.md. The runtime's `files` say nothing of links and of the "may be
// run" marks. A .zip needs both, so this small program looks at them, and puts them back, from inside.

import { SYSTEM, HOME, wrong } from './paths.js';

const FOLDER = `${SYSTEM}/files`;
let turn = Promise.resolve(); // one at a time: they share a folder
const PROGRAM = String.raw`const fs = require('fs');
const [,, job, start] = process.argv;
const home = process.env.HOME, here = home + '/.harbour-os/files/';
if (job === 'list') {
  const out = [], first = decodeURIComponent(start);
  const walk = (folder, at) => {
    for (const name of fs.readdirSync(folder)) {
      const path = folder + '/' + name, label = at + name;
      if (path === home + '/.harbour-os') continue;
      let s; try { s = fs.lstatSync(path); } catch { continue; }
      const time = Math.round(s.mtimeMs) || 0, changed = Math.round(s.ctimeMs) || 0;
      if (s.isSymbolicLink()) out.push({ name: label, link: fs.readlinkSync(path), time, changed });
      else if (s.isDirectory()) { out.push({ name: label, folder: true, time, changed }); walk(path, label + '/'); }
      else if (s.isFile()) out.push({ name: label, size: s.size, run: !!(s.mode & 0o111), time, changed });
    }
  };
  walk(first, '');
  fs.writeFileSync(here + 'out.json', JSON.stringify(out));
} else {
  const { links, run } = JSON.parse(fs.readFileSync(here + 'in.json', 'utf8'));
  const bad = [];
  for (const path of run) try { fs.chmodSync(home + '/' + path, 0o755); } catch (e) { bad.push(path + ': ' + e.message); }
  for (const [path, to] of links) try {
    fs.mkdirSync((home + '/' + path).replace(/\/[^/]*$/, ''), { recursive: true });
    fs.symlinkSync(to, home + '/' + path);
  } catch (e) { bad.push(path + ': ' + e.message); }
  fs.writeFileSync(here + 'out.json', JSON.stringify(bad));
}
`;

function run(os, disk, args, input, within) {
  const done = turn.then(() => (within ? limited((signal) => go(os, disk, args, input, signal), within) : go(os, disk, args, input)));
  turn = done.catch(() => {});
  return done;
}

/** Gives up after so many milliseconds, so that one that never answers doesn't hold up all that come after it. */
export function limited(fn, ms) {
  const stop = new AbortController();
  let timer;
  const late = new Promise((_, fail) => { timer = setTimeout(() => { stop.abort(); fail(wrong('failed', 'The files could not be gone through: no answer came.')); }, ms); });
  return Promise.race([fn(stop.signal), late]).finally(() => clearTimeout(timer));
}

async function go(os, disk, args, input, signal) {
  try {
    await disk.write(`${FOLDER}/inside.cjs`, new TextEncoder().encode(PROGRAM));
    if (input) await disk.write(`${FOLDER}/in.json`, new TextEncoder().encode(JSON.stringify(input)));
    let said = '';
    const program = await disk.guarded(os.runtime.run({ command: 'node', args: [`${FOLDER}/inside.cjs`, ...args], folder: HOME, env: {}, size: { cols: 200, rows: 50 } }));
    program.onOutput((text) => { said = (said + text).slice(-2000); });
    const force = () => { Promise.resolve(program.force()).catch(() => {}); };
    if (signal?.aborted) force(); else signal?.addEventListener('abort', force);
    const { code } = await disk.guarded(program.ended);
    if (code !== 0) throw wrong('failed', `The files could not be gone through (code ${code}). ${said.trim().split('\n').pop()}`);
    return JSON.parse(new TextDecoder().decode(await disk.read(`${FOLDER}/out.json`)));
  } finally {
    await disk.remove(FOLDER).catch(() => {});
  }
}

/** Everything under a folder, folders before what is in them: `{ name, size, run, link, folder, time }`. */
export const listAll = (os, disk, folder, within) => run(os, disk, ['list', encodeURIComponent(folder)], undefined, within);
/** Puts links and marks in place. Gives a list of what went wrong. */
export const place = (os, disk, links, runnable) => (links.length || runnable.length ? run(os, disk, ['place'], { links, run: runnable }) : []);
