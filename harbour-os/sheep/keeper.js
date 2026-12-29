// Keeps the best days, and what the game remembers, in two files in the app's own folder.
// Built from canon/harbour-os/apps/sheep.md, "The best days", and canon/harbour-os/apps.md.
// The files are read again before each change, so that two open games don't undo each other.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDay, cleanBest, cleanDay, cleanRemembered } from './public/game/best.js';

/** @param {string} folder where the files go */
export function createKeeper(folder) {
  const bestFile = join(folder, 'best-days.json');
  const rememberedFile = join(folder, 'remembered.json');

  function read(file) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
    try {
      return JSON.parse(text);
    } catch {
      // Somebody's times may still be in there, so it is put aside and not written over.
      renameSync(file, `${file}.broken`);
      console.error(`${file} could not be read. It is now called ${file}.broken, and a new one is begun.`);
      return {};
    }
  }

  function write(file, value) {
    const half = `${file}.${process.pid}.new`;
    writeFileSync(half, `${JSON.stringify(value, null, 2)}\n`);
    renameSync(half, file);
  }

  return {
    bestFile,
    all: () => ({ best: cleanBest(read(bestFile)), remembered: cleanRemembered(read(rememberedFile)) }),

    /** Changes only what is given. The furthest field never goes back. */
    remember(change) {
      const before = cleanRemembered(read(rememberedFile));
      const after = cleanRemembered({ ...before, ...change });
      after.reached = Math.max(before.reached, after.reached);
      write(rememberedFile, after);
      return after;
    },

    /** Adds one day. `place` is 1 to 5, or 0 when it was too slow. */
    addBest(given) {
      const day = cleanDay(given);
      if (!day) throw Object.assign(new Error('That is not a day that can be kept.'), { status: 400 });
      const { best, place } = addDay(cleanBest(read(bestFile)), given.mode, given.field, day);
      if (place) write(bestFile, best);
      return { best, place };
    },
  };
}
