// Built from canon/harbour-os/files.md ("When there isn't room for everything"). Which folders hold what
// can be fetched again, how large they are, and how to fetch them.

import { HOME, SYSTEM, folderOf, isIn, join, short, wrong } from './paths.js';

export const STORE = `${HOME}/.npm/_cacache`;
const DEEPEST = 24; // a link to a folder above would otherwise go on for ever

/** What a fetch that was aborted fails with. */
export const stopped = () => wrong('ended', 'Fetching its packages was stopped.');

export function createFetched(os, disk) {
  /** Every folder `node_modules` with a `package.json` beside it, and npm's own store. */
  async function find() {
    const found = [];
    let level = [HOME];
    for (let depth = 0; level.length && depth < DEEPEST; depth++) {
      const next = [];
      for (let i = 0; i < level.length; i += 32) {
        await Promise.all(level.slice(i, i + 32).map(async (folder) => {
          const items = await disk.list(folder).catch(() => []);
          const project = items.some((one) => !one.folder && one.name === 'package.json');
          for (const one of items) {
            const path = join(folder, one.name);
            if (!one.folder || path === SYSTEM || one.name === '.git') continue;
            if (path === STORE || (project && one.name === 'node_modules')) found.push(path);
            else if (one.name !== 'node_modules') next.push(path);
          }
        }));
      }
      level = next;
    }
    return found.sort();
  }

  /** Whether it is still worth fetching: its project is there, and its packages aren't. */
  async function missing(folder, found) {
    if (found.includes(folder) || isIn(folder, STORE)) return false;
    return await disk.kind(join(folderOf(folder), 'package.json')) === 'file';
  }

  /** How many packages a lock file puts at the top of `node_modules`, and how many of them are there. */
  async function counter(project, folder) {
    let total = 0;
    try {
      const { packages } = JSON.parse(new TextDecoder().decode(await disk.read(join(project, 'package-lock.json'))));
      total = Object.keys(packages ?? {}).filter((key) => /^node_modules\/(@[^/]+\/)?[^/]+$/.test(key)).length;
    } catch { return null; }
    if (!total) return null;
    return async () => {
      const top = await disk.list(folder).catch(() => []);
      let there = 0;
      for (const one of top) {
        if (!one.folder || one.name.startsWith('.')) continue;
        there += one.name.startsWith('@') ? (await disk.list(join(folder, one.name)).catch(() => [])).length : 1;
      }
      return `${Math.min(there, total)} of ${total} packages`;
    };
  }

  /** The versions that the `package-lock.json` beside them names. When `signal` is aborted, nothing of them stays. */
  async function fetch(folder, onStage, signal) {
    const project = folderOf(folder);
    const locked = await disk.kind(join(project, 'package-lock.json')) === 'file';
    onStage?.('Fetching its packages again');
    const far = await counter(project, folder);
    let last = '';
    const watching = far && setInterval(async () => {
      const text = await far();
      if (watching && text !== last) { last = text; onStage?.(`Fetching its packages again: ${text}`); }
    }, 700);
    let said = '';
    let code;
    let stop;
    try {
      if (signal?.aborted) throw stopped();
      const program = await disk.guarded(os.runtime.run({ command: 'npm', args: [locked ? 'ci' : 'install', '--no-audit', '--no-fund'], folder: project, env: {}, size: { cols: 100, rows: 30 } }));
      program.onOutput((text) => { said = (said + text).slice(-2000); });
      stop = () => { Promise.resolve(program.force()).catch(() => {}); };
      signal?.addEventListener('abort', stop);
      if (signal?.aborted) stop(); // while it was being started
      ({ code } = await disk.guarded(program.ended));
    } catch (error) { code = error.message; } finally { clearInterval(watching); signal?.removeEventListener('abort', stop); }
    if (code === 0) return;
    await disk.remove(folder).catch(() => {}); // half of the packages is worse than none
    if (signal?.aborted) throw stopped();
    const why = said.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim().split('\n').map((line) => line.trim()).filter(Boolean).slice(-3).join(' ');
    throw wrong('failed', `The packages of ${short(project)} couldn't be fetched. ${why || `npm ended with ${code}.`}`);
  }

  return { find, missing, fetch };
}
