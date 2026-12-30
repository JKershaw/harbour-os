// Built from canon/harbour-os/settings.md ("Download" and "Bring back"). A workspace as one .zip:
//
//   harbour-workspace.json   { harbour: 3, name, date, kind, records, drafts, waits, connect, keysIn }, records
//                            being a snapshot and kind `all` or `own`
//   home/…                   everything in /home/me but .harbour-os, with links and marks. In `own`, without
//                            what can be fetched again

import { BIN, HOME, folderOf, isIn, join, nameOf, short, wrong } from './paths.js';
import { createZip, openZip } from './zip.js';
import { limited, listAll, place } from './inside.js';
import { createFetched } from './fetched.js';
import { leftOut, sourceOf } from './again.js';
import { connected, connections } from './connect.js';
import { hasKey } from './keys.js';

const RECORDS = 'harbour-workspace.json';
const number = (n) => n.toLocaleString('en');

/** Runs `fn` on each, some at a time. */
async function each(list, many, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(many, list.length) }, async () => { while (next < list.length) { const i = next++; await fn(list[i], i); } }));
}

const teller = (onStage, words, all) => {
  let last = 0;
  return (done) => {
    if (done < all && Date.now() - last < 150) return;
    last = Date.now();
    onStage?.(`${words} ${number(done)} of ${number(all)} files`);
  };
};

/** Adds a folder to a .zip. */
export async function pack(os, disk, zip, folder, under, onStage, listedAlready) {
  onStage?.('Looking at the files');
  const all = listedAlready ?? await listAll(os, disk, folder);
  const files = all.filter((one) => !one.folder && one.link === undefined);
  for (const one of all) if (one.folder || one.link !== undefined) await zip.add({ ...one, name: under + one.name });
  const tell = teller(onStage, 'Packed', files.length);
  let done = 0;
  await each(files, 12, async (one) => {
    let bytes;
    try { bytes = await disk.read(join(folder, one.name)); } catch (error) {
      if (error.code === 'not_found') return; // a program has deleted it since
      throw error;
    }
    await zip.add({ name: under + one.name, bytes, run: one.run, time: one.time });
    tell(++done);
  });
}

/** What is new or different since a time: files and links, without what can be fetched again and the bin. */
export async function changedSince(os, disk, since, leaveOut, within) {
  const all = await listAll(os, disk, HOME, within);
  const skip = [...leaveOut, BIN].map((path) => path.slice(HOME.length + 1));
  const moved = []; // folders that got another place: what is in them kept its times
  const found = [];
  for (const one of all) {
    if (skip.some((path) => isIn(one.name, path))) continue;
    if (one.folder) { if (one.changed > since && one.time <= since) moved.push(one.name); continue; }
    if (one.time > since || one.changed > since || moved.some((path) => isIn(one.name, path))) found.push(one);
  }
  return found;
}

/**
 * Every file of somebody's own, for when it can't be told which are new: the times come from a program in the
 * runtime, and this asks only for what is in each folder. Fails if not even the home folder can be listed.
 * @returns {Promise<{ name: string }[]>}
 */
export function ownFiles(os, disk, leaveOut, within) {
  const skip = [...leaveOut, BIN, `${HOME}/.harbour-os`];
  const found = [];
  const walk = async (folder, depth) => {
    const items = depth ? await disk.list(folder).catch(() => []) : await disk.list(folder);
    for (const one of items) {
      const path = join(folder, one.name);
      if (skip.includes(path)) continue;
      if (!one.folder) found.push({ name: path.slice(HOME.length + 1) });
      else if (depth < 24) await walk(path, depth + 1);
    }
  };
  return limited(() => walk(HOME, 0).then(() => found), within);
}

/** A .zip of those files alone. */
export async function packChanged(os, disk, list, extra = []) {
  const zip = createZip();
  for (const one of extra) await zip.add(one);
  await each(list, 12, async (one) => {
    if (one.link !== undefined) return zip.add(one);
    let bytes;
    try { bytes = await disk.read(join(HOME, one.name)); } catch (error) {
      if (error.code === 'not_found' || error.code === 'bad_input') return; // gone since, or a link to a folder
      throw error;
    }
    return zip.add({ name: one.name, bytes, run: one.run, time: one.time });
  });
  return zip.end();
}

/**
 * What a copy of this workspace would hold. `kind` is `all`, or `own` for only one's own work.
 * @returns {Promise<{ entries: object[], records: object, waits: object[], connect: object[], keysIn: string[] }>}
 */
