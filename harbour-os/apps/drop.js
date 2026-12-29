// Built from canon/harbour-os/apps.md, "The store": "a folder or single file dropped in from the real computer".

import { problem } from './errors.js';
import { DROPPED } from './source.js';

/** What makes a folder large and is fetched again anyway. */
const LEAVE = new Set(['node_modules', '.git', '.DS_Store', '.harbour-app']);

/** @typedef {{ name: string, files: { path: string, file: File }[], folder: boolean }} Dropped */

/** @returns {Promise<Dropped>} */
export async function fromDrop(transfer) {
  // The list is empty as soon as this function has paused, so everything is taken out of it at once.
  const entries = [...transfer.items].filter((item) => item.kind === 'file').map((item) => item.webkitGetAsEntry?.() ?? item.getAsFile());
  if (entries.length !== 1 || !entries[0]) throw problem('bad_input', 'Drop one folder or one file at a time.');
  const [entry] = entries;
  if (entry instanceof File) return fromFiles([entry]);
  if (entry.isFile) return fromFiles([await new Promise((done, fail) => { entry.file(done, fail); })]);
  const files = [];
  const walk = async (folder, path) => {
    const reader = folder.createReader();
    for (;;) {
      // It gives 100 at a time.
      const some = await new Promise((done, fail) => { reader.readEntries(done, fail); });
      if (!some.length) return;
      for (const one of some) {
        if (LEAVE.has(one.name)) continue;
        if (one.isDirectory) await walk(one, `${path}${one.name}/`);
        else files.push({ path: path + one.name, file: await new Promise((done, fail) => { one.file(done, fail); }) });
      }
    }
  };
  await walk(entry, '');
  if (!files.length) throw problem('bad_input', `The folder ${entry.name} is empty.`);
  return { name: entry.name, files, folder: true };
}

/** From the browser's own window for choosing files or a folder. */
export function fromFiles(list) {
  const all = [...list];
  if (!all.length) return null;
  const inFolder = all[0].webkitRelativePath;
  if (!inFolder) return { name: all[0].name, files: [{ path: '', file: all[0] }], folder: false };
  const files = all.map((file) => ({ path: file.webkitRelativePath.split('/').slice(1).join('/'), file })).filter(({ path }) => !path.split('/').some((one) => LEAVE.has(one)));
  if (!files.length) throw problem('bad_input', 'There is nothing in that folder to install.');
  return { name: inFolder.split('/')[0], files, folder: true };
}

/**
 * Puts what was dropped into the workspace, where installing takes it from and deletes it again.
 * @param {Dropped} dropped
 * @returns {Promise<string>} its source
 */
export async function upload(os, dropped) {
  const root = `${DROPPED}/${dropped.name}`;
  const waiting = [...dropped.files];
  const carry = async () => {
    for (let one = waiting.pop(); one; one = waiting.pop()) {
      await os.runtime.files.write(one.path ? `${root}/${one.path}` : root, new Uint8Array(await one.file.arrayBuffer()));
    }
  };
  await os.programs.guard(Promise.all(Array.from({ length: 8 }, carry)));
  return `file:${root}`;
}
