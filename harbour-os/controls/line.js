// Built from canon/harbour-os/controls.md: "Actions happen one after another … and nothing an AI does holds up the person."

/** How long the person's next click waits for what their last one started. */
const PATIENCE = 1000;

/**
 * Two queues. An AI's or a script's action waits for everything before it. The person's waits only for the person's
 * own, and no longer than a second, because somebody who clicks sees at once that nothing happens.
 */
export function createLine(patience = PATIENCE) {
  let person = Promise.resolve();
  let others = Promise.resolve();
  const settled = (promise) => promise.then(() => {}, () => {});

  /**
   * @param {{ isPerson: boolean, holds: boolean, press?: { last: Promise<void> } }} how `press` is the one that `use`
   *   has under way when it caused this. Such an action can't wait for the `use` it is part of.
   * @param {() => Promise<any>} fn
   * @param {() => Promise<any>} [after] what else has to end before the next one may begin
   */
  return function add({ isPerson, holds, press }, fn, after) {
    const before = press ? press.last : isPerson ? person : Promise.all([others, person]);
    const result = before.then(fn);
    if (!holds) return result;
    const done = settled(result).then(() => settled(Promise.resolve(after?.())));
    if (press) press.last = done;
    else if (isPerson) person = before.then(() => new Promise((go) => { const timer = setTimeout(go, patience); done.then(() => { clearTimeout(timer); go(); }); }));
    else others = done;
    return result;
  };
}
