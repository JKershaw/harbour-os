// Built from canon/harbour-os/apps.md, "Built in", and parts.md, `setUp()`:
// puts Terminal, Hello, Sheep and Notes in, and makes every record agree with its folder. All but Terminal can be uninstalled, and
// then stay away until somebody wants them back. Doom is ours too, but is only there once somebody has pressed Install.

import { aboutApp } from './facts.js';
import { problem } from './errors.js';
import { factsIn, factsText, folderOf, forget, inFolder, keep, keptFor, readJson, readText, writeRecord } from './folder.js';
import { hello, terminal } from './hello.js';
import { BUILT_IN } from './install.js';
import { entryFor } from './list.js';
import { APPS, HOME, readSource } from './source.js';
import { findStart } from './start.js';
import { work } from './work.js';

const encoder = new TextEncoder();
const bytes = (data) => (typeof data === 'string' ? encoder.encode(data) : data);

/** Sheep and Notes are made elsewhere and served by the desktop's own server, each with a list of its files. */
const SERVED = { sheep: 'Sheep', notes: 'Notes' };
async function served(id) {
  const base = new URL(`/${id}-app/`, location.href);
  const get = async (path) => {
    const answer = await fetch(new URL(path, base), { signal: AbortSignal.timeout(15_000) });
    if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
    return answer;
  };
  const listed = await (await get('files.json')).json();
  const paths = (Array.isArray(listed) ? listed : listed.files).map((path) => path.replace(/^(\.?\/)+/, '')).filter((path) => path && path !== 'files.json' && !path.split('/').includes('..'));
  const all = await Promise.all(paths.map(async (path) => [path, new Uint8Array(await (await get(path.split('/').map(encodeURIComponent).join('/'))).arrayBuffer())]));
  if (!paths.includes('package.json')) throw new Error('it has no package.json');
  return Object.fromEntries(all);
}

async function printOf(files) {
  const parts = Object.keys(files).sort().flatMap((path) => [encoder.encode(`${path}\n`), bytes(files[path])]);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer()));
  return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Those that were uninstalled, by id. */
const GONE = 'gone-apps';
export const goneApps = (os) => os.records.value(GONE) ?? [];
export const noteGone = (os, id, yes) => {
  if (goneApps(os).includes(id) !== yes) os.records.setValue(GONE, yes ? [...goneApps(os), id] : goneApps(os).filter((one) => one !== id));
};

/** Writes a built-in app into its folder, if ours has changed. What the person changed or deleted in it stays so until then. */
async function putIn(os, id, files) {
  const { runtime } = os;
  const home = folderOf(id);
  const made = await printOf(files);
  const facts = await factsIn(os, id);
  const before = ((await readText(os, `${home}/.harbour-app/code.txt`)) ?? '').split('\n').filter(Boolean);
  if (facts?.made === made) return;
  for (const [path, data] of Object.entries(files)) await runtime.files.write(`${home}/${path}`, bytes(data));
  for (const path of before) if (!(path in files) && !path.startsWith('.harbour-app/')) await runtime.files.remove(`${home}/${path}`).catch(() => {});
  const pkg = JSON.parse(new TextDecoder().decode(bytes(files['package.json'])));
  const about = aboutApp(pkg, id);
  const start = id === 'terminal'
    ? { command: 'shell', args: [], folder: HOME }
    : await findStart({ files: runtime.files, root: home, home, base: '', pkg, kind: 'file', called: about.name });
  await runtime.files.write(`${home}/.harbour-app/code.txt`, bytes(`${[...Object.keys(files), '.harbour-app/app.json', '.harbour-app/code.txt'].join('\n')}\n`));
  await runtime.files.write(`${home}/.harbour-app/app.json`, bytes(factsText({
    form: 1, id, ...about, icon: about.icon && about.icon in files ? `${home}/${about.icon}` : null, version: pkg.version, source: 'built-in', start, made,
  })));
}

/** What Doom's folder is made of, as this Harbour OS carries it, and the mark by which a newer one is told. */
export async function doomFiles() {
  const files = await served('doom');
  return { files, print: await printOf(files) };
}