export async function holdings(os, disk, { kind = 'all', waits = [], fetching = [] }, onStage) {
  if (kind !== 'all' && kind !== 'own') throw wrong('bad_input', 'A copy is of `all`, or of `own` work only.');
  onStage?.('Looking at the files');
  const records = os.records.snapshot();
  const all = await listAll(os, disk, HOME);
  const short = (path) => path.slice(HOME.length + 1);
  const skipped = new Map(); // folder under home → what is left to be fetched
  const code = new Set();
  const codes = [];
  if (kind === 'own') {
    for (const folder of await createFetched(os, disk).find()) {
      const id = /^\/home\/me\/apps\/([^/]+)\//.exec(folder)?.[1];
      skipped.set(short(folder), { folder, app: records.apps.some((app) => app.id === id) ? id : null, bytes: 0 });
    }
    for (const app of records.apps) {
      const source = sourceOf(app);
      if (!source) continue;
      const list = await disk.read(`${HOME}/apps/${app.id}/.harbour-app/code.txt`).then((bytes) => new TextDecoder().decode(bytes), () => '');
      for (const path of list.split('\n')) if (path && leftOut(source, path)) code.add(`apps/${app.id}/${path}`);
      // An app from npm is all packages, and ours are put in at every start.
      if (['github', 'web', 'doom'].includes(source)) codes.push({ folder: `${HOME}/apps/${app.id}`, app: app.id, bytes: 0, code: String(app.version ?? '') });
    }
  }
  // Packages that are being fetched this moment aren't there yet: half of them is left out, like the rest.
  if (kind === 'all') {
    for (const one of waits) if (fetching.includes(one.folder) && !one.code) skipped.set(short(one.folder), { ...one, bytes: one.bytes ?? 0, half: true });
  }
  const entries = [];
  for (const one of all) {
    let at = one.name;
    while (at && !skipped.has(at)) at = at.slice(0, Math.max(0, at.lastIndexOf('/')));
    if (at) { if (!skipped.get(at).half) skipped.get(at).bytes += one.size ?? 0; }
    else if (!one.folder && code.has(one.name)) {
      const waiting = codes.find((wait) => one.name.startsWith(`apps/${wait.app}/`));
      if (waiting) waiting.bytes += one.size ?? 0;
    } else entries.push(one);
  }
  const ofCode = (one) => codes.find((is) => one.folder === `${is.folder}/node_modules`);
  const left = [...skipped.values()].filter((one) => !ofCode(one)).map(({ half, ...one }) => one);
  for (const one of skipped.values()) if (ofCode(one)) ofCode(one).bytes += one.bytes;
  left.push(...codes);
  // What had been left out before and isn't back is still to be fetched.
  for (const one of waits) if (!left.some((is) => is.folder === one.folder) && (one.code || await disk.kind(one.folder) !== 'folder')) left.push(one);

  const keysIn = [];
  // Packages aren't looked through, nor git's packed history. git's own settings are, where an address can hold a key.
  const texts = entries.filter((one) => !one.folder && one.link === undefined && !/(^|\/)(node_modules|_cacache|\.git\/objects)\//.test(one.name));
  const tell = teller(onStage, 'Looked through', texts.length);
  let done = 0;
  await each(texts, 12, async (one) => {
    const bytes = await disk.read(join(HOME, one.name)).catch(() => new Uint8Array());
    if (hasKey(bytes, os.permissions?.hide)) keysIn.push(one.name);
    tell(++done);
  });
  return { entries, records, waits: left, connect: await connected(os, records.apps), keysIn: keysIn.sort() };
}

/** What is called by what, among what is left out: an app by its name, and a folder of somebody's own by where it is. */
function calledBy({ folder, app }, apps) {
  const found = apps.find((one) => one.id === app);
  if (found) return String(found.name ?? found.id);
  return short(folderOf(folder)); // npm's store is in `.npm`
}

/** The same, in numbers and lists of names, as the person is told it before the download. */
export function inNumbers({ entries, records, waits, connect, keysIn }) {
  const files = entries.filter((one) => !one.folder);
  return {
    files: files.length,
    bytes: files.reduce((sum, one) => sum + (one.size ?? 0), 0),
    apps: records.apps.map((app) => String(app.name ?? app.id)),
    left: [...new Set(waits.map((one) => calledBy(one, records.apps)))],
    leftBytes: waits.reduce((sum, one) => sum + (one.bytes ?? 0), 0),
    connect: connect.map((one) => one.what),
    keysIn,
  };
}

export async function packWorkspace(os, disk, { name, drafts, waits, fetching, kind = 'all' }, onStage) {
  const zip = createZip();
  const held = await holdings(os, disk, { kind, waits, fetching }, onStage);
  const about = { harbour: 3, name, date: new Date().toISOString(), kind, records: held.records, drafts, waits: held.waits, connect: held.connect, keysIn: held.keysIn };
  await zip.add({ name: RECORDS, bytes: new TextEncoder().encode(JSON.stringify(about, null, 1)) });
  await pack(os, disk, zip, HOME, 'home/', onStage, held.entries);
  return zip.end();
}

/** The path in the home folder that a file of the .zip is for, or null for one that has no business there. */
function placeOf(name) {
  if (!name.startsWith('home/')) return null;
  const parts = name.slice(5).split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part.includes('\0'))) return null;
  return parts[0] === '.harbour-os' ? null : parts.join('/');
}

