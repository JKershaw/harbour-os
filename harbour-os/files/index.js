// Built from canon/harbour-os/files.md. What is kept, and what comes back.
//
// What this keeps in the browser. Everything is called harbour-os-3-files.
//
// IndexedDB `harbour-os-3-files`, version 1:
//   workspaces  id → { id, name, made, opened, saved (times in ms), holder, bytes, files, apps: [name],
//                      pieces: [[key, size]] or null, parts, apart, waits, running, taken, fresh,
//                      zip, tried, back, replaces, connect, fetchNow }
//               One of `apart` with `code`, the app's version, is a folder of that app's code.
//               Each of `apart` also has `lock`, the hash of its project's package-lock.json, and `behind` when it
//               is of other versions than the rest and a newer one is still being written: it isn't put back.
//               `pieces`, one after another, are the Blobs that runtime.save() gave as `pieces`, and `parts` says
//               how many of them make up each Blob. `apart` is the same for each folder that can be fetched
//               again, [{ folder, app, bytes, pieces, parts }]: taking one out of the list gives up its packages.
//               A row from before has no `apart`, its `pieces` hold everything, and it may have `lean`, a second
//               list without the packages, { pieces, parts, bytes, waits }. `waits` is what wasn't
//               saved, [{ folder, app, bytes, code? }], and `taken` the
//               moment at which the save was taken from the runtime. `holder` is the word of
//               the tab that has the workspace: only that one can save. `fresh` marks the first visit.
//               `zip` is a workspace that was brought back and isn't saved yet, `tried` that it has begun to
//               be put in place, `back` the one it was brought back from, `replaces` the one it is to replace,
//               `connect` what the person has to connect again, and `fetchNow` that the apps left out of the
//               copy are fetched at once.
//   records     id → the snapshot of Records that belongs to those pieces
//   pieces      [id, SHA-256 of it] → a Blob of 1 to 4 MB. Packages are written here before the row names them,
//               and what no row names is taken out at the next start.
//   drafts      [id, path] → { text, base, at }: what was typed in the Files screen and not saved
//
// localStorage `harbour-os-3-files`: { last: the id used last, names: { id: name }, asked: whether the
// browser was asked to keep all this }. The names are a copy, for the moment before the database is open.
//
// The value `files` in Records: { path, from, open: [folder], wrap }, where the Files screen was.
// The channel `harbour-os-3-files` and the locks `harbour-os-3-files-ID`: see tabs.js.

import { all as allOf, ask, at } from './store.js';
import { hash, pieces, seen, watchBlobs } from './pieces.js';
import { createSaver, pauseAfter } from './saver.js';
import { createDisk } from './disk.js';
import { createBin } from './bin.js';
import { createDrafts } from './drafts.js';
import { limited } from './inside.js';
import { createActions } from './actions.js';
import { createTabs, whileFree } from './tabs.js';
import { hideCard, onWaiting, showCard, waitsFor } from './card.js';
import { createWorkspaces, FIRST, note, readNote } from './workspaces.js';
import { changedSince, hand, ownFiles, packChanged, unpack } from './carry.js';
import { createAgain } from './again.js';
import { createCode, folderOfApp } from './code.js';
import { connecting } from './connect.js';
import { createFetched, stopped, STORE } from './fetched.js';
import { BIN, HOME, SYSTEM, folderOf, isIn, size, wrong } from './paths.js';
import { drawFiles } from './screen/screen.js';
import { ICON } from './screen/icons.js';
import { howFar, ownWords, words } from './words.js';

const PARAM = 'workspace';
const GONE = 'This workspace was opened in another tab, so this one can\'t save it any more.';
/** How long the program that lists the files may take, before this does without it. */
const LOOK = 10000;
const NOROOM = 'This browser has no room left.';
/** So much of the packages is written at a time, so that somebody's own work can be saved in between. */
const BATCH = 16e6;
/** From here on a save says how far it is. */
const SLOW = 3000;
/** Held by the tab of a workspace in which not everything is saved, so that other tabs' lists can say so. */
const UNSAVED = 'harbour-os-3-files.unsaved-';
const UNSURE = 'Which files are new since the last save couldn\'t be found out, so this has all your files, without packages.';

const full = (error) => error?.name === 'QuotaExceededError';
/** Picks five to name, from as many folders as it can. */
function named(paths) {
  const folders = new Set();
  const first = paths.filter((path) => { const folder = path.slice(0, path.lastIndexOf('/')); return !folders.has(folder) && folders.add(folder); });
  const files = [...new Set([...first, ...paths])].slice(0, 5);
  return { files, more: paths.length - files.length };
}
/** The keys of all the pieces that a row holds. */
const keys = (row) => new Set([row, row.lean, ...(row.apart ?? [])].flatMap((one) => one?.pieces ?? []).map(([key]) => key));
const sum = (list) => list.reduce((all, one) => all + (one.bytes ?? 0), 0);
const appOf = (folder) => /^\/home\/me\/apps\/([^/]+)\//.exec(folder)?.[1];
/**
 * What waits, made of folders that were left out. The folders of one app's code are one line, for the app's own
 * folder, and those of an installation that is under way are none: it is thrown away if it stops.
 */
function asWaits(list) {
  const out = [];
  for (const { folder, app, bytes, code } of list) {
    if (/^\/home\/me\/apps\/\.installing-/.test(folder) && !folder.includes('/node_modules')) continue;
    if (!code) { out.push({ folder, app, bytes }); continue; }
    const was = out.find((one) => one.code && one.app === app);
    if (was) was.bytes += bytes;
    else out.push({ folder: folderOfApp(app), app, bytes, code });
  }
  return out;
}

