// Page: harbour-os/commands.md, "`tmux` asking for a window". The files through which it asks, and `open` with it.
// What is asked for is done in runs.js; see harbour-os/programs.md, "A program that opens another".
const FOLDER = '/tmp/.harbour-tmux/ask';

/**
 * @param {object} os
 * @param {Record<string, (request: object) => object | Promise<object>>} can what `do` may say. Each gives the fields
 *   of the answer besides `ok`, or throws an `Error` with a sentence.
 */
export function createTmux(os, can) {
  let end = null;
  /** Names that are being read, so that two looks don't both do what one asks. */
  const taken = new Set();

  async function take(name) {
    const { files } = os.runtime;
    const path = `${FOLDER}/${name}`;
    let request;
    try {
      const bytes = await files.read(path);
      await files.remove(path);
      request = JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      if (error.code === 'ENOENT') return; // somebody else was quicker
      console.error(error);
    } finally {
      taken.delete(name);
    }
    let answer;
    try {
      if (!Object.hasOwn(can, request?.do)) throw new Error('Harbour’s desktop can’t do that.');
      answer = { ok: true, ...await can[request.do](request) };
    } catch (error) {
      answer = { ok: false, why: error.message };
    }
    // Under another name first, so that nobody reads half of it.
    const stem = `${FOLDER}/${name.slice(0, -'.json'.length)}.answer`;
    await files.write(`${stem}.tmp`, new TextEncoder().encode(JSON.stringify(answer)));
    await files.rename(`${stem}.tmp`, `${stem}.json`);
  }

  async function look() {
    for (const { name, folder } of await os.runtime.files.list(FOLDER)) {
      if (folder || !name.endsWith('.json') || name.endsWith('.answer.json') || taken.has(name)) continue;
      taken.add(name);
      take(name).catch(console.error);
    }
  }
  const looked = () => { look().catch(console.error); };

  return {
    /** Before every start, because `/tmp` is empty in a new runtime. */
    async listen() {
      await os.runtime.files.makeFolder(FOLDER);
      end ??= os.runtime.files.watch(FOLDER, looked);
      looked();
    },
    /** The runtime is going. A watch that stayed would be put on the next one before the folder is there. */
    deafen() {
      try { end?.(); } catch { /* it has gone already */ }
      end = null;
    },
  };
}
