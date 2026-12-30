// Pages: harbour-os/programs.md, "Starting", and harbour-os/files.md, "When there isn't room for everything". What a
// save without packages left out has to be there before an app starts. Files says what waits, and fetches it.
import { fullPath } from './environment.js';
import { fail, whyNotFetched } from './words.js';

const FETCHING = 'Fetching its packages again';
/** For an app whose code waits, which Files lists as the app's own folder and not as a `node_modules`. */
const FETCHING_CODE = 'Fetching it again';

export function createPackages(os) {
  /**
   * By folder. Two programs of one app wait for the same fetching, so that npm never runs twice in one folder. It is
   * called off once none of them waits for it any more.
   */
  const fetching = new Map();
  const waits = () => os.files.state()?.waits ?? [];

  function fetch(folder, run, say) {
    let one = fetching.get(folder);
    if (!one || one.off.signal.aborted) {
      // One that was called off has to be over first, so that nothing is half there when the next one begins.
      const before = one?.done.catch(() => {});
      const mine = { off: new AbortController(), waiting: new Map(), stage: '' };
      const { signal } = mine.off;
      mine.done = Promise.resolve(before)
        .then(() => {
          signal.throwIfAborted();
          return os.files.fetchAgain(folder, (stage) => {
            mine.stage = stage;
            for (const fn of mine.waiting.values()) fn(stage);
          }, { signal });
        })
        .finally(() => { if (fetching.get(folder) === mine) fetching.delete(folder); });
      // Files may not be quick to stop, and until then how far it is still counts.
      one?.waiting.set(mine, (stage) => { for (const fn of mine.waiting.values()) fn(stage); });
      fetching.set(folder, (one = mine));
    }
    one.waiting.set(run, say);
    if (one.stage) say(one.stage);
    return one.done;
  }

  return {
    /**
     * Fetches what waits for an app, and says in its terminal how far that is. What is in somebody's own folder has no
     * app, and is never fetched by itself.
     * @param {object} run
     * @param {(promise: Promise<unknown>) => Promise<unknown>} guard fails once the runtime has gone
     */
    async before(run, guard) {
      const folders = waits().filter(({ app }) => app === run.app).map(({ folder }) => folder);
      for (const [n, folder] of folders.entries()) {
        const which = folders.length > 1 ? ` (${n + 1} of ${folders.length})` : '';
        const code = !/(^|\/)node_modules\/?$/.test(folder);
        // One line, written over again.
        const say = (stage) => {
          if (run.ended) return;
          // Files says how far it is after the same words, or names the app whose code it is fetching first.
          const said = String(stage ?? '').replace(/\s+/g, ' ');
          const far = said.startsWith(FETCHING) ? said.slice(FETCHING.length).replace(/^:\s*/, '') : said;
          const line = far.startsWith('Fetching ') ? `${far}${which}` : `${code && !said.startsWith(FETCHING) ? FETCHING_CODE : FETCHING}${which}${far && `: ${far}`}`;
          run.output.add(`\r\x1b[K${line}`);
        };
        say();
        try {
          await guard(fetch(folder, run, say));
        } catch (error) {
          if (!run.ended) run.output.add('\r\n');
          // Whoever wants to know what npm said finds it in the browser's console.
          console.warn('Programs:', error.message);
          // The record says so, and its button is then Try again (things/records.md).
          throw fail(error.code ?? 'failed', whyNotFetched(error.message, code), { notFetched: true });
        }
        if (run.ended) return;
      }
      if (folders.length) run.output.add('\r\n');
    },
    /** For a terminal that is opened in a folder of somebody's own. */
    note(run, where) {
      const there = waits().some(({ app, folder }) => !app && !folder.endsWith('/_cacache') && `${where}/`.startsWith(`${fullPath(folder).replace(/\/node_modules$/, '')}/`));
      if (there) run.output.add('The packages of this folder weren’t saved. `npm install` fetches them, or Fetch them in Files.\r\n');
    },
    /** This program has ended, so it waits for nothing. */
    leave(run) {
      for (const one of fetching.values()) if (one.waiting.delete(run) && !one.waiting.size) one.off.abort();
    },
    /** The runtime is another one, and what was being fetched in the old one never ends. */
    forget() {
      for (const one of fetching.values()) one.off.abort();
      fetching.clear();
    },
  };
}
