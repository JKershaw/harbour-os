// Asks the server to keep things, and holds what it answered. Built from canon/harbour-os/apps/sheep.md, "The best days".
import { addDay, cleanBest, cleanDay, cleanRemembered } from './game/best.js';

/** @param {(sentence: string) => void} onTrouble */
export async function createKept(onTrouble) {
  const kept = { best: cleanBest(null), remembered: cleanRemembered(null) };

  async function ask(path, value) {
    const response = await fetch(path, value && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
      keepalive: true,
    });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.message);
    return answer;
  }

  // One change after the other, so that the last one wins on the disk too.
  let line = Promise.resolve();
  const inLine = (work) => (line = line.then(work, work));

  try {
    Object.assign(kept, await ask('api/kept'));
  } catch {
    onTrouble('The best days could not be read. You can play, but nothing will be kept.');
  }

  return {
    get best() { return kept.best; },
    get remembered() { return kept.remembered; },

    remember(change) {
      kept.remembered = cleanRemembered({ ...kept.remembered, ...change });
      return inLine(() => ask('api/remember', change)).catch(() => {
        onTrouble('Your choice could not be kept, because the game’s program doesn’t answer.');
      });
    },

    /** Gives the place it got, 1 to 5, or 0. */
    async addBest(mode, field, day) {
      try {
        const { best, place } = await inLine(() => ask('api/best', { mode, field, ...day }));
        kept.best = best;
        return place;
      } catch {
        onTrouble('This day could not be kept, because the game’s program doesn’t answer. It is gone when you close the window.');
        const { best, place } = addDay(kept.best, mode, field, cleanDay(day));
        kept.best = best;
        return place;
      }
    },
  };
}
