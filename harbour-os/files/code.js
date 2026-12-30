// Built from canon/harbour-os/files/room.md ("What can be fetched again", the code of an app). Which folders of
// an app's code are as they were when it was installed, so that they can be left out of a save.
//
// What it was like is written down when it is installed, in `.harbour-app/installed.json`: `{ version, files }`,
// `files` being `{ path: [size, SHA-256] }`, or `['link', to]`, for what `.harbour-app/code.txt` names. Without
// it, as for an app installed by an earlier version, nothing says what was changed, so all of it is saved.
//
// An app from npm is all packages, which are left out as those are.

import { sourceOf } from './again.js';
import { listAll } from './inside.js';
import { hash } from './pieces.js';
import { folderOf, isIn } from './paths.js';

export const APPS = '/home/me/apps';
const PICTURE = '.harbour-app/installed.json';
const LOOK = 60000;

export const folderOfApp = (id) => `${APPS}/${id}`;
/** Whether the code of this app has somewhere else to come from, apart from its packages. */
const fetchable = (app) => ['github', 'web'].includes(sourceOf(app));
const mark = (app) => `${app.source} ${app.version}`;

export function createCode(os, disk) {
  const fresh = new Set(); // ids that were installed just now, and aren't written down yet
  const stale = new Set(); // ids whose folders have to be looked at again
  const plans = new Map(); // id → { version, folders }
  const verified = new Map(); // folder → what its Blobs held when it was found to be as it should
  const marks = new WeakMap(); // Blob → the hash of what is in it
  const hashes = new Map(); // path → `size time hash`, so that a file is read once
  let known = null; // id → what was installed, to tell an installation from any other change
  const coming = new Map(); // id of an app whose code is being fetched → the folders that it had before

  const app = (id) => os.records.get('apps', id);
  const text = async (path) => new TextDecoder().decode(await disk.read(path));
  const picture = async (id) => {
    try {
      const found = JSON.parse(await text(`${folderOfApp(id)}/${PICTURE}`));
      return found.version === String(app(id)?.version) && found.files ? found.files : null;
    } catch { return null; }
  };

  async function hashOf(path, one) {
    const was = `${one.size} ${one.time} `;
    const kept = hashes.get(path);
    if (kept?.startsWith(was)) return kept.slice(was.length);
    const found = await hash(await disk.read(path));
    hashes.set(path, was + found);
    return found;
  }

  /** Writes down what an app is like that has just been installed. */
  async function write(id) {
    const folder = folderOfApp(id);
    const code = new Set((await text(`${folder}/.harbour-app/code.txt`)).split('\n').filter((path) => path && !path.startsWith('.harbour-app/')));
    const files = {};
    const list = (await listAll(os, disk, folder, LOOK)).filter((one) => !one.folder && code.has(one.name) && !/(^|\/)node_modules\//.test(one.name));
    for (const one of list) files[one.name] = one.link !== undefined ? ['link', one.link] : [one.size, await hashOf(`${folder}/${one.name}`, one)];
    await disk.write(`${folder}/${PICTURE}`, new TextEncoder().encode(JSON.stringify({ version: String(app(id).version), files })));
  }

  /**
   * The highest folders in which nothing was changed, added or taken away. The app's own folder is never one,
   * since `package.json` and what we keep about the app are saved always.
   * @param {string[]} packages The folders of packages, which go by themselves.
   */
  async function unchanged(id, packages) {
    const files = await picture(id);
    if (!files) return [];
    const folder = folderOfApp(id);
    const list = await listAll(os, disk, folder, LOOK);
    const inside = packages.filter((one) => isIn(one, folder)).map((one) => one.slice(folder.length + 1));
    const skipped = (path) => path === '.harbour-app' || isIn(path, '.harbour-app') || inside.some((one) => isIn(path, one));
    const changed = new Set(); // folders with something in them that isn't as it was
    const spoil = (path) => { for (let at = path; at.includes('/');) { at = folderOf(at); changed.add(at); } };
    for (const one of inside) spoil(one); // no folder is left out twice
    const folders = new Set(); // those that had code in them
    for (const path of Object.keys(files)) for (let at = path; at.includes('/');) folders.add(at = folderOf(at));
    const there = new Set();
    for (const one of list) {
      if (skipped(one.name)) continue;
      there.add(one.name);
      if (one.folder) { if (!folders.has(one.name)) { changed.add(one.name); spoil(one.name); } continue; }
      const was = files[one.name];
      const same = !!was && (one.link !== undefined ? was[0] === 'link' && was[1] === one.link
        : was[0] === one.size && was[1] === await hashOf(`${folder}/${one.name}`, one).catch(() => null));
      if (!same) spoil(one.name);
    }
    for (const path of Object.keys(files)) if (!there.has(path)) spoil(path);
    const found = [];
    for (const path of [...folders].sort()) {
      if (!there.has(path) || changed.has(path) || skipped(path) || found.some((one) => isIn(path, one))) continue;
      found.push(path);
    }
    return found.map((path) => `${folder}/${path}`);
  }

  /** The folders of an installation that is under way. It is all on its way here, and is thrown away if it stops. */
  async function installing(packages) {
    const found = [];
    for (const one of await disk.list(APPS).catch(() => [])) {
      if (!one.folder || !one.name.startsWith('.installing-')) continue;
      const folder = `${APPS}/${one.name}`;
      for (const two of await disk.list(folder).catch(() => [])) {
        const path = `${folder}/${two.name}`;
        if (two.folder && two.name !== '.harbour-app' && !packages.some((some) => isIn(some, path))) found.push(path);
      }
    }
    return found;
  }

  return {
    /** Takes what is installed now as known, so that only what comes after counts as installed. */
    begin() {
      known = new Map(os.records.all('apps').map((one) => [one.id, mark(one)]));
      for (const one of os.records.all('apps')) if (fetchable(one)) stale.add(one.id);
      plans.clear();
      hashes.clear();
      verified.clear();
    },
    /** A record of an app has changed. */
    heard(id, record) {
      if (!known) return;
      if (!record) { known.delete(id); plans.delete(id); return; }
      if (known.get(id) === mark(record)) return;
      known.set(id, mark(record));
      if (fetchable(record)) { fresh.add(id); stale.add(id); } else plans.delete(id);
    },
    /** Before its code is fetched: what arrives is only half there until it is done, so it isn't kept. */
    async fetching(id) {
      plans.delete(id);
      const had = await disk.list(folderOfApp(id)).catch(() => []);
      coming.set(id, new Set(had.map((one) => one.name)));
    },
    fetched(id) { coming.delete(id); stale.add(id); },

    /**
     * The folders to have apart, as `{ folder, app, version }`, with `app` null for one of an installation that
     * is under way. Only apps that have something new are looked at.
     */
    async folders(packages) {
      for (const id of [...fresh]) {
        fresh.delete(id);
        if (app(id)) await write(id).catch((error) => console.warn('Files:', error.message));
      }
      for (const id of [...stale]) {
        stale.delete(id);
        const one = app(id);
        if (!one || !fetchable(one) || coming.has(id)) { plans.delete(id); continue; }
        // What can't be looked at is saved: better too much than too little.
        const folders = await unchanged(id, packages).catch((error) => { console.warn('Files:', error.message); return []; });
        plans.set(id, { version: String(one.version), folders });
      }
      const out = [...plans].filter(([id]) => app(id)).flatMap(([id, plan]) => plan.folders.map((folder) => ({ folder, app: id, version: plan.version })));
      for (const [id, had] of coming) {
        for (const one of await disk.list(folderOfApp(id)).catch(() => [])) {
          const folder = `${folderOfApp(id)}/${one.name}`;
          if (one.folder && !had.has(one.name) && !packages.some((some) => isIn(some, folder))) out.push({ folder, app: id, version: '' });
        }
      }
      return [...out, ...(await installing(packages)).map((folder) => ({ folder, app: null, version: '' }))];
    },

    /**
     * Whether what a save gave apart is what was asked for. A folder in which something has changed since it was
     * looked at is looked at again. False means that the save has to be taken once more.
     * @param {{ folder: string, pieces: Blob[] }[]} got
     */
    async check(planned, got, packages) {
      const held = new Map(); // folder → what is in it now
      const changed = new Set();
      for (const one of planned.filter((some) => some.version)) {
        const blobs = got.find((other) => other.folder === one.folder)?.pieces;
        for (const blob of blobs ?? []) if (!marks.has(blob)) marks.set(blob, await hash(new Uint8Array(await blob.arrayBuffer())));
        if (blobs) held.set(one.folder, blobs.map((blob) => marks.get(blob)).join());
        if (!blobs || verified.get(one.folder) !== held.get(one.folder)) changed.add(one.app);
      }
      let right = true;
      for (const id of changed) {
        const folders = await unchanged(id, packages).catch(() => []);
        if (String(folders) !== String(plans.get(id)?.folders)) right = false;
        plans.set(id, { version: String(app(id)?.version), folders });
      }
      if (right) for (const [folder, what] of held) verified.set(folder, what);
      return right;
    },
    /** A program goes on writing into code: all of it is saved, until it is installed or fetched anew. */
    giveUp() { plans.clear(); stale.clear(); },

    /** Whether code that was left out of a save isn't here. Without a note of what it was like, it says yes. */
    async missing(id) {
      const files = await picture(id);
      if (!files || !Object.keys(files).length) return true;
      const tops = new Set(Object.keys(files).map((path) => path.split('/').slice(0, 2).join('/')));
      for (const path of tops) if (!await disk.kind(`${folderOfApp(id)}/${path}`).catch(() => null)) return true;
      return false;
    },
  };
}
