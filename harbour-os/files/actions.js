// Built from canon/harbour-os/controls.md: `read_file`, `write_file` and `delete_file`.

import { HOME, SYSTEM, full, isIn, nameOf, size, wrong } from './paths.js';
import { hash } from './pieces.js';
import { asText, whatIs } from './kinds.js';

/**
 * @param {{ worked: () => void, appIn?: (path: string) => object | null, over: Map<string, string | null> }} needs `over` is for the Files screen: the hash
 *   of the file that what was typed is meant to replace, or null when nothing should be there. If there is
 *   something else, nothing is written, and the error has `changed`.
 */
export function createActions(disk, bin, { worked, over, appIn = () => null }) {
  /** What each AI or script wrote last: who and path, and the hash of the text. */
  const wrote = new Map();
  const key = (from, path) => `${from?.by ?? 'script'} ${from?.name ?? ''} ${path}`;
  // Two writes to one file at the same moment would each take the other's half for the old one.
  let queue = Promise.resolve();
  const inTurn = (fn) => (input, from) => (queue = queue.catch(() => {}).then(() => fn(input, from)));

  return {
    async read_file({ path: given }) {
      const path = full(given);
      const { bytes, items } = await disk.look(path);
      if (items) return { items: items.map(({ name, folder }) => ({ name, folder })) };
      const text = asText(bytes);
      if (text === null) throw wrong('failed', `\`${path}\` isn't text. ${whatIs(nameOf(path), bytes).about}, ${size(bytes.length)}.`);
      return { text };
    },

    write_file: inTurn(async ({ path: given, text }, from) => {
      const path = full(given);
      if (path === HOME || /\/\s*$/.test(given)) throw wrong('bad_input', `\`${path}\` is a folder. The path has to end with the name of a file.`);
      if (isIn(path, SYSTEM)) throw wrong('not_allowed', `\`${SYSTEM}\` holds the system's own commands. It is made afresh at every start, so nothing can be kept there.`);
      const bytes = new TextEncoder().encode(text);
      if (over.has(path)) {
        const meant = over.get(path);
        over.delete(path);
        const now = await disk.kind(path) && await hash((await disk.look(path)).bytes ?? new Uint8Array());
        if (now !== meant) throw Object.assign(wrong('failed', now ? `There is something else in \`${path}\` now.` : `\`${path}\` isn't there any more.`), { changed: true });
      }
      if (from?.by !== 'person' && await disk.kind(path)) {
        const old = await disk.look(path).catch((error) => { if (error.code === 'not_found') return { bytes: new Uint8Array() }; throw error; });
        if (old.items) throw wrong('bad_input', `\`${path}\` is a folder, so no file can be written there.`);
        const before = await hash(old.bytes);
        if (wrote.get(key(from, path)) !== before && before !== await hash(bytes)) await bin.copy(path, old.bytes);
      }
      await disk.write(path, bytes);
      if (from?.by !== 'person') wrote.set(key(from, path), await hash(bytes));
      worked();
      return {};
    }),

    delete_file: inTurn(async ({ path: given }) => {
      const path = full(given);
      const app = appIn(path);
      // It would leave the app half there. Uninstalling asks, stops its programs and takes all of it away.
      if (app) throw wrong('not_allowed', app.fixed ? `\`${path}\` belongs to Harbour OS and can't be deleted.` : app.all ? `\`${path}\` holds all your apps. Uninstall those you don't want, one by one.` : `\`${path}\` is the folder of the app ${app.name}. Use \`uninstall\` with \`${app.id}\`, and everything of it goes.`);
      await bin.put(path);
      worked();
      return {};
    }),
  };
}
