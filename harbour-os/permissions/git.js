// Built from canon/harbour-os/commands.md, "`git` asking for GitHub": the desktop's side of it.
//
// A `git` that needs a key writes `ask/NAME.req` and waits for `NAME.ans`. The folder is watched, and also looked
// into every 2 seconds while a program that could ask is alive, because a watch can miss a file, and a `git` that
// nobody hears waits for ever. With no such program, nothing runs.
import { answer, isFrom } from '../commands/for-desktop.js';

export const FOLDER = '/home/me/.harbour-os/ask';

/**
 * @param {object} os
 * @param {(program: string, wanted: { project: string, send: boolean }, signal: AbortSignal) => Promise<string | null>} tokenFor
 *   asks the person if it has to. Null is a no. It fails if the question was taken back.
 */
export function createGitDesk(os, tokenFor, { every = 2000 } = {}) {
  /** program -> the word it has in HARBOUR_ASK, and so has what it starts */
  const words = new Map();
  /** name of a request that is being dealt with -> its AbortController */
  const seen = new Map();
  let timer = null;
  let unwatch = null;
  let looking = null;
  let again = false;

  const files = () => os.runtime.files;
  const guard = (promise) => os.programs?.guard?.(promise) ?? promise;
  const list = async () => (await guard(files().list(FOLDER))).map((entry) => entry.name);

  async function reply(name, request, program, wanted, controller) {
    let token;
    try {
      token = await tokenFor(program, wanted, controller.signal);
    } catch {
      return; // taken back: `git` has gone, and nobody said no
    }
    if (controller.signal.aborted) return;
    try {
      // Its `git` may have been stopped while the person was thinking.
      if (!(await list()).includes(`${name}.req`)) return;
      await guard(files().write(`${FOLDER}/${name}.ans`, await answer(request, token)));
    } catch (error) {
      console.warn('Could not answer git:', error.message);
    }
  }

  async function look() {
    let names;
    try {
      names = await list();
    } catch {
      return; // no folder, or no runtime
    }
    const requests = names.filter((name) => name.endsWith('.req')).map((name) => name.slice(0, -4));
    for (const [name, controller] of seen) {
      if (requests.includes(name)) continue;
      seen.delete(name);
      controller.abort();
    }
    for (const name of requests) {
      if (seen.has(name)) continue;
      let request;
      try {
        request = await guard(files().read(`${FOLDER}/${name}.req`));
      } catch {
        continue;
      }
      // Only a request that one of our programs made is heard.
      for (const [program, word] of words) {
        const wanted = await isFrom(request, word);
        if (!wanted) continue;
        const controller = new AbortController();
        seen.set(name, controller);
        reply(name, request, program, wanted, controller);
        break;
      }
    }
  }

  /** One look at a time, and another afterwards if something changed during it. */
  function scan() {
    if (looking) {
      again = true;
      return looking;
    }
    looking = (async () => {
      do {
        again = false;
        await look();
      } while (again);
      looking = null;
    })();
    return looking;
  }

  function rest() {
    clearInterval(timer);
    timer = null;
    unwatch?.();
    unwatch = null;
    for (const controller of seen.values()) controller.abort();
    seen.clear();
  }

  return {
    scan,
    /** A new word for a program that is starting. */
    async word(program) {
      const word = [...crypto.getRandomValues(new Uint8Array(24))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      words.set(program, word);
      timer ??= setInterval(scan, every);
      timer.unref?.(); // tests in Node end without waiting for it
      try {
        await guard(files().makeFolder(FOLDER));
        // Watched afresh each time: the folder is new after a restart of the runtime.
        unwatch?.();
        unwatch = files().watch(FOLDER, scan);
      } catch (error) {
        console.warn('Cannot watch for git:', error.message);
      }
      return word;
    },
    /** A program has ended. */
    forget(program) {
      if (words.delete(program) && !words.size) rest();
    },
  };
}
