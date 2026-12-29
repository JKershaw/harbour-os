// Built from canon/harbour-os/settings.md ("Workspaces", "This workspace"). The list of workspaces, and
// what can be done with them. Settings draws it.

import { all, ask, at } from './store.js';
import { heldIds, whileFree } from './tabs.js';
import { check, clean, hand, holdings, inNumbers, packWorkspace, readCopy } from './carry.js';
import { wrong } from './paths.js';

export const FIRST = 'My workspace';
const NOTE = 'harbour-os-3-files';

/** The small note in localStorage. */
export function readNote() {
  try { return JSON.parse(localStorage.getItem(NOTE)) ?? {}; } catch { return {}; }
}
export function note(more) {
  try { localStorage.setItem(NOTE, JSON.stringify({ ...readNote(), ...more })); } catch { /* it is only a copy */ }
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function free(name, rows) {
  for (let i = 1; ; i++) {
    const next = i === 1 ? name : `${name} ${i}`;
    if (!rows.some((row) => same(row.name, next))) return next;
  }
}

export function createWorkspaces({ os, here, tabs, disk, drafts, waits, fetching, tell, save, finish, close, isGone, holdsIt, howHere, unsavedPrefix }) {
  const address = (id) => { const url = new URL(location.href); url.search = `?workspace=${encodeURIComponent(id)}`; url.hash = ''; return url.href; };

  const named = (name, rows, but) => {
    const text = String(name ?? '').trim().replace(/\s+/g, ' ');
    if (!text) throw wrong('bad_input', 'A workspace needs a name.');
    if (text.length > 60) throw wrong('bad_input', 'That name is too long. 60 letters is the most.');
    if (rows.some((row) => row.id !== but && same(row.name, text))) throw wrong('bad_input', `There is already a workspace called "${text}".`);
    return text;
  };

  /** The names may have changed, here or in another tab. */
  async function reread() {
    const rows = await at(['workspaces'], 'readonly', ({ workspaces: table }) => ask(table.getAll())).catch(() => null);
    if (!rows) return;
    note({ names: Object.fromEntries(rows.map((row) => [row.id, row.name])) });
    here.name = rows.find((row) => row.id === here.id)?.name ?? here.name;
    tell();
  }
  const changed = async () => { tabs.tell(); await reread(); };

  /** The version before this one can't read what we save. So a copy stays for it, the first time. */
  async function keepAsItWas(row, blobs) {
    try {
      const id = crypto.randomUUID().slice(0, 8);
      await at(['workspaces', 'records', 'pieces'], 'readwrite', async (tables) => {
        const rows = await ask(tables.workspaces.getAll());
        const records = await ask(tables.records.get(row.id));
          tables.workspaces.put({ ...row, id, name: free(`${row.name} (before the new runtime)`, rows), holder: null, opened: 0, lean: null });
        if (records) tables.records.put(records, id);
        row.pieces.forEach(([key], i) => tables.pieces.put(blobs[i], [id, key]));
      });
      await changed();
    } catch (error) {
      console.warn('Files:', error);
      const reason = error?.name === 'QuotaExceededError' ? `There is no room for a copy of ${row.name} as it was.` : `A copy of ${row.name} as it was couldn't be made: ${error?.message ?? error}.`;
      os.desktop?.notice?.({ text: `${reason} Once it is saved here, the version of Harbour OS before this one can't open it any more.`, bad: true });
    }
  }

  /** Takes a workspace out, whatever it is. */
  async function discard(id) {
    await at(['workspaces', 'records', 'pieces', 'drafts'], 'readwrite', (tables) => {
      tables.workspaces.delete(id);
      tables.records.delete(id);
      tables.pieces.delete(all(id));
      tables.drafts.delete(all(id));
    });
    await os.permissions?.secrets?.drop?.(id);
  }

  async function add(fields, wanted, exact) {
    const id = crypto.randomUUID().slice(0, 8);
    await at(['workspaces', 'records', 'drafts'], 'readwrite', async (tables) => {
      const rows = await ask(tables.workspaces.getAll());
      const { records, drafts: typed, ...rest } = fields;
      const name = exact ? named(wanted, rows) : free(wanted, rows);
      tables.workspaces.put({ id, name, made: Date.now(), opened: 0, saved: null, bytes: 0, files: 0, apps: [], pieces: null, fresh: false, ...rest });
      if (records) tables.records.put(records, id);
      for (const { path, text, base, at: time } of typed ?? []) tables.drafts.put({ text, base: String(base), at: Number(time) || Date.now() }, [id, path]);
    });
    await changed();
    return id;
  }

  const workspaces = {
    async list() {
      const [[rows, typed], held, { held: locks }] = await Promise.all([
        at(['workspaces', 'drafts'], 'readonly', ({ workspaces: table, drafts: texts }) => Promise.all([ask(table.getAll()), ask(texts.getAllKeys())])), heldIds(), navigator.locks.query()]);
      // What was typed and not saved counts too, and what another tab says of its own.
      const unsaved = new Set([...typed.map((key) => key[0]), ...locks.filter((one) => one.name.startsWith(unsavedPrefix)).map((one) => one.name.slice(unsavedPrefix.length))]);
      return rows.sort((a, b) => a.made - b.made).map(({ id, name, bytes, files, apps, opened, saved, waits: left, running }) => {
        const open = id === here.id && holdsIt() ? 'here' : held.has(id) ? 'elsewhere' : null;
        // Of the one that is open here, the same account as everywhere else is given.
        const now = open === 'here' ? howHere() : { whole: !!saved && !left?.length && !unsaved.has(id), saved };
        return { id, name, bytes, files, apps, opened, saved: now.saved, whole: now.whole, running: running ?? [], open };
      });
    },

    /** Another one with the same files, apps, windows and settings. It isn't opened, and its apps are allowed nothing. */
    async duplicate(id) {
      if (id === here.id && holdsIt()) await save();
      const next = crypto.randomUUID().slice(0, 8);
      try {
        await at(['workspaces', 'records', 'pieces', 'drafts'], 'readwrite', async (tables) => {
          const rows = await ask(tables.workspaces.getAll());
          const row = rows.find((one) => one.id === id);
          if (!row) throw wrong('not_found', 'That workspace isn\'t there any more.');
          const [records, keys, pieces, typedAt, typed] = await Promise.all([ask(tables.records.get(id)), ask(tables.pieces.getAllKeys(all(id))), ask(tables.pieces.getAll(all(id))), ask(tables.drafts.getAllKeys(all(id))), ask(tables.drafts.getAll(all(id)))]);
          tables.workspaces.put({ ...row, id: next, name: free(`${row.name} copy`, rows), made: Date.now(), opened: 0, holder: null, fresh: false });
          if (records) tables.records.put(clean(records), next);
          keys.forEach((key, i) => tables.pieces.put(pieces[i], [next, key[1]]));
          typedAt.forEach((key, i) => tables.drafts.put(typed[i], [next, key[1]]));
        });
      } catch (error) {
        throw error?.name === 'QuotaExceededError' ? wrong('failed', 'There is no room for a copy of it, so none was made.') : error;
      }
      await changed();
      return { id: next };
    },

    async make(name) {
      const id = await add({}, name, true);
      try { await workspaces.open(id); } catch (error) { await discard(id); await changed(); throw error; }
      return { id };
    },

    /** A new one under a name that is free, for a card on which no name can be typed. */
    async makeFree() {
      const id = await add({ fresh: false }, 'New workspace', false);
      await workspaces.open(id);
      return { id };
    },

    async open(id) {
      if (id === here.id && holdsIt()) return;
      if (!(await workspaces.list()).some((one) => one.id === id)) throw wrong('not_found', 'That workspace isn\'t there any more.');
      if (!isGone() && holdsIt()) { await finish(); tabs.drop(); await close(); }
      note({ last: id });
      location.assign(address(id));
    },

    async rename(id, name) {
      await at(['workspaces'], 'readwrite', async ({ workspaces: table }) => {
        const rows = await ask(table.getAll());
        const row = rows.find((one) => one.id === id);
        if (!row) throw wrong('not_found', 'That workspace isn\'t there any more.');
        table.put({ ...row, name: named(name, rows, id) });
      });
      await changed();
    },

    async remove(id) {
      if (id === here.id) throw wrong('not_allowed', 'The workspace that is open can\'t be deleted. Open another one first.');
      if (!await whileFree(id, () => discard(id))) throw wrong('not_allowed', 'That workspace is open in another tab, so it can\'t be deleted. Close that tab first.');
      await changed();
    },

    /** Every workspace, account and key, and the small AI. Then it starts as on the first visit. */
    async erase() {
      const others = [...await heldIds()].filter((id) => id !== here.id);
      const locks = await Promise.all(others.map((id) => tabs.wrest(id)));
      await os.programs.stopAll();
      tabs.drop();
      await close();
      await at(['workspaces', 'records', 'pieces', 'drafts'], 'readwrite', (tables) => { for (const table of Object.values(tables)) table.clear(); });
      const also = await Promise.allSettled([os.permissions?.secrets?.clear?.(), os.assistant?.removeSmall?.()]);
      const kept = also.find((one) => one.status === 'rejected');
      for (const key of Object.keys(localStorage)) if (key.startsWith('harbour-os-3')) localStorage.removeItem(key);
      for (const lock of locks) lock?.release();
      tabs.tell();
      if (kept) throw wrong('failed', `The workspaces are erased, but not everything else: ${kept.reason?.message ?? kept.reason} Reload the page and erase once more.`);
      location.assign(location.pathname);
    },

    /** What a copy would hold, told before it is made. */
    async whatIsIn({ kind = 'all' } = {}) {
      return inNumbers(await holdings(os, disk, { kind, waits: waits(), fetching: fetching() }));
    },

    /** What is in a copy, told before it is brought back. */
    read: (blob) => readCopy(blob),

    /**
     * Hands the person a .zip of this workspace. A function alone is `onStage`, as Settings calls it.
     * @returns {Promise<{ name: string, bytes: number }>}
     */
    async download(how = {}) {
      const { kind = 'all', onStage } = typeof how === 'function' ? { onStage: how } : how;
      const zip = await packWorkspace(os, disk, { name: here.name, drafts: drafts.list(), waits: waits(), fetching: fetching(), kind }, onStage);
      const day = new Date();
      const name = `${here.name.replace(/[\\/:*?"<>|]/g, '-')} ${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.zip`;
      hand(zip, name);
      onStage?.('Done');
      return { name, bytes: zip.size };
    },

    /** Reads a .zip into a new workspace, or in place of this one, and opens it. */
    async bringBack(blob, { instead = false, onStage } = {}) {
      const { name, records, drafts: typed, waits: waiting, files, kind, connect } = await check(blob, onStage);
      onStage?.('Keeping the file');
      const apps = records.apps.map((app) => app.name ?? app.id);
      const back = holdsIt() ? here.id : readNote().last;
      const id = await add({ zip: blob, waits: waiting, records, drafts: typed, files, apps, bytes: blob.size, back, connect, fetchNow: kind === 'own', ...(instead ? { replaces: here.id } : {}) },
        name.trim().slice(0, 50) || 'Brought back', false).catch((error) => {
        throw error?.name === 'QuotaExceededError' ? wrong('failed', 'There is no room for it. The disk is probably full, or the browser gives this page no more.') : error;
      });
      onStage?.('Opening it');
      try { await workspaces.open(id); } catch (error) { await discard(id); await changed(); throw error; }
      return { id };
    },
  };

  /** What was half brought back when a tab was closed is cleared away. `keep` is the one that is being opened now. */
  async function clearHalves(keep) {
    const rows = await at(['workspaces'], 'readonly', ({ workspaces: table }) => ask(table.getAll()));
    let back = null;
    for (const row of rows) {
      // One that was never begun may be on its way to being opened this very moment.
      if (!row.zip || (!row.tried && (row.id === keep || Date.now() - row.made < 60000))) continue;
      if (await whileFree(row.id, () => discard(row.id)) && row.id === keep) back = row.back ?? null;
    }
    return back;
  }

  return Object.assign(workspaces, {
    address, reread, changed, discard, keepAsItWas, clearHalves,
    /** A .zip couldn't be put in place: the workspace from before is the one to open. */
    async giveUp(row) {
      await discard(row.id);
      note({ last: row.back });
      history.replaceState(history.state, '', row.back ? address(row.back) : location.pathname);
      await changed();
    },
  });
}