export function create(os) {
  watchBlobs();

  const word = crypto.randomUUID();
  const disk = createDisk(os);
  const bin = createBin(disk);
  /**
   * While there was no room to write down that this tab has the workspace: `{ was }`, who the database says has it,
   * and `made` when there isn't even a row for it.
   */
  let unheld = null;
  const holds = (found) => !!found && (found.holder === word || (!!unheld && found.holder === unheld.was));
  const drafts = createDrafts(word, holds);
  const listeners = new Set();
  const tell = () => { marking(); said = account(); sayFinishing(); for (const fn of [...listeners]) try { fn(files.state()); } catch (error) { console.error(error); } };

  const kept = readNote();
  const asked = new URLSearchParams(location.search).get(PARAM);
  const here = { id: asked || kept.last || crypto.randomUUID().slice(0, 8), name: '' };
  here.name = kept.names?.[here.id] ?? FIRST;

  let lock = null;
  let away = false; // another tab has the workspace, or this one is leaving
  let row = null; // what was in the database when this tab took the workspace
  let work = false; // whether the person has done something worth keeping
  let filesDirty = true;
  let lastRecords = '';
  const fetched = createFetched(os, disk);
  let small = false; // whether saves are made without what can be fetched again
  let left = []; // what the last such save left out, `{ folder, mark, tried }`
  let anew = false; // somebody has asked for one of everything
  let changes = 0; // counts what is changed
  let ownChanges = 0; // up to which of those everything of one's own is saved
  let ownAt = null; // and since when
  let packing = false; // whether packages are on their way, after everything else
  const again = createAgain(os, disk);
  const code = createCode(os, disk);
  /** The apps that a small copy left out are fetched by themselves, one after another. */
  async function fetchLeftOut() {
    for (const one of waits.filter((wait) => wait.app)) await files.fetchAgain(one.folder).catch((error) => console.warn('Files:', error.message));
    await at(['workspaces'], 'readwrite', async ({ workspaces: table }) => { const { fetchNow, ...now } = mine(await ask(table.get(here.id))); table.put(now); });
  }
  const fetching = new Map(); // folder → the fetch that is under way
  let waits = [];
  let bytes = null;
  let savedBytes = null;
  let taken = 0; // when the last good save was taken
  let unsaved = null;
  let salvaged = null; // in a tab whose workspace was taken away: what it could still pack of what isn't saved

  const mine = (found) => {
    // A first visit with no room at all has no row in the database yet.
    const one = found ?? (unheld?.made ? { ...row } : null);
    if (away || !holds(one)) { queueMicrotask(lost); throw wrong('ended', GONE); }
    return one;
  };

  /** Why a save failed, in words. Only the browser saying that there is no more room is about room. */
  const why = (error) => {
    if (full(error)) {
      return 'There is no room for it. The disk is probably full, or the browser gives this page no more. Make room on this computer, or delete large folders here and empty the bin.';
    }
    if (error?.name === 'InvalidStateError' || error?.name === 'UnknownError') return `The browser's storage doesn't work: ${error.message}`;
    return error?.message || String(error);
  };

  // How far the save that is under way is. Reading and writing each count for half.
  let going = null; // { from, total, done, doing }
  const far = (bytes) => { if (going) going.done = Math.min(going.total, going.done + bytes / 2); };
  const written = (one) => { if (one.fresh) far(one.size); one.fresh = false; };
  const progress = () => (!going || Date.now() - going.from < SLOW ? null : { doing: going.doing, done: going.total ? Math.round(going.done) : null, total: going.total || null });
  const doing = (what) => { if (going) going.doing = what; };

  /** Some of the runtime's Blobs, cut into pieces. `parts` says how many of them each Blob gave. */
  async function cutUp(blobs) {
    const list = [];
    const parts = [];
    for (const blob of blobs) {
      const fresh = !seen(blob);
      const own = await pieces(blob, fresh ? far : undefined);
      for (const one of own) one.fresh = fresh;
      parts.push(own.length);
      list.push(...own);
    }
    return { list, parts, pieces: list.map((one) => [one.key, one.size]), bytes: blobs.reduce((sum, blob) => sum + blob.size, 0) };
  }

  const hashOf = async (folder, name) => {
    try { return await hash(await disk.read(`${folderOf(folder)}/${name}`)); } catch { return undefined; }
  };
  const lockOf = (folder) => hashOf(folder, 'package-lock.json');

  /** Whether a folder that was left out has been deleted since. One that has only got another place hasn't. */
  async function deleted(found) {
    const gone = left.filter((one) => !one.tried && !found.includes(one.folder));
    if (!gone.length) return false;
    // Where each could have gone to: a folder that wasn't there like this before. What is in the bin was deleted.
    let there = [];
    for (const folder of found) {
      if (isIn(folder, BIN)) continue;
      const mark = `${await hashOf(folder, 'package.json')} ${await lockOf(folder)}`;
      if (!left.some((one) => one.folder === folder && one.mark === mark)) there.push({ folder, mark });
    }
    const freed = gone.filter((one) => {
      // An app that is put in place after installing it may have other files beside its packages by now.
      const placed = one.folder.replace(/^(\/home\/me\/apps\/)\.installing-([^/]+)\//, '$1$2/');
      const to = placed !== one.folder && found.includes(placed) ? placed : there.find((other) => other.mark === one.mark)?.folder;
      there = there.filter((other) => other.folder !== to);
      return !to;
    });
    for (const one of freed) one.tried = true; // each is a reason once
    return freed.length > 0;
  }

  /**
   * One save of the runtime, which gives the folders that can be fetched again apart from all the rest. Those
   * folders aren't cut yet, because somebody's own work doesn't wait for them.
   */
  async function fromRuntime(found) {
    let planned;
    let got;
    for (let turn = 0; ; turn++) {
      planned = await code.folders(found);
      got = await disk.guarded(os.runtime.save({ apart: [...found, ...planned.map((one) => one.folder)] }));
      if (await code.check(planned, got.apart, found)) break;
      if (turn >= 2) code.giveUp();
    }
    if (going) going.total += [got.pieces, ...got.apart.map((one) => one.pieces)].flat().filter((blob) => !seen(blob)).reduce((all, blob) => all + blob.size, 0);
    const rest = await cutUp(got.pieces);
    const folders = [];
    for (const one of got.apart) {
      const bytes = one.pieces.reduce((all, blob) => all + blob.size, 0);
      const own = planned.find((other) => other.folder === one.folder);
      if (own) {
        // Code of another version than the rest isn't put back, which is what `lock` sees to.
        folders.push({ folder: one.folder, app: own.app, blobs: one.pieces, bytes, lock: `code ${own.version}`, code: own.app ? own.version : undefined, ofCode: true });
        continue;
      }
      const id = appOf(one.folder);
      const lock = await lockOf(one.folder);
      folders.push({ folder: one.folder, app: id && os.records.get('apps', id) ? id : null, blobs: one.pieces, bytes, lock, mark: `${await hashOf(one.folder, 'package.json')} ${lock}` });
    }
    return { ...rest, apart: folders };
  }

  /** What waits to be fetched: what an earlier save left out and isn't back, and what this one leaves out. */
  async function waiting(found, out) {
    const still = [];
    for (const one of waits) {
      // The code of an app waits as long as the app is there in the version that was left out.
      if (one.code) { if (os.records.get('apps', one.app)?.version === one.code && (fetching.has(one.folder) || await code.missing(one.app))) still.push(one); continue; }
      if (left.some((out) => out.folder === one.folder) && !found.includes(one.folder)) continue; // somebody has deleted or moved it
      if (fetching.has(one.folder) || await fetched.missing(one.folder, found)) still.push(one);
    }
    const gone = asWaits(out);
    return [...still.filter((one) => !gone.some((is) => is.folder === one.folder)), ...gone].sort((a, b) => a.folder.localeCompare(b.folder));
  }

  /**
   * The files that would be lost if the tab were closed now, as `list`. If the program that looks at their times
   * fails or doesn't answer, as it may when there is no room, `list` has every file of somebody's own, and `all` says so.
   */
  let looking = null; // the look that is under way, which all who ask meanwhile share
  const changed = () => (looking ??= lookForChanged().finally(() => { looking = null; }));
  async function lookForChanged() {
    const found = await limited(() => fetched.find(), LOOK).catch(() => []);
    // npm's store and what lies in any `node_modules` can be fetched again, also if they couldn't be looked for.
    const leaveOut = [...found, STORE];
    try {
      return { list: await changedSince(os, disk, taken, leaveOut, LOOK), all: false };
    } catch (error) {
      console.warn('Files:', error.message);
      return { list: await ownFiles(os, disk, leaveOut, LOOK), all: true };
    }
  }
  const namesOf = (list) => named(list.map((one) => `${HOME}/${one.name}`));
  const zipName = () => `${here.name.replace(/[\\/:*?"<>|]/g, '-')} not saved.zip`;

  const entry = ({ folder, app, bytes: size, code: version, lock, behind, pieces: own, parts }) => ({ folder, app, bytes: size, code: version, lock, behind, pieces: own, parts });
  const sameKeys = (one, other) => !!one && one.pieces.length === other.pieces.length && one.pieces.every(([key], i) => key === other.pieces[i][0]);

  // A save from before there was `apart` holds the packages with the rest, and a copy that is being brought back
  // counts only when all of it is in. Both are written in one.
  const apartAlone = (now) => !now.zip && (!now.pieces || !!now.apart);

  /**
   * Everything that is new in `lump`, at one moment. With `later`, the folders that have changed are left as they
   * were saved before, and are given back as `rest`, to be written by a save after this one.
   */
  async function commit(records, text, lump, gone, later = false) {
    let replaced = null;
    let connect = null;
    let rest = [];
    let saved = null;
    await at(['workspaces', 'records', 'pieces'], 'readwrite', async (tables) => {
      const now = mine(await ask(tables.workspaces.get(here.id)));
      if (lump) {
        const old = keys(now);
        const split = later && apartAlone(now);
        const apart = [];
        const behind = [];
        for (const one of lump.apart) {
          const was = now.apart?.find((other) => other.folder === one.folder);
          if (one.list && (!split || sameKeys(was, one))) { apart.push(entry(one)); continue; }
          if (!split) throw new Error('Packages that weren\'t cut can\'t be saved');
          rest.push(one);
          const stale = !was || was.behind || was.lock !== one.lock;
          if (was) apart.push(entry({ ...was, behind: stale || undefined }));
          if (stale) behind.push(...asWaits([one]));
        }
        const next = { pieces: lump.pieces, parts: lump.parts, lean: null, apart };
        const fresh = keys(next);
        const put = new Set(old);
        for (const one of [lump, ...lump.apart.filter((some) => some.list)].flatMap((some) => some.list)) {
          if (!fresh.has(one.key)) continue;
          if (!put.has(one.key)) {
            put.add(one.key);
            // Packages may have been written already, ahead of the row.
            if (!await ask(tables.pieces.getKey([here.id, one.key]))) tables.pieces.put(one.blob(), [here.id, one.key]).addEventListener('success', () => written(one));
            else written(one);
          }
        }
        for (const key of old) if (!fresh.has(key)) tables.pieces.delete([here.id, key]);
        const late = asWaits(behind);
        const waitingNow = [...gone.filter((one) => !late.some((is) => is.folder === one.folder)), ...late];
        Object.assign(now, next, { bytes: lump.bytes + sum(apart), taken: lump.taken, waits: waitingNow, fresh: false });
        saved = now.bytes;
        if (now.zip) connect = now.connect ?? null; // it is all in
        delete now.zip;
        delete now.tried;
        delete now.connect;
        if (now.replaces) {
          replaced = await ask(tables.workspaces.get(now.replaces)) ?? null;
          if (replaced) now.name = replaced.name;
          delete now.replaces;
        }
      }
      now.holder = word;
      now.saved = Date.now();
      now.apps = records.apps.map((app) => app.name ?? app.id);
      now.running = [...new Set((records.programs ?? []).filter((one) => one.state === 'stopped').map((one) => records.apps.find((app) => app.id === one.app)?.name ?? one.app).filter(Boolean))];
      tables.workspaces.put(now);
      tables.records.put(JSON.parse(text), here.id);
      here.name = now.name;
    });
    lastRecords = text;
    if (unheld) { unheld = null; noRoom?.(); noRoom = null; drafts.again(); }
    if (connect?.length) os.desktop?.notice?.(connecting(os, connect));
    return { replaced, rest, saved };
  }

  /** Takes out what no row names: what was written ahead by a save that never got to its end. */
  const sweep = () => at(['workspaces', 'pieces'], 'readwrite', async (tables) => {
    const now = await ask(tables.workspaces.get(here.id));
    if (!now) return;
    const kept = keys(now);
    for (const key of await ask(tables.pieces.getAllKeys(allOf(here.id)))) if (!kept.has(key[1])) tables.pieces.delete(key);
  });

  /** Writes pieces that no row names yet, a few at a time, and calls `between` after each few. */
  async function ahead(list, between) {
    for (let i = 0; i < list.length;) {
      await at(['workspaces', 'pieces'], 'readwrite', async (tables) => {
        mine(await ask(tables.workspaces.get(here.id)));
        for (let bytes = 0; i < list.length && bytes < BATCH; i++) {
          const one = list[i];
          bytes += one.size;
          if (await ask(tables.pieces.getKey([here.id, one.key]))) written(one);
          else tables.pieces.put(one.blob(), [here.id, one.key]).addEventListener('success', () => written(one));
        }
      });
      await between();
    }
  }

  /** What has changed, taken from the runtime if files have, with what then waits. */
  async function look(withFiles, decide = false) {
    const before = waits;
    let lump = null;
    let gone = waits;
    let found = [];
    const from = Date.now();
    // Files that have changed and aren't taken now aren't saved by this.
    const upTo = !withFiles && filesDirty ? null : changes;
    if (withFiles) {
      doing('reading your files');
      found = await fetched.find();
      // Whether to try one of everything again is settled here, as a save begins: once it goes on without
      // packages it is finished that way, whatever is moved or deleted meanwhile.
      if (decide && small && await deleted(found)) small = false;
      lump = await fromRuntime(found);
      lump.taken = from;
      lump.marks = lump.apart.filter((one) => !one.ofCode).map(({ folder, mark }) => ({ folder, mark }));
      bytes = lump.bytes + sum(lump.apart);
      // A folder that is being fetched is only half there, so it isn't kept.
      const half = (one) => fetching.has(one.folder) || !!one.app && fetching.has(folderOfApp(one.app));
      // The code of an installation that is under way isn't written at all: the next start throws it away.
      const out = lump.apart.filter((one) => small || half(one) || one.ofCode && !one.app);
      gone = await waiting(found, out.filter((one) => !half(one)));
      lump.apart = lump.apart.filter((one) => !out.includes(one));
      // Those that are as they were cost nothing to cut, and can go with the rest. Where all go in one, all are cut.
      const alone = apartAlone(await at(['workspaces'], 'readonly', async ({ workspaces: table }) => mine(await ask(table.get(here.id)))));
      for (const one of lump.apart) if (!alone || one.blobs.every(seen)) Object.assign(one, await cutUp(one.blobs));
    }
    const records = os.records.snapshot();
    return { lump, gone, before, records, text: JSON.stringify(records), upTo, from };
  }

  /** Everything of one's own that there was when this was looked at is in. */
  function ownSaved({ upTo, from }) {
    if (upTo === null) return;
    ownChanges = Math.max(ownChanges, upTo);
    ownAt = Math.max(ownAt ?? 0, from);
    retell();
  }

  /** Puts what was looked at in place, and remembers how it stands now. */
  async function keep(looked, later) {
    const { lump, gone, before, records, text } = looked;
    if (lump) doing('saving your work');
    const done = await commit(records, text, lump, gone, later);
    packing = !!done.rest.length;
    ownSaved(looked);
    if (lump) {
      // Somebody's own files count as saved from here on, also while packages are still being written.
      taken = lump.taken;
      savedBytes = done.saved;
      if (!done.rest.length) {
        // What was fetched while this was being written doesn't wait any more.
        waits = gone.filter((one) => !before.some((was) => was.folder === one.folder) || waits.some((is) => is.folder === one.folder));
        left = small ? lump.marks : [];
      }
    }
    if (done.replaced) await whileFree(done.replaced.id, () => workspaces.discard(done.replaced.id)).then(workspaces.changed).catch((error) => console.warn('Files:', error));
    return done;
  }

  let apartRested = 0; // when packages may be written again, after a save of them that took long
  let forced = false; // somebody waits for a save of everything

  /**
   * Writes the packages that have changed, after everything else is in. What is changed meanwhile is saved
   * between two parts of them, and doesn't wait.
   */
  async function writeApart(first) {
    let now = first;
    let rested = 0;
    const own = async () => {
      if (Date.now() < rested) return;
      if (!filesDirty && JSON.stringify(os.records.snapshot()) === lastRecords) return;
      const from = Date.now();
      const had = filesDirty;
      filesDirty = false;
      try {
        now = await look(had);
        if (!now.lump) { await commit(now.records, now.text, null, now.gone); ownSaved(now); now = first; } else { await keep(now, true); first = now; }
        packing = true;
      } catch (error) { filesDirty ||= had; throw error; }
      doing('saving packages');
      rested = Date.now() + pauseAfter(Date.now() - from);
    };
    for (;;) {
      const target = now;
      doing('saving packages');
      for (const one of target.lump.apart) if (!one.list) { Object.assign(one, await cutUp(one.blobs)); await own(); }
      try {
        await ahead(target.lump.apart.flatMap((one) => one.list), own);
      } catch (error) {
        if (!full(error)) throw error;
        // There is no room for the new ones beside the old. In one, the old make room as the new come.
        await sweep();
      }
      // Something newer may have come in between: then that is what has to be completed.
      if (now === target) break;
    }
    // The records as they are now: a newer list of them may be in already.
    const records = os.records.snapshot();
    await keep({ ...now, records, text: JSON.stringify(records) }, false);
  }

  async function write() {
    let withFiles = filesDirty;
    filesDirty = false;
    const everything = forced;
    forced = false;
    let aside = 0;
    let later = null;
    going = { from: Date.now(), total: 0, done: 0, doing: 'looking at the files' };
    let shown = '';
    const showing = setInterval(() => {
      const now = progress();
      if (!now || JSON.stringify(now) === shown) return;
      shown = JSON.stringify(now);
      tell();
    }, 500);
    try {
      if (anew) small = anew = false; // somebody has asked
      let decide = true;
      for (;;) {
        try {
          const first = decide && withFiles;
          if (withFiles) decide = false;
          const now = await look(withFiles, first);
          if (!now.lump && now.text === lastRecords) { ownSaved(now); break; }
          const done = await keep(now, true);
          if (done.rest.length) {
            if (!everything && Date.now() < apartRested) { filesDirty = true; later = apartRested - Date.now(); break; }
            const from = Date.now();
            try { await writeApart(now); } finally { aside = Date.now() - from; }
            apartRested = Date.now() + pauseAfter(aside);
          }
          break;
        } catch (error) {
          if (!full(error) || away) throw error;
          await sweep().catch(() => {});
          if (!withFiles) { withFiles = true; continue; }
          if (!small && ((await fetched.find()).length || (await code.folders([])).length)) { small = true; continue; }
          if (!await giveUpPackages()) throw error;
        }
      }
    } catch (error) {
      filesDirty ||= withFiles;
      forced ||= everything;
      if (!away) {
        unsaved = await changed().then(({ list }) => namesOf(list), (failure) => { console.warn('Files:', failure.message); return unsaved ?? named([]); });
        tell();
      }
      throw error;
    } finally {
      clearInterval(showing);
      going = null;
    }
    const was = unsaved;
    unsaved = null;
    if (was || withFiles || shown) tell();
    if (withFiles) count.soon();
    if (work && !readNote().asked && navigator.storage?.persist) {
      note({ asked: true });
      navigator.storage.persist().then(tell, () => {});
    }
    return { aside, later };
  }

  const saver = createSaver({ write, tell, why });

  // Something may be said differently though `saved` is the same, as when one's own becomes safe during a save.
  let said = '';
  const account = () => { const { own, words: now } = files.state(); return JSON.stringify([own.safe, now]); };
  function retell() {
    if (account() !== said) tell();
  }
  /** While this tab lets go: what the other tab says, and the card here if there is one. */
  let finishing = null;
  function sayFinishing() {
    if (!finishing || away) return; // a tab that was taken over says something else by then
    const { progress: far, own } = files.state();
    finishing(`It is saving${far ? `, ${howFar(far)}` : ''}. ${ownWords(own, packing)}`);
  }

  // Whether everything here is saved, said to the other tabs by holding a lock or not.
  let mark = null; // releases the lock
  let marked = false;
  let asking = 0; // only the last request for the lock keeps it
  function marking() {
    if (!lock) return;
    const unwhole = !away && !whole();
    if (unwhole === marked) return;
    marked = unwhole;
    if (!unwhole) { mark?.(); mark = null; return; }
    const mine = ++asking;
    navigator.locks.request(UNSAVED + here.id, { mode: 'shared' }, () => new Promise((release) => {
      if (!marked || mine !== asking) { release(); return; }
      mark = release;
      tabs.tell();
    })).then(() => tabs.tell(), () => {});
  }
  const whole = () => { const { saved, typed } = files.state(); return saved === 'saved' && !typed.length; };

  /** There is no room beside the last save: its packages go first, and nothing of somebody's own. */
  async function giveUpPackages() {
    return at(['workspaces', 'pieces'], 'readwrite', async (tables) => {
      const now = mine(await ask(tables.workspaces.get(here.id)));
      if (!now.apart?.length && !now.lean) return false;
      const old = keys(now);
      if (now.apart?.length) {
        const gone = asWaits(now.apart);
        const before = (now.waits ?? []).filter((one) => !gone.some((is) => is.folder === one.folder));
        Object.assign(now, { bytes: now.bytes - sum(gone), waits: [...before, ...gone], apart: [] });
      } else {
        const { pieces: list, parts, bytes: size, waits: gone } = now.lean;
        Object.assign(now, { pieces: list, parts, bytes: size, waits: gone, lean: null });
      }
      savedBytes = now.bytes;
      waits = now.waits;
      const kept = keys(now);
      for (const key of old) if (!kept.has(key)) tables.pieces.delete([here.id, key]);
      tables.workspaces.put({ ...now, holder: word });
      return true;
    });
  }

  /** How many files there are is counted now and then, for the list of workspaces. */
  const count = (() => {
    let last = 0;
    let timer = null;
    const now = async () => {
      clearTimeout(timer); timer = null;
      last = Date.now();
      try {
        const files = await disk.count(HOME, SYSTEM);
        await at(['workspaces'], 'readwrite', async ({ workspaces: table }) => { table.put({ ...mine(await ask(table.get(here.id))), files }); });
      } catch { /* the next one will do */ }
    };
    return { now, soon() { timer ??= setTimeout(now, Math.max(500, last + 60000 - Date.now())); }, stop() { clearTimeout(timer); timer = null; } };
  })();

  const changedFiles = () => { filesDirty = true; changes++; saver.touch(); retell(); };
  const worked = () => { work = true; changedFiles(); };

  /** Stops everything and saves, so that another tab or workspace can follow. Fails, and carries on, if it can't be saved. */
  async function finish(show) {
    const saving = saver.on;
    await os.programs.stopAll();
    if (!saving) return;
    finishing = (text) => { tabs.say(text); show?.(text); };
    try {
      filesDirty = true;
      forced = true;
      sayFinishing();
      await saver.save();
    } catch (error) {
      // Taken away meanwhile: its programs run in the other tab now.
      if (error.code === 'ended') throw error;
      os.programs.bringBack({ start: true })?.catch?.(() => {});
      throw wrong('failed', `It couldn't be saved: ${why(error)}`);
    } finally { finishing = null; }
    await Promise.race([count.now(), new Promise((done) => setTimeout(done, 2000))]);
  }

  /** From here on nothing is saved, and the runtime is off. */
  async function close() {
    away = true;
    count.stop();
    await saver.stop();
    await drafts.settled();
    marked = false;
    mark?.();
    mark = null;
    await Promise.race([Promise.resolve(os.runtime.stop()).catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    lock?.release();
    lock = null;
  }

  /** When the workspace has been taken away meanwhile, `lost` says how it stands, and nothing here says otherwise. */
  async function letGo(erase) {
    if (away) return;
    showCard({ title: 'Another tab is taking over', text: erase ? 'Everything is being erased.' : 'The programs here are being stopped, and everything is being saved.', busy: true });
    try {
      if (!erase) await finish((text) => showCard({ title: 'Another tab is taking over', text, busy: true }));
    } catch (error) {
      if (away || error.code === 'ended') return;
      hideCard();
      throw error;
    }
    if (away) return;
    await close();
    showCard(erase
      ? { title: 'Everything was erased', text: 'Another tab has erased all workspaces, accounts and keys in this browser.', buttons: [{ text: 'Start again', main: true, press: () => location.replace(location.pathname) }] }
      : { title: `${here.name} is now open in another tab`, text: `This tab has stopped its programs, saved ${waits.length ? 'your work, without packages that there is no room for,' : 'everything'} and let go. You can close it.`, buttons: [{ text: 'Open it here again', press: () => location.reload() }] });
  }

  /** What a tab that was taken over can still hand out: the files, and what was typed and couldn't be kept. */
  async function salvage() {
    await drafts.settled();
    const { list, all } = await changed();
    const typedOnly = drafts.refused().map(({ path, text }) => ({ path: path.slice(HOME.length + 1), text }));
    const paths = [...new Set([...list.map((one) => one.name), ...typedOnly.map((one) => one.path)])];
    const extra = typedOnly.map(({ path, text }) => ({ name: list.some((one) => one.name === path) ? `${path} (typed)` : path, bytes: new TextEncoder().encode(text) }));
    return { paths, all, blob: paths.length ? await packChanged(os, disk, list, extra) : null };
  }

  /** The workspace was taken away, because this tab didn't answer. */
  async function lost() {
    if (away) return;
    away = true;
    tabs.drop();
    count.stop();
    saver.lost(GONE);
    marked = false;
    mark?.();
    mark = null;
    const say = (which, buttons = []) => showCard({ title: `${here.name} is now open in another tab`, text: `This tab didn't answer, so the other one took over. Nothing from here can be saved any more. ${which}`,
      buttons: [...buttons, { text: 'Open it here again', press: () => location.reload() }] });
    say('What was written here since the last save isn\'t saved. Looking for it.');
    // Looked for and packed before the programs stop, while everything is still there.
    salvaged = salvage();
    try {
      const { paths, all, blob } = await salvaged;
      const { files: some, more } = named(paths);
      unsaved = namesOf(paths.map((name) => ({ name })));
      if (!blob) salvaged = null;
      const list = `${some.join(', ')}${more ? ` and ${more} more` : ''}`;
      say(!blob ? 'No file was changed here since the last save.'
        : all ? `What was written here since the last save isn't saved. Which files that is couldn't be found out, so the download has all your files, without packages: ${list}.`
          : `These changes aren't saved: ${list}. You can still download them.`,
      blob ? [{ text: 'Download what isn\'t saved', main: true, press: () => files.downloadUnsaved().catch(() => {}) }] : []);
      tell();
    } catch (error) {
      // `salvaged` stays as it is, so that pressing for a download says why, too.
      say(`What was written here since the last save isn't saved, and it couldn't be packed for a download: ${why(error)}`);
    }
    await Promise.race([Promise.resolve(os.programs?.stopAll()).catch(() => {}), new Promise((done) => setTimeout(done, 8000))]);
    await Promise.resolve(os.runtime.stop()).catch(() => {});
  }

  /** The app whose folder this is, or `{ all: true }` for the folder of all of them. */
  function appIn(path) {
    const [, id] = /^\/home\/me\/apps(?:\/([^/]+))?$/.exec(path) ?? [null, null];
    if (id === null) return null;
    if (id === undefined) return { all: true };
    const app = os.records.get('apps', id);
    return app ? { id, name: app.name, fixed: id === 'terminal' } : null;
  }

  const tabs = createTabs({ letGo, changed: () => workspaces.reread() });
  const over = new Map();
  const workspaces = createWorkspaces({ os, here, tabs, disk, drafts, waits: () => waits, fetching: () => [...fetching.keys()], tell, save: () => files.save(), finish, close, isGone: () => away, holdsIt: () => !!lock, howHere: () => ({ whole: whole(), saved: saver.state().at }), unsavedPrefix: UNSAVED });
  const actions = createActions(disk, bin, { worked, over, appIn });

  /** The workspace this tab is for, made if it is the very first. */
  const settle = (mode = 'readwrite') => at(['workspaces'], mode, async ({ workspaces: table }) => {
    const rows = await ask(table.getAll());
    const found = rows.find((one) => one.id === here.id);
    if (found) return { found };
    if (asked && here.id === asked) return { missing: rows };
    if (rows.length) return { found: rows.sort((a, b) => (b.opened ?? 0) - (a.opened ?? 0))[0] };
    const made = { id: here.id, name: FIRST, made: Date.now(), opened: 0, saved: null, bytes: 0, files: 0, apps: [], pieces: null, fresh: true };
    if (mode === 'readwrite') table.put(made);
    else unheld = { made: true, was: word };
    return { found: made };
  }).catch((error) => { if (mode === 'readwrite' && full(error)) return settle('readonly'); throw error; });

  /** Writes that this tab has it. With no room, packages go first: what was half written, then those of the last save. */
  async function claim() {
    const hold = () => at(['workspaces'], 'readwrite', async ({ workspaces: table }) => {
      const now = await ask(table.get(here.id));
      if (!now) return null;
      Object.assign(now, { opened: Date.now(), holder: word });
      table.put(now);
      return now;
    });
    const read = () => at(['workspaces'], 'readonly', ({ workspaces: table }) => ask(table.get(here.id)));
    try { return await hold(); } catch (error) { if (!full(error)) throw error; }
    try { await sweep(); return await hold(); } catch (error) { if (!full(error)) throw error; }
    // It opens all the same, without having written anything down.
    const found = await read();
    if (!found) return null;
    unheld = { was: found.holder };
    try { await giveUpPackages(); const held = await hold(); unheld = null; return held; } catch (error) { if (!full(error)) throw error; }
    return read();
  }

  let noRoom = null; // takes away the notice that there was no room to start
  function sayNoRoom() {
    if (!unheld || noRoom) return;
    noRoom = os.desktop?.notice?.({ text: `${NOROOM} Nothing new is saved. Everything that was saved is here to be read and copied. Take a copy, or make room on this computer and Try again.`, bad: true, button: 'Take a copy',
      press: () => workspaces.download().catch((error) => os.desktop.notice({ text: `The copy couldn't be made: ${error.message}`, bad: true })) }) ?? null;
  }

  let missing = null; // the id in the address, while this browser has no workspace of that name

  /** Nothing is opened until the person has chosen. */
  function choose(rows) {
    missing = here.id;
    const pick = (fn) => () => Promise.resolve(fn()).catch((error) => show(error.message));
    const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip,application/zip', onchange: () => picker.files[0] && pick(() => workspaces.bringBack(picker.files[0]))() });
    const show = (why) => showCard({ title: 'That workspace isn\'t here',
      text: `${why ? `${why} ` : ''}The workspace in this address isn't in this browser. Each one lives in the browser that it was made in.`,
      buttons: [...rows.map((row) => ({ text: `Open ${row.name}`, press: pick(() => workspaces.open(row.id)) })),
        { text: 'New workspace', main: true, press: pick(() => workspaces.makeFree()) },
        { text: 'Bring back a copy', press: () => picker.click() }] });
    show();
    return new Promise(() => {}); // choosing loads the page again
  }

  let live = null; // goes to a file in the screen, while it is open
  let typed = '';
  drafts.on(() => { const now = JSON.stringify([drafts.paths(), drafts.unkept()]); if (now !== typed) { typed = now; tell(); } });

  const files = {
    workspace: Object.defineProperties({}, { id: { get: () => here.id, enumerable: true }, name: { get: () => here.name, enumerable: true }, missing: { get: () => missing ?? undefined, enumerable: true } }),
    workspaces,

    begin() {
      onWaiting(tell);
      for (const name of ['read_file', 'write_file', 'delete_file']) os.controls.handle(name, actions[name]);
      os.desktop.screen('files', { title: 'Files', icon: ICON, draw: (element, about) => {
        const { end, show } = drawFiles(element, about, { os, disk, bin, drafts, worked, over, files, appIn });
        live = show;
        return () => { if (live === show) live = null; end(); };
      }, about: 'Everything that is kept here' });
      os.runtime.files.watch(HOME, changedFiles);
      os.records.on(({ kind, id, record }) => {
        if (kind === 'questions') return;
        if (kind === 'apps') code.heard(id, record);
        if (kind === 'programs' && record && saver.on) work = true;
        changes++;
        saver.touch();
        retell();
      });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saver.hurry(); });
      addEventListener('pagehide', () => saver.hurry());
      addEventListener('beforeunload', (event) => {
        // A tab that was taken over asks as long as it holds something that isn't saved.
        // What was typed into a file is kept apart from the saves, and may be refused while they aren't.
        if (away ? !salvaged : files.state().saved !== 'not saved' && !drafts.unkept()) return;
        event.preventDefault();
        event.returnValue = '';
      });
    },

    async lock() {
      if (lock) return;
      const back = await workspaces.clearHalves(asked);
      if (back) here.id = back;
      for (;;) {
        const { found, missing: rows } = await settle();
        if (rows && !back) await choose(rows);
        if (!found) { here.id = kept.last ?? crypto.randomUUID().slice(0, 8); continue; }
        here.id = found.id;
        here.name = found.name;
        const got = await tabs.take(here.id, { name: here.name, make: () => workspaces.makeFree(), others: async () => (await workspaces.list()).filter((one) => one.id !== here.id)
          .map(({ id, name }) => ({ name, open: () => location.assign(workspaces.address(id)) })) });
        row = unheld?.made ? { ...found, holder: word } : await claim();
        if (!row) { got.release(); continue; } // it was deleted while this tab was waiting
        lock = got;
        break;
      }
      here.name = row.name;
      savedBytes = row.saved && row.pieces ? row.bytes : null;
      bytes = savedBytes;
      saver.savedAt(row.saved);
      tabs.hold(here.id);
      lock.lost.then(lost);
      note({ last: here.id });
      history.replaceState(history.state, '', workspaces.address(here.id));
      await drafts.load(here.id);
      tell();
      workspaces.changed();
    },

    async loadFiles() {
      count.stop();
      await saver.stop();
      if (away) throw wrong('ended', GONE);
      let now = await at(['workspaces'], 'readonly', async ({ workspaces: table }) => mine(await ask(table.get(here.id))));
      await sweep().catch((error) => console.warn('Files:', error));
      // Packages of other versions than the rest aren't put back. They are fetched, as `waits` says.
      if (now.apart) now = { ...now, apart: now.apart.filter((one) => !one.behind) };
      small = false; // one save of everything is tried at each start
      left = [];
      packing = false;
      taken = now.taken ?? now.saved ?? 0;
      ownAt = now.taken ?? now.saved;
      // npm's store needs no fetching: it fills again by itself.
      waits = (now.waits ?? []).filter((one) => one.folder !== STORE && !isIn(one.folder, BIN));
      unsaved = null;
      if (now.pieces) {
        const all = [now, ...(now.apart ?? [])].flatMap((one) => one.pieces);
        const blobs = await at(['pieces'], 'readonly', ({ pieces: table }) => Promise.all(all.map(([key]) => ask(table.get([here.id, key])))));
        const missing = blobs.filter((blob, i) => blob?.size !== all[i][1]).length;
        if (missing) throw wrong('failed', `The browser has lost a part of the saved files (${missing} of ${blobs.length} pieces), so they can't be brought back. Nothing was changed.`);
        // The runtime gets back the Blobs that it gave. A save from before there were several is one.
        let next = 0;
        const some = (one) => blobs.slice(next, next += one.pieces.length);
        const joined = (one) => {
          const own = some(one);
          let from = 0;
          return one.parts ? one.parts.map((long) => new Blob(own.slice(from, from += long))) : [new Blob(own)];
        };
        const whole = joined(now);
        const apart = (now.apart ?? []).map((one) => ({ folder: one.folder, pieces: joined(one) }));
        const back = await disk.guarded(os.runtime.restore(now.apart ? { pieces: whole, apart } : now.parts ? whole : whole[0]));
        taken = Date.now(); // what was just put back has new times, and is what is saved
        if (back?.older) await workspaces.keepAsItWas(now, blobs.slice(0, now.pieces.length));
      } else if (now.zip) {
        await at(['workspaces'], 'readwrite', async ({ workspaces: table }) => { table.put({ ...mine(await ask(table.get(here.id))), tried: true }); })
          .catch((error) => { if (!full(error)) throw error; });
        try { await unpack(os, disk, now.zip); } catch (error) {
          await workspaces.giveUp(now);
          throw wrong('failed', `${now.name} couldn't be brought back: ${error.message} Nothing else was changed, and reloading opens the workspace from before.`);
        }
      }
      filesDirty = true;
    },

    async loadRecords() {
      const records = await at(['records'], 'readonly', ({ records: table }) => ask(table.get(here.id)));
      if (records) os.records.load(records);
      return { welcome: !!row.fresh && !records, strange: !!row.zip };
    },

    async startSaving() {
      if (away || saver.on) return;
      filesDirty = true;
      lastRecords = '';
      code.begin();
      saver.start().catch(() => {});
      sayNoRoom();
      bin.clean().catch(() => {});
      if (row?.fetchNow) fetchLeftOut().catch((error) => console.warn('Files:', error));
    },

    async save() {
      if (away) throw wrong('ended', GONE);
      filesDirty = true;
      forced = true;
      try { await saver.save(); } catch (error) { throw wrong(error.code === 'ended' ? 'ended' : 'failed', `It couldn't be saved. ${why(error)}`); }
      bin.clean().catch(() => {});
    },

    /** `typed` has the files into which something was typed that nobody has saved. */
    state() {
      const state = saver.state();
      // Before saving has begun, a copy that was brought back, and what somebody did meanwhile, isn't saved.
      let saved = state.saved === 'saved' && !saver.on && (row?.zip || work) ? 'saving' : state.saved;
      // What has never been saved isn't called saved.
      if (saved === 'saved' && !saver.on && !state.at) saved = 'saving';
      if (unheld && !away) saved = 'not saved';
      else if (saved === 'saved' && waits.length) saved = 'without packages';
      if (saved === 'not saved') state.why ??= NOROOM;
      const blocked = waitsFor();
      // While the person hasn't decided what to open, there is nothing here that could be lost.
      const unopened = !!blocked && !lock;
      if (unopened) saved = 'saved';
      const unkept = drafts.unkept();
      // Before saving begins, what is here is what was saved, unless somebody has done something since.
      const safe = unopened || !away && !unheld && !unkept && (!saver.on && !work && !row?.zip ? !!state.at : ownChanges >= changes);
      const now = { ...state, saved, progress: progress(), typed: drafts.paths(), bytes, savedBytes, waits: waits.map((one) => ({ ...one })), unsaved: state.why ? unsaved ?? { files: [], more: 0 } : null, own: { safe, at: ownAt }, blocked };
      now.words = words(now, { packages: packing, unkept, unopened, appName: (id) => os.records?.get('apps', id)?.name });
      return now;
    },

    /**
     * Whether all of an app was saved, and how much of it waits: done when the first save after installing it is.
     */
    async keeps(app) {
      let failed = false;
      await files.save().catch(() => { failed = true; });
      const mine = waits.filter((one) => one.app === app);
      return { kept: !failed && !mine.length, bytes: sum(mine) };
    },

    /** Saves everything at once, packages too. */
    async tryAgain() {
      // One of everything is tried again, by the next save that begins.
      anew = true;
      await files.save();
    },

    /**
     * Hands over a .zip of the files that are new or different since the last good save. It is never silent: whatever
     * happens, a notice says it. It works too in a tab that was taken over, whose runtime is off by then.
     */
    async downloadUnsaved() {
      const note = (text, bad) => os.desktop?.notice?.({ text, ...(bad && { bad }) });
      const meanwhile = note('Looking for what isn\'t saved');
      try {
        let found = away ? await salvaged : null;
        if (!found) {
          if (away) return note('No file was changed here since the last save.');
          const { list, all } = await changed();
          found = { all, blob: list.length ? await packChanged(os, disk, list) : null };
        }
        if (!found.blob) return note(found.all ? 'There is no file of yours to download.' : 'No file is new or different since the last save.');
        hand(found.blob, zipName());
        note(`Handed \`${zipName()}\` to this device.${found.all ? ` ${UNSURE}` : ''}`);
      } catch (error) {
        const failure = `What isn't saved couldn't be downloaded: ${why(error)}`;
        note(failure, true);
        throw wrong('failed', failure);
      } finally { meanwhile?.(); }
    },

    /**
     * Gets the packages of a folder that wasn't saved, and is done when they are there. Several who ask share one
     * fetch. When `signal` is aborted this one stops waiting, and the fetch stops once nobody else waits for it.
     */
    fetchAgain(folder, onStage, { signal } = {}) {
      const one = waits.find((wait) => [folder, `${folder}/node_modules`].includes(wait.folder))
        // An app's code is waited for at the app's own folder, also by who asks for its packages.
        ?? waits.find((wait) => wait.code && folder === `${wait.folder}/node_modules`);
      if (!one || one.folder === STORE) return Promise.resolve();
      if (signal?.aborted) return Promise.reject(stopped());
      let job = fetching.get(one.folder);
      // One that is stopping is let end, and then it begins anew.
      if (job?.stop.signal.aborted) return job.done.catch(() => {}).then(() => files.fetchAgain(folder, onStage, { signal }));
      if (!job) {
        const stages = new Set();
        const stop = new AbortController();
        job = { stages, stop, wanted: 0 };
        fetching.set(one.folder, job);
        const stage = (text) => { for (const fn of stages) fn?.(text); };
        job.done = (one.code ? code.fetching(one.app).then(() => again.fetch(one, stage, fetched.fetch, stop.signal)) : fetched.fetch(one.folder, stage, stop.signal))
          .then(() => { fetching.delete(one.folder); waits = waits.filter((wait) => wait.folder !== one.folder); },
            (error) => { fetching.delete(one.folder); throw error; })
          .finally(() => { if (one.code) code.fetched(one.app); changedFiles(); tell(); });
      }
      job.wanted++;
      job.stages.add(onStage);
      onStage?.(one.code ? 'Fetching it again' : 'Fetching its packages again');
      if (!signal) return job.done;
      const current = job;
      return new Promise((done, fail) => {
        const leave = () => {
          current.stages.delete(onStage);
          if (--current.wanted) return fail(stopped());
          // The last one: it fails only once nothing half is left.
          current.stop.abort();
          current.done.then(done, fail);
        };
        signal.addEventListener('abort', leave, { once: true });
        current.done.then(done, fail).finally(() => signal.removeEventListener('abort', leave));
      });
    },
    /** Shows a file in the Files screen that is open, whatever it shows now. */
    show: (path) => live?.(path),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    persisted: async () => (navigator.storage?.persisted ? navigator.storage.persisted() : false),
  };
  return files;
}
