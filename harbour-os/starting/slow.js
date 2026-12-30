// Built from canon/harbour-os/starting.md, "When it takes longer than usual, it says so", and "`status` gives the same
// while it starts". It only counts and words. `page/page.js` does the same while the desktop's own script is on its way.

export const SLOW = { says: 10_000, offers: 30_000 };

/** What is waited for in each step of a start or a restart, by the names that `sequence.js` gives them. */
const WAITS = {
  lock: 'this browser to open the workspace',
  runtime: 'the runtime, which comes from the server of this page',
  files: 'your saved files to be put back',
  commands: 'the commands to be put in place',
  records: 'your windows to be read',
  apps: 'your apps to be set up',
  stop: 'your programs to stop',
  save: 'your files to be saved',
  halt: 'the runtime to stop',
};

/** The second line. `unsaved` is whether closing or loading again now would lose something, which only a restart can. */
export const waitingFor = (phase, unsaved) =>
  `Still waiting for ${WAITS[phase] ?? 'Harbour OS to start'}. ${unsaved ? 'What isn’t saved yet is only in this tab.' : 'Nothing is lost.'}`;

/** The line with how far it is, where the total is known. `progress` is in bytes, as Files gives it. */
export function howFar(sentence, progress) {
  const { done, total } = progress ?? {};
  if (!Number.isFinite(done) || !(total >= 1e6)) return sentence;
  return `${sentence}, ${Math.round(done / 1e6)} of ${Math.round(total / 1e6)} MB`;
}

/**
 * Tells when nothing has moved for a while. Call `at` with what stands for how far it is, and `null` when nothing is
 * waited for. `changed` is called when `level` goes up by itself: 1 after 10 seconds, 2 after 30.
 */
export function createStall(changed, times = SLOW) {
  let last = null;
  let since = Date.now();
  let level = 0;
  let timers = [];
  return {
    at(mark) {
      if (mark === last) return;
      last = mark;
      since = Date.now();
      level = 0;
      timers.forEach(clearTimeout);
      timers = mark === null ? [] : [times.says, times.offers].map((ms, n) => setTimeout(() => { level = n + 1; changed(); }, ms));
    },
    get level() {
      return level;
    },
    get seconds() {
      return Math.round((Date.now() - since) / 1000);
    },
  };
}
