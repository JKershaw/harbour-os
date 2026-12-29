// Page: harbour-os/programs.md, "When everything dies". Finds out that the runtime has gone, so that nothing ever
// waits for it. The simple question is what is in the home folder. A runtime without memory was seen to answer that
// and yet start nothing any more, so where there is a reason to doubt, it has to run a tiny program as well.
//
// Time is counted in ticks and not by the clock. While npm installs something large, the page can freeze for most of a
// minute, and then the clock would say that nobody answered when nobody was able to listen.
import { fail } from './words.js';

const REASON = 'The runtime has stopped answering. It probably ran out of memory.';

/**
 * @param {object} about
 * @param {() => Promise<unknown>} about.question
 * @param {() => Promise<unknown>} about.trial runs a tiny program to its end
 * @param {() => number} about.alive how many programs are alive
 * @param {(reason: string) => void} about.onGone called again when something was tried in vain later
 * @param {() => void} about.onBack
 * @param {number} [about.tick] milliseconds
 */
export function createGone({ question, trial, alive, onGone, onBack, tick = 1000 }) {
  const PATIENCE = 20; // before what waits makes us ask
  const EVERY = 10; // between two questions
  const SILENCE = 15; // without an answer, while something waits
  const SHORT = 3; // without an answer, after a crash
  const TOGETHER = 2 * tick; // milliseconds between crashes that count as one

  let gone = false;
  let asked = null; // the question that is out
  const pending = new Set();
  let timer = null;
  let doubting = false;
  let crashes = []; // when programs crashed

  /** Asks, unless a question is out already. */
  function ask() {
    if (asked) return asked;
    const mine = { ticks: 0 };
    asked = mine;
    const over = (answered) => {
      mine.answered = answered;
      if (asked === mine) asked = null;
      if (answered && gone) {
        gone = false;
        onBack();
      }
    };
    mine.end = Promise.resolve().then(question).then(() => over(true), () => over(false));
    return mine;
  }

  /** Whether a promise is done, well or not, within so many ticks. */
  async function within(promise, ticks) {
    let done = false;
    const end = promise.then(() => { done = true; }, () => { done = true; });
    for (let n = 0; n < ticks && !done; n += 1) {
      await Promise.race([end, new Promise((resolve) => { setTimeout(resolve, tick); })]);
    }
    return done;
  }

  async function answers(ticks) {
    const mine = ask();
    return await within(mine.end, ticks) && Boolean(mine.answered);
  }

  /** Something looked like the end of the runtime. Finds out whether it was. */
  async function doubt() {
    if (doubting || gone) return;
    doubting = true;
    const works = await within(Promise.resolve().then(question).then(trial), SILENCE);
    // It is over when the runtime was made anew meanwhile.
    if (doubting && !works && !gone) hasGone();
    doubting = false;
  }

  function hasGone() {
    gone = true;
    asked = null;
    clearInterval(timer);
    timer = null;
    const all = [...pending];
    pending.clear();
    for (const { reject } of all) reject?.(fail('failed', REASON));
    onGone(REASON);
  }

  function watch() {
    if (timer) return;
    let sinceAnswer = EVERY;
    timer = setInterval(() => {
      if (!pending.size) {
        clearInterval(timer);
        timer = null;
        return;
      }
      let oldest = 0;
      for (const one of pending) oldest = Math.max(oldest, one.ticks += 1);
      sinceAnswer += 1;
      if (asked) {
        asked.ticks += 1;
        if (asked.ticks >= SILENCE) hasGone();
      } else if (oldest >= PATIENCE && sinceAnswer >= EVERY) {
        ask().end.then(() => { sinceAnswer = 0; });
      }
    }, tick);
  }

  return {
    get gone() { return gone; },
    reason: REASON,

    /** Gives what the promise gives, or fails once the runtime has gone. */
    async guard(promise) {
      const wanted = Promise.resolve(promise);
      wanted.catch(() => {});
      if (gone) {
        // It may be back by now, after a restart. Only an answer says so.
        asked = null;
        const mine = ask();
        const back = await Promise.race([
          wanted.then(() => true, () => true),
          mine.end.then(() => mine.answered),
          new Promise((resolve) => { setTimeout(resolve, SHORT * tick, false); }),
        ]);
        if (!back) {
          onGone(REASON);
          throw fail('failed', REASON);
        }
      }
      return new Promise((resolve, reject) => {
        const one = { ticks: 0, reject };
        pending.add(one);
        watch();
        wanted.then(resolve, (error) => {
          // An error of the runtime has a code. `unreachable`, for one, has none, and is how it dies.
          if (!error?.code) doubt();
          reject(error);
        }).finally(() => pending.delete(one));
      });
    },

    /** A program ended by itself with a failure. Whether that was because everything has died. */
    async crashed() {
      crashes = crashes.filter((at) => performance.now() - at < 10 * tick);
      crashes.push(performance.now());
      crashes.sort((a, b) => a - b);
      const answered = await answers(SHORT);
      if (gone) return true;
      const together = crashes.some((at, n) => n > 0 && at - crashes[n - 1] <= TOGETHER);
      if (together && !alive() && !(answered && await within(trial(), SILENCE))) {
        if (!gone) hasGone();
        return true;
      }
      // One crash alone proves nothing. If the silence goes on, it is told as for anything else that waits.
      if (!answered) doubt();
      return gone;
    },

    /** The runtime is a new one. */
    reset() {
      asked = null;
      doubting = false;
      crashes = [];
      if (gone) {
        gone = false;
        onBack();
      }
    },
  };
}
