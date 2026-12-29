// Built from canon/harbour-os/apps.md, "What an app has left outside its folder": which files in the home folder are an
// app's data although they don't lie in its own folder. Everything that counts an app's room or deletes it asks here.

import { folderOf, readJson, inFolder } from './folder.js';
import { HOME, readSource } from './source.js';

const SHARED = ['.local/share', '.local/state', '.config', '.cache'];
/** These belong to the system or to everybody, whatever an app is called. */
const NOBODYS = new Set(['.config', '.cache', '.local', '.npm', '.npm-global', '.npmrc', '.git', '.gitconfig', '.ssh', '.jshrc', '.bashrc', '.profile', '.harbour-os', '.harbour-bin', '.node_repl_history']);

const plain = (name) => String(name ?? '').replace(/^@[^/]+\//, '').trim().toLowerCase();

/** What an app is called: its name, its package and its commands. */
export function namesOf(app, pkg) {
  const { bin } = pkg ?? {};
  let source = null;
  try { source = app.source === 'built-in' ? null : readSource(app.source); } catch { /* one from an older version */ }
  const called = [
    app.id, plain(app.name), plain(app.name).replace(/\s+/g, '-'), plain(app.name).replace(/\s+/g, ''), plain(pkg?.name),
    source && source.kind !== 'file' ? plain(source.name.split('/').at(-1)) : '',
    ...(bin && typeof bin === 'object' ? Object.keys(bin).map(plain) : []),
  ];
  return new Set(called.filter((name) => /^[a-z0-9][\w .-]*$/.test(name)));
}

/** Whether a file or folder is called like that: `NAME`, or `NAME.json` and the like. */
export const isCalled = (file, name) => { const low = file.toLowerCase(); return low === name || low.startsWith(`${name}.`); };

async function namesIn(os, app) {
  const folder = folderOf(app.id);
  const own = await readJson(os, `${folder}/package.json`);
  // One from npm lies in a small folder of ours, as its only package.
  const [inside] = Object.keys(own?.dependencies ?? {});
  const pkg = app.start?.args?.some((arg) => String(arg).startsWith(`${folder}/node_modules/${inside}/`)) ? await readJson(os, `${folder}/node_modules/${inside}/package.json`) : own;
  return namesOf(app, pkg);
}

/** @returns {Promise<string[]>} full paths. What two apps could claim is nobody's, and stays. */
export async function placesOf(os, app) {
  const [mine, ...others] = await Promise.all([app, ...os.records.all('apps').filter(({ id }) => id !== app.id)].map((one) => namesIn(os, one)));
  const names = [...mine].filter((name) => !others.some((theirs) => theirs.has(name)));
  const found = (await inFolder(os, HOME)).map(({ name }) => name)
    .filter((file) => file.startsWith('.') && !NOBODYS.has(file) && names.some((name) => isCalled(file.slice(1), name))).map((file) => `${HOME}/${file}`);
  for (const folder of SHARED) {
    for (const { name: file } of await inFolder(os, `${HOME}/${folder}`)) if (names.some((name) => isCalled(file, name))) found.push(`${HOME}/${folder}/${file}`);
  }
  return found;
}
