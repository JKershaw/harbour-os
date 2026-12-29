// Page: harbour-os/controls.md, "Doing". The four actions of Programs: `run`, `stop`, `start_again` and `type`.
import { HOME, fullPath } from './environment.js';
import { fail } from './words.js';
import { lastLines } from './output.js';

const LINES = 200;

export function createActions(os, runs) {
  /** Windows of lines that ended well while their AI or script waited, so that its next line can use them. */
  let free = [];

  const whose = (from) => {
    const { by = 'script', name = '' } = from ?? {};
    return by === 'person' ? null : `${by} ${name}`;
  };

  function freeWindow(who) {
    free = free.filter(({ window, program }) => runs.windowOf(program) === window);
    const at = free.findIndex((one) => one.who === who);
    return at < 0 ? undefined : free.splice(at, 1)[0].window;
  }

  async function run({ command, folder, seconds }, from, signal) {
    if (!command?.trim()) throw fail('bad_input', '`command` is empty. It is a line for `bash`, such as `ls -l`.');
    const where = fullPath(folder || HOME);
    await runs.checkFolder(where); // said before a window opens
    const who = whose(from);
    const { program, window } = runs.start('terminal', { line: command, folder: where, instead: who === null ? undefined : freeWindow(who) });
    if (!(seconds > 0)) return { window, program };

    const mine = runs.get(program);
    mine.waitedFor += 1;
    let timer;
    let stopWaiting;
    await Promise.race([
      mine.end,
      new Promise((resolve) => { timer = setTimeout(resolve, seconds * 1000); }),
      new Promise((resolve) => {
        stopWaiting = resolve;
        if (signal?.aborted) resolve();
        signal?.addEventListener('abort', resolve, { once: true });
      }),
    ]);
    clearTimeout(timer);
    signal?.removeEventListener('abort', stopWaiting);
    mine.waitedFor -= 1;
    const record = os.records.get('programs', program);
    // It never ran, so there is no exit code to give.
    if (record.state === 'crashed' && record.exit === undefined) throw fail('failed', record.why, { window, program });
    if (mine.lost) throw fail('failed', record.why, { window, program });
    if (mine.ended && record.exit === 0 && !record.asked && who !== null) free.push({ who, window, program });
    return {
      window,
      program,
      ended: mine.ended,
      ...(mine.ended && record.exit !== undefined && { exit: record.exit }),
      text: lastLines(runs.text(program), LINES),
    };
  }

  function stop({ program }) {
    const { records } = os;
    if (!records.get('programs', program)) throw runs.noProgram(program);
    // Whoever asked gets an answer at once. If it doesn't stop, a notice says so.
    runs.stop(program).catch(() => {});
    return { state: records.get('programs', program).state };
  }

  async function type({ program, text }) {
    if (typeof text !== 'string') throw fail('bad_input', '`text` is missing.');
    // In an action a new line is always Enter, even alone.
    await runs.type(program, text.replace(/\r?\n/g, '\r'));
    return {};
  }

  return { run, stop, start_again: ({ program }) => runs.startAgain(program), type };
}
