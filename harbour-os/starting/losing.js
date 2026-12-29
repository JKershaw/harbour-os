// Built from canon/harbour-os/starting.md, "If closing or reloading the tab would lose something, the browser asks
// first", and canon/harbour-os/files.md, "Coming back", which says what comes back.

const ALIVE = new Set(['starting', 'running', 'stopping']);

/** How long after typing in a program's page it may not be in a file yet. Notes writes within a second. */
export const TYPED_FOR = 2000;

/** Put into every page that a program serves. It says that somebody types, and never what. */
export const TELL_TYPED = `(function () {
  if (window.top === window) return;
  var tell = function () { window.top.postMessage({ harbourStarting: 'typed' }, '*'); };
  ['beforeinput', 'input', 'paste', 'cut', 'drop'].forEach(function (name) { addEventListener(name, tell, true); });
})();`;

/**
 * @param {{ saved: string, typed?: unknown[], programs: object[], textOf(id: string): string }} now
 * @returns {boolean}
 */
export function wouldLose({ saved, typed, programs, textOf }) {
  // Saved without packages: everything of one's own is in it, and the packages can be fetched again.
  if (saved !== 'saved' && saved !== 'without packages') return true;
  // Typed into a file in the Files screen, and not saved there.
  if (typed?.length) return true;
  return programs.some((program) => {
    if (!ALIVE.has(program.state)) return false;
    const serving = Boolean(program.pages?.length);
    // An app is started again. One that serves a page keeps its work in files. In one that only has a terminal, what
    // was said there is gone, as with a coding agent.
    if (program.app !== 'terminal') return !serving;
    // A line given to `run` is run again only if it was serving a page.
    if (program.line) return !serving;
    // A typed line is never run again, so it is lost unless the shell is just sitting at its prompt.
    if (serving) return true;
    const last = textOf(program.id).split(/[\r\n]+/).map((line) => line.trimEnd()).filter(Boolean).at(-1);
    return last !== undefined && !last.endsWith('❯');
  });
}
