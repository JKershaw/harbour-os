// Ctrl+C for what runs inside this program. The system ends a program that bash started. Bash's own commands, loops and
// waits are no programs of their own, so bash ends those itself. Built from canon/harbour-os/commands.md.
import { Jump } from './state.js';

/** `hits` counts every Ctrl+C. `aborted`: the whole line is given up, until the prompt takes the next one. */
export const interrupt = { hits: 0, aborted: false };
const waiting = new Set();
/** A Ctrl+C. It cuts short what waits for a time or for a job, and with `abort` ends everything else too. */
export function hit(abort) { interrupt.hits++; interrupt.aborted ||= abort; for (const f of [...waiting]) f(); }
/** Calls `fn` at every Ctrl+C from now on. @returns what ends that */
export function onHit(fn) { waiting.add(fn); return () => waiting.delete(fn); }
/** What takes the shell out of the line it was running. */
export const stopped = () => new Jump('interrupt', 130);
/** Waits for this many milliseconds. True if Ctrl+C cut it short. */
export function pause(ms) {
  return new Promise((done) => {
    let timer;
    const end = (cut) => { clearTimeout(timer); off(); done(cut); };
    const off = onHit(() => end(true));
    const step = (left) => { const n = Math.min(left, 2 ** 31 - 1); timer = setTimeout(() => (left > n ? step(left - n) : end(false)), n); };
    step(ms);
  });
}
