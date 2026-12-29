// Built from canon/harbour-os/runtime.md. The runtime's files, with errors that say what to do next.

import { folderOf, nameOf, inOrder, short, wrong, HOME } from './paths.js';

export function createDisk(os) {
  const guarded = (promise) => os.programs?.guard ? os.programs.guard(promise) : promise;

  const say = (error, path) => {
    const what = short(path);
    switch (error?.code) {
      case 'ENOENT': return wrong('not_found', `There is no file or folder \`${path}\`.`);
      case 'EISDIR': return wrong('bad_input', `\`${path}\` is a folder.`);
      case 'ENOTDIR': return wrong('bad_input', `Part of \`${path}\` is a file and not a folder.`);
      case 'EEXIST': return wrong('bad_input', `There is already something called \`${path}\`.`);
      case 'ENOSPC': return wrong('failed', `There is no room left for ${what}.`);
      case 'EACCES': case 'EPERM': return wrong('failed', `The runtime doesn't allow that for \`${path}\`.`);
      default: return /^[a-z_]+$/.test(error?.code ?? '') ? error : wrong('failed', `${what}: ${error?.message ?? error}`);
    }
  };
  const call = (name) => async (path, more) => {
    try { return await guarded(os.runtime.files[name](path, more)); } catch (error) { throw say(error, path); }
  };

  const disk = {
    guarded,
    read: call('read'),
    write: call('write'),
    list: call('list'),
    makeFolder: call('makeFolder'),
    rename: call('rename'),
    remove: call('remove'),
    watch: (path, fn) => os.runtime.files.watch(path, fn),

    /** `folder`, `file`, or null when nothing is there. */
    async kind(path) {
      if (path === HOME) return 'folder';
      let items;
      try { items = await disk.list(folderOf(path)); } catch (error) {
        if (error.code === 'not_found' || error.code === 'bad_input') return null;
        throw error;
      }
      const item = items.find((one) => one.name === nameOf(path));
      if (!item) return null;
      return item.folder ? 'folder' : 'file';
    },

    /** The bytes of a file, or `{ items }` when it is a folder or a link to one. */
    async look(path) {
      const kind = await disk.kind(path);
      if (!kind) throw await disk.missing(path);
      if (kind === 'file') {
        try {
          const bytes = await disk.read(path);
          if (bytes?.length) return { bytes };
          // A link to a folder reads as nothing.
          const items = await disk.list(path).catch(() => null);
          return items ? { items: inOrder(items) } : { bytes: bytes ?? new Uint8Array() };
        } catch (error) {
          const items = await disk.list(path).catch(() => null);
          if (items) return { items: inOrder(items) };
          throw error.code === 'not_found' ? wrong('not_found', `\`${path}\` is a link to something that isn't there.`) : error;
        }
      }
      return { items: inOrder(await disk.list(path)) };
    },

    /** An error that says what there is instead. */
    async missing(path) {
      let folder = folderOf(path);
      let items = null;
      while (!(items = await disk.list(folder).catch(() => null)) && folder !== HOME) folder = folderOf(folder);
      const names = inOrder(items ?? []).map((one) => one.name + (one.folder ? '/' : ''));
      const there = !names.length ? `\`${folder}\` is empty.`
        : `In \`${folder}\` there are: ${names.slice(0, 20).join(', ')}${names.length > 20 ? ` and ${names.length - 20} more` : ''}.`;
      return wrong('not_found', `There is no \`${path}\`. ${there}`);
    },

    /** How many files there are under a folder, without the system's own. */
    async count(folder, leaveOut) {
      let files = 0;
      let level = [folder];
      while (level.length) {
        const next = [];
        for (let i = 0; i < level.length; i += 32) {
          await Promise.all(level.slice(i, i + 32).map(async (here) => {
            for (const one of await disk.list(here).catch(() => [])) {
              const path = `${here}/${one.name}`;
              if (path === leaveOut) continue;
              if (one.folder) next.push(path); else files++;
            }
          }));
        }
        level = next;
      }
      return files;
    },
  };
  return disk;
}
