// Built from canon/harbour-os/controls/actions.md, "The person goes first": which window the person is using.

import { sleep } from './small.js';
import { trouble } from './trouble.js';

/** How long the person has to be still in a window. */
const STILL = 2000;
/** How long an action waits for that. */
export const PATIENCE = 30000;
const HANDS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'paste', 'drop', 'compositionupdate'];

export function createBusy(os, { pages }) {
  const last = new Map();
  const mark = (window) => last.set(String(window), Date.now());
  const left = (window) => (last.get(String(window)) ?? -STILL) + STILL - Date.now();

  /** Something in the desktop itself, such as a terminal or a screen. Pages tell of their own. */
  function hand(event) {
    // What a script or `use` makes up isn't the person.
    if (!event.isTrusted) return;
    const window = os.records.all('windows').find((one) => os.desktop.element(one.id)?.contains(event.target));
    if (window) mark(window.id);
  }

  return {
    begin() {
      for (const kind of HANDS) globalThis.window?.addEventListener(kind, hand, { capture: true, passive: true });
      pages.onUse(mark);
    },
    is: (window) => left(window) > 0,
    /** Waits until the person has been still in this window, and fails at `until`. */
    async still(window, until, signal) {
      while (left(window) > 0) {
        if (signal.aborted) return;
        if (Date.now() >= until) throw trouble('timed_out', `The person has been using that window for ${PATIENCE / 1000} seconds, so nothing was done. Try again later, or do something in another window.`);
        await sleep(Math.min(left(window), until - Date.now()) + 5, signal);
      }
    },
  };
}
