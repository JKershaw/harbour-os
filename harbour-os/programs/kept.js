// Page: harbour-os/files.md, "Coming back". What has to be known to start programs again after a reload, which their
// records don't say. It is the value `programs` of the workspace:
//
//   { [program's id]: { args, folder, session, alive, serving } }
//
// for every program that has a window. `alive`: nobody asked it to end and it hasn't ended, so it is started again.
// `session`: `tmux` asked for it, so it is never started again by us. `serving`: it was serving a page, which decides whether a line that was given to `run` is run again.

const NAME = 'programs';

export function createKept(records) {
  const all = () => records.value(NAME) ?? {};
  const write = (value) => {
    if (JSON.stringify(value) !== JSON.stringify(all())) records.setValue(NAME, value);
  };
  return {
    get: (id) => all()[id],
    add: (id, facts) => write({ ...all(), [id]: facts }),
    /** Does nothing for one that was let go of, because its window has gone. */
    change(id, facts) {
      if (all()[id]) write({ ...all(), [id]: { ...all()[id], ...facts } });
    },
    /** Keeps only those for which `fn` says so. */
    filter: (fn) => write(Object.fromEntries(Object.entries(all()).filter(([id]) => fn(id)))),
    /** None of them is started by itself. */
    forget: () => write(Object.fromEntries(Object.entries(all()).map(([id, one]) => [id, { ...one, alive: false, serving: false }]))),
  };
}
