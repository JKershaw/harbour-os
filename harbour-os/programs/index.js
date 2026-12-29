// Page: harbour-os/programs.md. Starting, stopping and crashing, which page belongs to whom, and the queue for typing.
// How it meets the other parts is in parts.md.
//
// Nothing is kept in the browser's storage by this part itself. The workspace's value `programs` says what to start
// again after a reload; its form is at the top of kept.js.
import { createActions } from './actions.js';
import { createRuns } from './runs.js';
import { signInAt } from './sign-in.js';

/**
 * @param {object} os the other parts
 * @param {object} [times] only for tests: see runs.js
 */
export function create(os, times) {
  const runs = createRuns(os, times);
  return {
    begin() {
      runs.begin();
      for (const [name, fn] of Object.entries(createActions(os, runs))) os.controls.handle(name, fn);
    },
    /** @type {(app: string, wish?: { args?: string[], folder?: string, line?: string, instead?: string }) => { program: string, window: string }} */
    start: (app, wish) => runs.start(app, wish),
    startAgain: runs.startAgain,
    stop: runs.stop,
    stopAll: runs.stopAll,
    /** The runtime's `figures()`, each process with `program`, the `id` of the record that it belongs to, or `null`. */
    figures: runs.figures,
    bringBack: runs.bringBack,
    type: runs.type,
    resize: runs.resize,
    onOutput: runs.onOutput,
    onType: runs.onType,
    text: runs.text,
    guard: runs.guard,
    /** `fn({ program, signIn })`, with `{ port, site, address }` while a program waits for somebody to sign in, and `null` afterwards. */
    onSignIn: runs.onSignIn,
    /** Whether an address that a program opens is a sign-in that comes back to `localhost`. */
    isSignIn: (address) => signInAt(address) !== null,
    /** Hands over the address that was pasted. Fails with a sentence for the person if the program isn't content. */
    finishSignIn: runs.finishSignIn,
  };
}
