// Built from canon/harbour-os/files.md ("The Files screen"). What was typed and not saved. It is written to
// the browser at once, and not with the next save, so that a reload a moment later loses nothing.

import { all, ask, at } from './store.js';
import { isIn } from './paths.js';

/** @typedef {{ text: string, base: string, at: number }} Draft `base` is the hash of the file it was typed into. */

/** @param {string} holder The word of this tab. Once another tab has the workspace, nothing is written from here. */
export function createDrafts(holder, mayWrite = (row) => row?.holder === holder) {
  let id = null;
  /** @type {Map<string, Draft>} */
  let drafts = new Map();
  const waiting = new Set();
  const listeners = new Set();
  let writing = null;
  const unkept = new Set(); // paths whose text the browser didn't take
  const refused = new Map(); // path → text: typed here, and not to be kept

  const write = () => {
    writing ??= (async () => {
      while (waiting.size) {
        const paths = [...waiting];
        waiting.clear();
        await at(['drafts', 'workspaces'], 'readwrite', async ({ drafts: table, workspaces }) => {
          const row = await ask(workspaces.get(id));
          for (const path of paths) {
            const draft = drafts.get(path);
            if (!mayWrite(row)) { if (draft) { refused.set(path, draft.text); unkept.add(path); } continue; }
            if (draft) table.put(draft, [id, path]); else table.delete([id, path]);
          }
        }).then(() => { for (const path of paths) if (!refused.has(path)) unkept.delete(path); }, (error) => {
          console.warn('Files: what was typed could not be kept', error);
          for (const path of paths) if (drafts.has(path)) unkept.add(path);
        });
      }
      writing = null;
    })();
    return writing;
  };
  const changed = (path, from) => { waiting.add(path); if (id) write(); for (const fn of listeners) fn(path, from); };

  return {
    async load(workspace) {
      id = workspace;
      const found = new Map();
      await at(['drafts'], 'readonly', async ({ drafts: table }) => {
        const [keys, values] = await Promise.all([ask(table.getAllKeys(all(id))), ask(table.getAll(all(id)))]);
        keys.forEach((key, i) => found.set(key[1], values[i]));
      });
      drafts = found;
    },
    get: (path) => drafts.get(path),
    set(path, text, base, from) { drafts.set(path, { text, base, at: Date.now() }); changed(path, from); },
    drop(path, from) { if (drafts.delete(path)) changed(path, from); },
    /** Something was renamed, and what was typed into it goes along. */
    move(from, to) {
      for (const [path, draft] of [...drafts]) if (isIn(path, from)) {
        drafts.delete(path); changed(path);
        drafts.set(to + path.slice(from.length), draft); changed(to + path.slice(from.length));
      }
    },
    paths: () => [...drafts.keys()],
    /** Whether something typed is only in this page, so that closing it would lose it. */
    unkept: () => [...unkept].some((path) => drafts.has(path)),
    /** Tries once more to keep what the browser didn't take. */
    again() { for (const path of unkept) { refused.delete(path); waiting.add(path); } if (id && waiting.size) write(); },
    refused: () => [...refused].map(([path, text]) => ({ path, text })),
    list: () => [...drafts].map(([path, draft]) => ({ path, ...draft })),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    settled: () => writing ?? Promise.resolve(),
  };
}
