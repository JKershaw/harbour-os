// Built from canon/harbour-os/apps.md, "Its commands work in Terminal", and commands/desktop.md, "At the start": one small
// Node file for each command of an app, in a folder that comes last in every program's PATH.

import { folderOf, inHome, readJson } from './folder.js';
import { work } from './work.js';

export const COMMANDS = '/home/me/.harbour-os/apps';
/** The workspace's value with the ids of the apps, the one installed first in front. */
const ORDER = 'installed-order';
const NAME = /^[A-Za-z0-9_][\w.+-]*$/;

/** Where the app's own package.json is: in our small package around one from npm or an address, or in the folder itself. */
async function packageOf(os, id) {
  const folder = folderOf(id);
  const own = await readJson(os, `${folder}/package.json`);
  const [inside] = Object.keys(own?.dependencies ?? {});
  if (!inside || !String(own.description).startsWith('Made by Harbour OS to hold ')) return { folder, pkg: own };
  return { folder: `${folder}/node_modules/${inside}`, pkg: await readJson(os, `${folder}/node_modules/${inside}/package.json`) };
}

/** @returns {Promise<[string, string][]>} the name of each command in its `bin`, with the file it starts */
async function binsOf(os, app) {
  const { folder, pkg } = await packageOf(os, app.id);
  const bin = typeof pkg?.bin === 'string' ? { [String(pkg.name ?? app.id).replace(/^@[^/]+\//, '')]: pkg.bin } : pkg?.bin;
  const found = [];
  for (const [name, path] of Object.entries(bin && typeof bin === 'object' ? bin : {})) {
    const rel = String(path).replace(/^(\.\/)+/, '');
    if (!NAME.test(name) || !rel || rel.startsWith('/') || rel.split('/').includes('..')) continue;
    if (await inHome(os, `${folder}/${rel}`)) found.push([name, `${folder}/${rel}`]);
  }
  return found;
}

const plain = (values) => Object.fromEntries(Object.entries(values ?? {}).filter(([, value]) => typeof value !== 'object').map(([name, value]) => [name, String(value)]));

export function createCommands(os) {
  /** @type {{ name: string, app: string, others: string[] }[]} */
  let known = [];
  const listeners = new Set();
  let last = Promise.resolve();
  let written = null;
  let asked = false;
  let watching = false;

  async function write() {
    const apps = os.records.all('apps');
    const before = os.records.value(ORDER) ?? [];
    // New ones go to the end, so that the one installed first stays in front.
    const order = [...before.filter((id) => apps.some((app) => app.id === id)), ...apps.map((app) => app.id).filter((id) => !before.includes(id))];
    if (JSON.stringify(order) !== JSON.stringify(before)) os.records.setValue(ORDER, order);

    const byName = new Map();
    for (const id of order) {
      const app = os.records.get('apps', id);
      if (!app || id === 'terminal') continue;
      for (const [name, file] of await binsOf(os, app)) byName.set(name, [...(byName.get(name) ?? []), { app, file }]);
    }
    const files = [];
    known = [...byName].map(([name, all]) => {
      const one = all.find(({ app }) => app.first?.includes(name)) ?? all[0];
      const secret = new Set((one.app.wants ?? []).filter((want) => want.secret).map((want) => want.name));
      const settings = Object.fromEntries(Object.entries(plain(one.app.settings)).filter(([key]) => !secret.has(key)));
      files.push({ name, app: one.app.id, file: one.file, settings, always: plain(one.app.start?.env) });
      return { name, app: one.app.id, others: all.filter((other) => other !== one).map((other) => other.app.id) };
    }).sort((a, b) => a.name.localeCompare(b.name));
    for (const fn of [...listeners]) fn();

    const now = JSON.stringify(files);
    // The folder is empty after each start, so with nothing to put in it there is nothing to do.
    if (now === written || (written === null && !files.length)) return;
    await work(os, { kind: 'commands', folder: COMMANDS, files });
    written = now;
  }

  /** Done when the folder agrees with the apps as they are now. It never fails: a command mustn't keep an app from being installed. */
  const sync = () => {
    if (!asked) {
      asked = true;
      last = last.then(() => { asked = false; return write(); }).catch((error) => console.warn(`The apps’ commands couldn’t be written: ${error.message}`));
    }
    return last;
  };

  return {
    sync,
    /** After each start: the folder has been emptied, and from now on every change to an app is followed. */
    start() {
      written = null;
      if (!watching) {
        watching = true;
        os.records.on(({ kind }) => { if (kind === 'apps') queueMicrotask(sync); });
      }
      return sync();
    },
    list: () => known.map((one) => ({ ...one, others: [...one.others] })),
    /** Makes a command start this app, although another one brings it too. */
    prefer(name, id) {
      const found = known.find((one) => one.name === name);
      if (!found || (found.app !== id && !found.others.includes(id))) return sync();
      for (const other of [found.app, ...found.others]) {
        const app = os.records.get('apps', other);
        if (!app) continue;
        const first = (app.first ?? []).filter((one) => one !== name);
        if (other === id) first.push(name);
        if (JSON.stringify(first) !== JSON.stringify(app.first ?? [])) os.records.change('apps', other, { first });
      }
      return sync();
    },
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
