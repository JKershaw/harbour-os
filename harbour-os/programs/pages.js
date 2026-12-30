// Page: harbour-os/programs.md, "Whose page is it?". Which program a port belongs to. It knows nothing about windows.

/**
 * @param {object} about
 * @param {() => object[]} about.runs every run of this session, the one started or typed into last at the end
 * @param {(run: object, page: { port: number, address: string }) => void} about.onOpen
 * @param {(run: object, port: number) => void} about.onClose
 */
export function createPages({ runs, onOpen, onClose }) {
  /** The run that each open port belongs to. */
  const open = new Map();

  function whose(port, program) {
    const all = runs();
    const alive = all.filter((run) => !run.ended);
    const given = alive.find((run) => run.port === port);
    const found = program && all.find((run) => run.program === program);
    // What an ended program left behind can serve, but not on a number that a living one was given.
    if (found && !(found.ended && given)) return found;
    return given
      ?? alive.filter((run) => run.program).at(-1)
      ?? all.findLast((run) => run.port === port)
      ?? all.at(-1);
  }

  function close(port) {
    const run = open.get(port);
    if (!run) return;
    open.delete(port);
    run.ports.delete(port);
    onClose(run, port);
  }

  return {
    /** What the runtime says about a port. */
    heard({ port, open: isOpen, address, program }) {
      // A program that serves again may do it before anybody saw the end of the first time.
      close(port);
      if (!isOpen) return;
      const run = whose(port, program);
      if (!run) return;
      open.set(port, run);
      run.ports.add(port);
      onOpen(run, { port, address });
    },
    /** Its program has died, so it is closed without a word of the runtime. */
    drop: close,
    isOpen: (port) => open.has(port),
    owner: (port) => open.get(port),
    /** The runtime has gone, and every port with it. */
    clear() {
      for (const port of [...open.keys()]) close(port);
    },
  };
}
