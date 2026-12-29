// Built from canon/harbour-os/controls.md, `wait` and `reload`: until something has happened with a program or its page.

import { trouble } from './trouble.js';
import { hasEnded, programOf } from './small.js';
import { printedSecretly } from './secret.js';

/** How long a page has to load again. */
const PAGE = 30;

/** Calls `look` whenever `watch` says so, until it gives something or the time is up. Then it gives undefined. */
function until(seconds, signal, watch, look) {
  return new Promise((resolve, reject) => {
    const ends = [];
    let over = false;
    const finish = (settle, value) => { if (over) return; over = true; ends.forEach((end) => end()); settle(value); };
    const again = () => { if (over) return; try { const found = look(); if (found !== undefined) finish(resolve, found); } catch (error) { finish(reject, error); } };
    const timer = setTimeout(() => { again(); finish(resolve, undefined); }, seconds * 1000);
    const cancelled = () => finish(resolve, undefined);
    signal.addEventListener('abort', cancelled);
    ends.push(() => clearTimeout(timer), () => signal.removeEventListener('abort', cancelled));
    const more = watch(again);
    if (over) more.forEach((end) => end());
    else { ends.push(...more); again(); }
  });
}

export function createWait(os, { pages }) {
  const windowsOf = (program) => os.records.all('windows').filter((one) => String(one.shows.program) === String(program));

  async function wait({ program, for: what, text, seconds }, from, signal) {
    const record = () => os.records.get('programs', program);
    const tidy = (one) => one.replace(/\r\n?/g, '\n');
    let printed = false;
    const readPrinted = async () => { printed ||= await printedSecretly(os, tidy(await os.programs.text(program) ?? ''), tidy(text)); return printed; };

    if (what === 'text' && await readPrinted()) return answer(true);
    const happened = await until(seconds, signal, (again) => {
      const ends = [os.records.on(({ kind }) => { if (kind === 'programs' || kind === 'windows') again(); })];
      if (what === 'text') {
        // A program can print a thousand times a second. Looking ten times is enough.
        let timer;
        const soon = () => { timer ??= setTimeout(() => { timer = undefined; readPrinted().then(again, () => {}); }, 100); };
        ends.push(os.programs.onOutput(program, soon), () => clearTimeout(timer));
      }
      return ends;
    }, () => {
      const now = record();
      if (what === 'text' && printed) return true;
      if (what === 'page' && now && windowsOf(program).some((one) => one.loaded && (one.shows.port || now.pages?.length))) return true;
      if (!now || hasEnded(now)) return what === 'ended';
      return undefined;
    });
    // The last thing it printed and the news that it ended can come in either order.
    if (what === 'text' && !happened) await readPrinted();
    return answer(Boolean(happened) || (what === 'text' && printed));

    function answer(yes) {
      const windows = windowsOf(program);
      const page = what === 'page' && yes && windows.filter((one) => one.loaded).sort((a, b) => b.layer - a.layer)[0];
      return { happened: yes, program: record() ?? null, window: (page || windows.find((one) => !one.shows.port))?.id ?? null };
    }
  }

  async function reload({ window }, from, signal) {
    const record = os.records.get('windows', window);
    if (record.shows.screen) throw trouble('bad_input', 'This window shows a screen of the desktop, and that has no page to load again.');
    const frame = () => os.desktop.frame(window);
    if (!frame()) {
      const why = 'This window has no page, because its program isn\'t serving one now.';
      // `not_ready` is only for the desktop itself. Here it is the window that was named that has nothing to load.
      throw trouble(hasEnded(programOf(os, record) ?? { state: 'stopped' }) ? 'ended' : 'bad_input', why);
    }
    // What counts is a page that arrives after this. The one that is there may still be called loaded.
    let away = !record.loaded;
    let arrived = false;
    let asked = false;
    const done = until(PAGE, signal, (again) => [
      pages.on((news) => { if (news.kind === 'loaded' && !news.retitled && String(news.window) === String(window)) { arrived = true; queueMicrotask(again); } }),
      os.records.on(({ kind }) => { if (kind === 'windows' || kind === 'programs') again(); }),
    ], () => {
      const now = os.records.get('windows', window);
      if (!now) throw trouble('ended', 'The window closed before its page had loaded.');
      if (!frame()) throw trouble('ended', 'The program stopped serving this page before it had loaded.');
      if (!now.loaded) away = true;
      return asked && now.loaded && (away || arrived) ? true : undefined;
    });
    asked = true;
    const failed = new Promise((_, reject) => { Promise.resolve(os.desktop.reload(window)).catch(reject); });
    if (!await Promise.race([done, failed]) && !signal.aborted) throw trouble('timed_out', `The page hadn't loaded again after ${PAGE} seconds. \`look\` and \`read_terminal\` may say why.`);
    return {};
  }

  return { wait, reload };
}