const isList = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === 'object') : []);

/** The records of a file that may be somebody else's: nothing is allowed, and no secret counts as given. */
export function clean(records) {
  const { apps, programs, windows, activity, values, last } = records && typeof records === 'object' ? records : {};
  return {
    ...(last === undefined ? {} : { last }),
    apps: isList(apps).map((app) => ({ ...app, allowed: [],
      settings: Object.fromEntries(Object.entries(app.settings ?? {}).filter(([, value]) => !value?.secret)) })),
    programs: isList(programs), windows: isList(windows), activity: isList(activity),
    values: values && typeof values === 'object' && !Array.isArray(values) ? values : {},
  };
}

const fail = (message) => wrong('bad_input', message);

/** The .zip and what its harbour-workspace.json says. */
async function opened(blob) {
  const zip = await openZip(blob).catch((error) => { throw fail(error.message); });
  const file = zip.files.find((one) => one.name === RECORDS);
  if (!file) throw fail('This .zip isn\'t a Harbour OS workspace: there is no harbour-workspace.json in it.');
  let about;
  try { about = JSON.parse(new TextDecoder().decode(await zip.read(file))); } catch { throw fail('The harbour-workspace.json in this .zip can\'t be read.'); }
  if (!about?.records) throw fail('The harbour-workspace.json in this .zip has no records in it.');
  const files = zip.files.filter((one) => !one.folder && placeOf(one.name));
  // Folders of packages that weren't there when it was made, so that they can still be fetched.
  const place = (one) => /^\/home\/me(\/(?!\.\.?\/)[^/]+)*\/node_modules$/.test(one.folder) || typeof one.code === 'string' && /^\/home\/me\/apps\/(?!\.\.?$)[^/]+$/.test(one.folder);
  const waits = isList(about.waits).filter((one) => typeof one.folder === 'string' && place(one))
    .map(({ folder, app, bytes, code }) => ({ folder, app: typeof app === 'string' ? app : null, bytes: Number.isFinite(bytes) ? bytes : null, ...(typeof code === 'string' && code.length <= 80 ? { code } : {}) }));
  const kind = about.kind === 'own' ? 'own' : 'all';
  return { zip, about, files, waits, kind, connect: connections(about.connect) };
}

/** What is in a copy, without bringing it back. */
export async function readCopy(blob) {
  const { about, files, waits, kind, connect } = await opened(blob);
  const records = clean(about.records);
  const made = Date.parse(about.date);
  return {
    kind, made: Number.isFinite(made) ? made : null, name: typeof about.name === 'string' ? about.name : '',
    ...inNumbers({ entries: files.map((one) => ({ size: one.size })), records, waits, connect, keysIn: (Array.isArray(about.keysIn) ? about.keysIn : []).filter((one) => typeof one === 'string') }),
  };
}

/** Reads the whole .zip once, so that a damaged one is found before anything is changed. */
export async function check(blob, onStage) {
  onStage?.('Reading the file');
  const { zip, about, files, waits, kind, connect } = await opened(blob);
  const tell = teller(onStage, 'Checked', files.length);
  let done = 0;
  for (const one of files) {
    await zip.read(one).catch((error) => { throw fail(error.message); });
    tell(++done);
  }
  const drafts = isList(about.drafts).filter((one) => typeof one.path === 'string' && typeof one.text === 'string');
  return { name: typeof about.name === 'string' ? about.name : '', records: clean(about.records), drafts, waits, files: files.length, kind, connect };
}

/** Puts the files of a .zip into the home folder. */
export async function unpack(os, disk, blob) {
  const zip = await openZip(blob);
  const links = [];
  const runnable = [];
  const files = [];
  const full = new Set();
  for (const one of zip.files) {
    const path = placeOf(one.name);
    if (!path) continue;
    if (one.folder) continue;
    for (let at = path.lastIndexOf('/'); at > 0; at = path.lastIndexOf('/', at - 1)) full.add(path.slice(0, at));
    if (one.link) links.push([path, new TextDecoder().decode(await zip.read(one))]);
    else { files.push([path, one]); if (one.run) runnable.push(path); }
  }
  // One folder is made before many files are written into it at the same time.
  const seen = new Set();
  const later = [];
  for (const [path, one] of files) {
    const folder = path.slice(0, path.length - nameOf(path).length);
    if (seen.has(folder)) later.push([path, one]);
    else { seen.add(folder); await disk.write(join(HOME, path), await zip.read(one)); }
  }
  await each(later, 12, async ([path, one]) => disk.write(join(HOME, path), await zip.read(one)));
  for (const one of zip.files) {
    const path = placeOf(one.name);
    if (path && one.folder && !full.has(path)) await disk.makeFolder(join(HOME, path));
  }
  const bad = await place(os, disk, links, runnable);
  if (bad.length) console.warn('Files: not put back', bad);
}

/** Hands a Blob to the person's own computer. */
export function hand(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
