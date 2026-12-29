// Built from canon/harbour-os/files.md. Decides when to save, and says how that is going. It knows
// nothing about files or the browser, so that it can be tried with a pretend clock.

// What changes together is saved together. With the time until a change is told and that of the save, it stays below a second.
const SOON = 300;
// A save that took long is followed by a pause ten times as long, so that saving takes a tenth of the time at most.
const LONG = 100;
const LONGEST = 15000;
export const pauseAfter = (took) => (took <= LONG ? 2 * took : Math.min(LONGEST, 10 * took));
const AGAIN = 15000;

/**
 * @param {{ write: () => Promise<void | { aside?: number, later?: number | null }>, tell: () => void, why: (error: Error) => string,
 *   now?: () => number, later?: (fn: () => void, ms: number) => () => void }} needs
 */
export function createSaver({ write, tell, why, now = Date.now, later = (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); } }) {
  let on = false;
  let dirty = false;
  let first = 0; // when the oldest change that isn't saved was made
  let rested = 0; // when the next save may begin
  let urgent = false; // the tab was hidden during a save
  let running = null;
  let failed = null;
  let gone = null; // why nothing can be saved from here any more
  let at = null;
  let cancel = null;
  let last = '';

  const state = () => {
    // A save that is under way counts also while saving is being stopped.
    const saved = failed ? 'not saved' : running || (on && dirty) ? 'saving' : 'saved';
    return { saved, why: failed, at };
  };
  const changed = () => {
    const text = JSON.stringify(state());
    if (text !== last) { last = text; tell(); }
  };
  const plan = (ms) => {
    cancel?.();
    cancel = later(() => { cancel = null; run().catch(() => {}); }, Math.max(0, ms));
  };
  /** For what has changed. Going on writing doesn't put it off. */
  const next = () => { if (dirty) plan(urgent ? 0 : Math.max(first + SOON, rested) - now()); };

  function run() {
    if (running) return running;
    cancel?.(); cancel = null;
    const from = now();
    dirty = false;
    urgent = false;
    running = (async () => {
      let done;
      try {
        done = await write();
        at = now();
        failed = gone;
      } catch (error) {
        if (!dirty) first = now();
        dirty = true;
        failed = gone ?? why(error);
        throw error;
      } finally {
        running = null;
        // What could be fetched again doesn't put off somebody's own work.
        rested = now() + pauseAfter(now() - from - (done?.aside ?? 0));
        if (on && failed) plan(AGAIN);
        else if (on && dirty) next();
        else if (on && done?.later != null) { dirty = true; first = now(); plan(done.later); }
        changed();
      }
    })();
    changed();
    return running;
  }

  return {
    state,
    /** Something changed. */
    touch() {
      if (!dirty) { dirty = true; first = now(); }
      if (on && !running && !failed) next();
      changed();
    },
    /**
     * Saves at once, with everything that has changed up to this moment. Before `start` there is nothing to do, but
     * where nothing can be saved any more it fails, also when that came about while it was waiting.
     */
    async save() {
      const refuse = () => { if (gone) throw Object.assign(new Error(gone), { code: 'ended' }); };
      refuse();
      if (!on) return;
      if (running) await running.catch(() => {});
      if (on) await run();
      refuse();
    },
    /** Saves at once if there is anything to save. */
    hurry() {
      if (!on || !dirty) return;
      if (running) urgent = true;
      else run().catch(() => {});
    },
    start() { on = true; failed = null; dirty = true; first = now(); return run(); },
    async stop() {
      on = false;
      cancel?.(); cancel = null;
      if (running) await running.catch(() => {});
      dirty = urgent = false;
      rested = 0;
      failed = null;
      changed();
    },
    lost(reason) { on = false; cancel?.(); cancel = null; gone = failed = reason; changed(); },
    savedAt(time) { at = time; changed(); },
    get on() { return on; },
  };
}