/** @returns {Promise<{ newerDoom: boolean }>} whether this Harbour OS carries another Doom than the one that is installed */
export async function setUp(os) {
  const { records } = os;
  const names = (await inFolder(os, APPS)).map((one) => one.name);
  if (names.some((name) => /^\.(installing-|old-|dropped$)/.test(name))) await work(os, { kind: 'tidy', apps: APPS });

  // One that was here and whose folder has gone was deleted, in a terminal perhaps. It doesn't come back by itself.
  // Without any files at all, nothing was saved before the runtime was restarted, and nobody deleted anything.
  if (names.includes('terminal')) for (const id of LEAVE) if (records.get('apps', id) && !names.includes(id)) noteGone(os, id, true);
  const gone = goneApps(os);
  // Somebody may have had an app or a folder of that name before ours came. Theirs stays, and ours doesn't come.
  const theirs = new Set();
  for (const id of LEAVE) if (names.includes(id) && await isTheirs(os, id)) theirs.add(id);
  await Promise.all([
    putIn(os, 'terminal', terminal),
    gone.includes('hello') || theirs.has('hello') || putIn(os, 'hello', hello),
    ...Object.entries(SERVED).map(async ([id, name]) => {
      if (gone.includes(id) || theirs.has(id)) return;
      try {
        await putIn(os, id, await served(id));
      } catch (error) {
        // A game mustn't keep the desktop from starting. If it was here before, it still is.
        records.log({ type: 'install', text: `Couldn’t put ${name} in: ${error.message}`, from: { by: 'script', name: 'Harbour OS' } });
      }
    }),
  ]);

  const ids = (await inFolder(os, APPS)).filter((one) => one.folder && !one.name.startsWith('.')).map((one) => one.name);
  // The built-in ones come first in every list.
  ids.sort((a, b) => (BUILT_IN.indexOf(a) + 1 || 9) - (BUILT_IN.indexOf(b) + 1 || 9) || a.localeCompare(b));
  const all = await Promise.all(ids.map(async (id) => [id, await factsIn(os, id)]));
  const here = new Set();
  for (const [id, facts] of all) {
    if (!facts || (facts.source === 'built-in') !== (BUILT_IN.includes(id) && !theirs.has(id)) || !valid(facts.source)) continue;
    if (gone.includes(id) && !theirs.has(id)) continue;
    here.add(id);
    writeRecord(os, id, asOnOurList(facts));
    // Its sign-in was once taken for a page, and then it was said to be late with one.
    if (facts.source !== 'built-in' && entryFor(readSource(facts.source))?.pageless && records.get('apps', id).serves) records.change('apps', id, { serves: false });
  }
  for (const app of records.all('apps')) {
    if (here.has(app.id)) continue;
    // Its files have gone, so it can't start. Its settings wait in case it is installed again.
    if (app.source && app.source !== 'built-in' && valid(app.source)) keep(os, app);
    records.remove('apps', app.id);
  }

  let newerDoom = false;
  if (records.get('apps', 'doom')?.source === 'built-in') {
    try {
      newerDoom = (await doomFiles()).print !== (await factsIn(os, 'doom'))?.made;
    } catch (error) {
      records.log({ type: 'install', text: `Couldn’t update Doom: ${error.message}`, from: { by: 'script', name: 'Harbour OS' } });
    }
  }
  return { newerDoom };
}

/** The built-in ones that somebody may uninstall. */
export const LEAVE = ['sheep', 'notes', 'hello', 'doom'];

export async function isTheirs(os, id) {
  const facts = await factsIn(os, id);
  if (facts) return facts.source !== 'built-in';
  const pkg = await readJson(os, `${folderOf(id)}/package.json`);
  return Boolean(pkg && pkg.name !== id);
}

/** Puts one back that was uninstalled, with the settings that were kept. */
export async function putBack(os, id) {
  if (!LEAVE.includes(id)) throw problem('not_found', `Nothing called “${id}” came with Harbour OS. There are: ${LEAVE.join(', ')}.`);
  if (os.records.get('apps', id)) return;
  if (await isTheirs(os, id)) throw problem('failed', `There is another folder called ${id} in ${APPS}. Rename it first.`);
  try {
    await putIn(os, id, id === 'hello' ? hello : await served(id));
  } catch (error) {
    throw problem('failed', `It couldn’t be fetched from the server of this page: ${error.message}. Try again in a moment.`);
  }
  const kept = keptFor(os, id);
  writeRecord(os, id, await factsIn(os, id), { settings: kept?.settings ?? {}, extraArgs: kept?.extraArgs ?? [] });
  if (kept) forget(os, id);
  noteGone(os, id, false);
}

/** What our own list says about an app can change without a new version of it, such as whether it needs a key. */
function asOnOurList(facts) {
  const entry = facts.source === 'built-in' ? null : entryFor(readSource(facts.source));
  if (!entry) return facts;
  const { name, about, sites, wants } = aboutApp({}, facts.name, entry);
  return { ...facts, name, about, ...(entry.sites && { sites }), ...(entry.settings && { wants }), ...(entry.given && { start: { ...facts.start, env: { ...entry.given } } }) };
}

function valid(source) {
  try {
    return source === 'built-in' || Boolean(readSource(source));
  } catch {
    return false;
  }
}
