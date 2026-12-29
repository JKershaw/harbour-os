// Built from canon/harbour-os/files/copies.md ("Bringing one back"). A copy of only one's own work leaves out
// the code of apps that can be fetched again. This says which code that is, and fetches it. An app from npm
// is all packages, so those are fetched as any others are.

import { wrong } from './paths.js';
import { listAll } from './inside.js';
import { stopped } from './fetched.js';

const APPS = '/home/me/apps';
/** Harbour OS puts these in itself at every start. */
const OURS = ['terminal', 'hello', 'sheep', 'notes'];

/** Where an app's code can be had again, or null for one that was dropped in from a file or a folder, or made here. */
export function sourceOf(app) {
  const from = String(app?.source ?? '');
  if (from === 'built-in') return OURS.includes(app.id) ? 'ours' : app.id === 'doom' ? 'doom' : null;
  if (/^npm:/.test(from)) return 'npm';
  if (/^github:[\w-]+\/[\w.-]+(#[\w./-]+)?$/.test(from)) return 'github';
  return /^https?:\/\/\S+\.tgz$/i.test(from) ? 'web' : null;
}

/** Whether a file of an app's code, as `code.txt` names it, is left out of the small copy. */
export function leftOut(source, path) {
  if (!source) return false;
  // Ours are written again at a start only if app.json doesn't say that they are here already.
  if (path.startsWith('.harbour-app/')) return source === 'ours' && path === '.harbour-app/app.json';
  // These say which versions of the packages there were.
  if (source !== 'ours' && source !== 'doom' && (path === 'package.json' || path === 'package-lock.json')) return false;
  return true;
}

/** Runs inside: puts in what is missing and leaves alone what is there, which is the app's data. */
const PUT = `const fs = require('fs'), path = require('path');
const [from, to] = process.argv.slice(1);
fs.cpSync(from, to, { recursive: true, force: false, errorOnExist: false, verbatimSymlinks: true, filter: (one) => path.basename(one) !== '.git' });
fs.rmSync(from, { recursive: true, force: true });`;
/** The file at an address, only if it is the very one: ends with 3 if it is another, or gone. */
const GET = `const [address, print] = process.argv.slice(1);
fetch(address).then(async (answer) => {
  if (answer.status === 404 || answer.status === 410) process.exit(3);
  if (!answer.ok) throw new Error(address + ' answered ' + answer.status);
  const bytes = Buffer.from(await answer.arrayBuffer());
  if (!require('crypto').createHash('sha256').update(bytes).digest('hex').startsWith(print)) process.exit(3);
  require('fs').writeFileSync('package.tgz', bytes);
}).catch((error) => { console.error(error.message); process.exit(1); });`;

export function createAgain(os, disk) {
  async function run(command, args, folder, signal) {
    if (signal?.aborted) throw stopped();
    let said = '';
    const program = await disk.guarded(os.runtime.run({ command, args, folder, env: {}, size: { cols: 100, rows: 30 } }));
    program.onOutput((text) => { said = (said + text).slice(-2000); });
    const stop = () => { Promise.resolve(program.force()).catch(() => {}); };
    signal?.addEventListener('abort', stop);
    if (signal?.aborted) stop();
    let code;
    try { ({ code } = await disk.guarded(program.ended)); } finally { signal?.removeEventListener('abort', stop); }
    if (signal?.aborted) throw stopped();
    return { code, said: said.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim().split('\n').slice(-3).join(' ') };
  }
  const must = async (command, args, folder, signal) => {
    const { code, said } = await run(command, args, folder, signal);
    if (code !== 0) throw wrong('failed', `It couldn't be fetched. ${said || `${command} ended with ${code}.`}`);
  };

  /** The version that was there can't be had any more: the newest is offered. */
  function gone(app) {
    const text = `The version of ${app.name} that you had (${app.version}) is gone, so it wasn't fetched.`;
    os.desktop?.notice?.({ text, button: 'Get the newest', press: () => os.controls.do('install', { source: app.source }, { by: 'person' }) });
    return wrong('failed', `${text} The notice offers the newest.`);
  }

  async function doom(folder, signal) {
    const get = async (path) => {
      if (signal?.aborted) throw stopped();
      const answer = await fetch(`/doom-app/${path}`, { signal }).catch((error) => { throw signal?.aborted ? stopped() : error; });
      if (!answer.ok) throw wrong('failed', `It couldn't be fetched: the server of this page answered ${answer.status}.`);
      return new Uint8Array(await answer.arrayBuffer());
    };
    const listed = JSON.parse(new TextDecoder().decode(await get('files.json')));
    for (const path of Array.isArray(listed) ? listed : listed.files) {
      if (path !== 'files.json' && !path.split('/').includes('..')) await disk.write(`${folder}/${path}`, await get(path));
    }
  }

  const names = async (folder) => new Set((await listAll(os, disk, folder)).map((one) => one.name));

  /** Takes away what a fetch that was stopped has put in: code, never anything that was there before. */
  async function undo(folder, source, before) {
    const list = await disk.read(`${folder}/.harbour-app/code.txt`).then((bytes) => new TextDecoder().decode(bytes), () => '');
    const code = list.split('\n').filter((path) => path && !path.split('/').includes('..') && leftOut(source, path));
    for (const path of ['node_modules', ...code.filter((one) => !one.startsWith('node_modules/'))]) {
      if (!before.has(path)) await disk.remove(`${folder}/${path}`).catch(() => {});
    }
    // And the folders that are empty now and weren't there, the deepest first.
    const added = [...await names(folder)].filter((path) => !before.has(path)).sort((a, b) => b.length - a.length);
    for (const path of added) {
      const inside = await disk.list(`${folder}/${path}`).catch(() => null);
      if (inside && !inside.length) await disk.remove(`${folder}/${path}`).catch(() => {});
    }
  }

  /**
   * @param {{ app: string, folder: string, code: string }} one
   * @param {(folder: string, onStage: Function, signal?: AbortSignal) => Promise<void>} packages
   * @param {AbortSignal} [signal]
   */
  async function fetchCode(one, onStage, packages, signal) {
    const app = os.records.get('apps', one.app);
    if (!app) return;
    const folder = `${APPS}/${app.id}`;
    const source = sourceOf(app);
    onStage?.(`Fetching ${app.name} again`);
    const before = await names(folder).catch(() => new Set());
    const beside = `/tmp/harbour-refetch-${app.id}`;
    try {
      await put(app, folder, source, String(one.code).split('+').at(-1), beside, onStage, packages, signal);
    } catch (error) {
      if (!signal?.aborted) throw error;
      await disk.remove(beside).catch(() => {});
      await undo(folder, source, before);
      throw stopped();
    }
  }

  async function put(app, folder, source, mark, beside, onStage, packages, signal) {
    if (source === 'github') {
      const [, project] = /^github:([^#]+)/.exec(app.source);
      await disk.remove(beside).catch(() => {});
      await must('git', ['clone', '--quiet', `https://github.com/${project}`, beside], '/home/me', signal);
      if ((await run('git', ['checkout', '--quiet', mark], beside, signal)).code !== 0) throw gone(app);
      await must('node', ['-e', PUT, beside, folder], '/home/me', signal);
    } else if (source === 'web') {
      const { code, said } = await run('node', ['-e', GET, app.source, mark], folder, signal);
      if (code === 3) throw gone(app);
      if (code !== 0) throw wrong('failed', `It couldn't be fetched. ${said}`);
    } else if (source === 'doom') await doom(folder, signal);
    else return;

    const pkg = await disk.read(`${folder}/package.json`).then((bytes) => JSON.parse(new TextDecoder().decode(bytes))).catch(() => null);
    if (!pkg) return;
    if (['dependencies', 'devDependencies', 'optionalDependencies'].some((kind) => Object.keys(pkg[kind] ?? {}).length)) await packages(`${folder}/node_modules`, onStage, signal);
    // What was built when it was installed is built again.
    if (pkg.main === 'harbour-serve.mjs' && pkg.dependencies?.['esbuild-wasm']) await must('node', [pkg.main, '--build'], folder, signal);
    else if (pkg.scripts?.build) {
      const wanted = (app.start?.args ?? []).filter((word) => /^[^-].*\.[cm]?js$/.test(word)).map((word) => (word.startsWith('/') ? word : `${app.start.folder ?? folder}/${word}`));
      for (const path of wanted) if (!await disk.kind(path)) { await must('npm', ['run', 'build'], folder, signal); break; }
    }
  }

  return { fetch: fetchCode };
}
