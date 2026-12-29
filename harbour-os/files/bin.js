// Built from canon/harbour-os/files.md ("The Files screen"). The bin is a folder in the home folder, so it
// is saved with everything else. /home/me/.harbour-bin/ID.json says what was deleted, from where and when,
// and /home/me/.harbour-bin/ID/NAME is the thing itself.

import { BIN, HOME, SYSTEM, folderOf, freeName, isIn, join, nameOf, wrong } from './paths.js';

const DAYS = 30;
const code = (value) => new TextEncoder().encode(value);

export function createBin(disk, now = Date.now) {
  let cleaned = 0;
  const known = new Map(); // what an ID.json says never changes
  const start = async (path, folder) => {
    const id = `${now()}-${Math.random().toString(36).slice(2, 8)}`;
    await disk.write(`${BIN}/${id}.json`, code(JSON.stringify({ path, at: now(), folder })));
    return id;
  };
  const undo = (id) => disk.remove(`${BIN}/${id}.json`).catch(() => {});

  const bin = {
    /** Moves something into the bin. @returns {Promise<string>} its id there. */
    async put(path) {
      if (path === HOME) throw wrong('not_allowed', 'The home folder itself can\'t be deleted.');
      if (isIn(path, SYSTEM)) throw wrong('not_allowed', `\`${SYSTEM}\` holds the system's own commands. It is made afresh at every start.`);
      if (isIn(path, BIN)) throw wrong('not_allowed', `That is in the bin already. What is in it goes after ${DAYS} days, or when the person empties it in Files.`);
      const kind = await disk.kind(path);
      if (!kind) throw await disk.missing(path);
      const id = await start(path, kind === 'folder');
      try {
        await disk.makeFolder(`${BIN}/${id}`);
        await disk.rename(path, `${BIN}/${id}/${nameOf(path)}`);
      } catch (error) { await undo(id); throw error; }
      return id;
    },
    /** Puts a copy into the bin and leaves the file, with its marks, where it is. */
    async copy(path, bytes) {
      const id = await start(path, false);
      try { await disk.write(`${BIN}/${id}/${nameOf(path)}`, bytes); } catch (error) { await undo(id); throw error; }
      return id;
    },
    /** What is in it, newest first: `{ id, path, at, folder }`. */
    async list() {
      const items = await disk.list(BIN).catch(() => []);
      const found = await Promise.all(items.filter((one) => !one.folder && one.name.endsWith('.json')).map(async ({ name }) => {
        if (known.has(name)) return known.get(name);
        try {
          const about = JSON.parse(new TextDecoder().decode(await disk.read(`${BIN}/${name}`)));
          if (typeof about.path !== 'string' || typeof about.at !== 'number') return null;
          known.set(name, { ...about, id: name.slice(0, -5) });
          return known.get(name);
        } catch { return null; }
      }));
      return found.filter(Boolean).sort((a, b) => b.at - a.at);
    },
    /** @returns {Promise<string>} the path it has now. It gets another name if the old one is taken. */
    async back(id) {
      const about = (await bin.list()).find((one) => one.id === id);
      if (!about) throw wrong('not_found', 'That isn\'t in the bin any more.');
      const folder = isIn(about.path, HOME) ? folderOf(about.path) : HOME;
      const items = await disk.list(folder).catch(async () => { await disk.makeFolder(folder); return []; });
      const path = join(folder, freeName(nameOf(about.path), new Set(items.map((one) => one.name))));
      await disk.rename(`${BIN}/${id}/${nameOf(about.path)}`, path);
      await bin.remove(id);
      return path;
    },
    async remove(id) {
      await disk.remove(`${BIN}/${id}`).catch((error) => { if (error.code !== 'not_found') throw error; });
      await undo(id);
    },
    empty: () => disk.remove(BIN).catch((error) => { if (error.code !== 'not_found') throw error; }),
    /** Lets go of what has been in it for 30 days. Looks at most once an hour. */
    async clean() {
      if (now() - cleaned < 3600e3) return;
      cleaned = now();
      for (const one of await bin.list()) if (now() - one.at > DAYS * 864e5) await bin.remove(one.id);
    },
  };
  return bin;
}
