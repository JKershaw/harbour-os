// Page: harbour-os/desktop/terminal.md, and parts.md: "the queue for typing". Everything typed into a program goes
// through here, whoever types it, and leaves in the order it came.
//
// The terminal keeps what nobody has read yet, so a key goes on at once. Only two things wait for a moment: an Enter
// that came together with a text, and what came after an Enter in the same piece, which is a line of its own.

const CTRL_C = '\x03';
const PASTE = '\x1b[200~';
const PASTED = '\x1b[201~';
/** Milliseconds. */
const ENTER = 30; // between a text and its Enter: full-screen programs take both together for a paste
const STILL = 150; // without output, before the line before counts as dealt with
const LEAST = 60; // after an Enter, for the program to print something at all
const LONGEST = 1500; // a program may print without a pause
const STEP = 40;

/** The first piece up to its Enter, or all of it. */
function cut(text) {
  if (text.startsWith(PASTE)) {
    const end = text.indexOf(PASTED);
    const length = end < 0 ? text.length : end + PASTED.length;
    return { text: text.slice(0, length), ends: false, rest: text.slice(length) };
  }
  // Escape and Enter together are one key, which makes a new line in some programs.
  const found = /(?<!\x1b)\r|\x03/.exec(text);
  const paste = text.indexOf(PASTE);
  if (paste > 0 && (!found || paste < found.index)) return { text: text.slice(0, paste), ends: false, rest: text.slice(paste) };
  if (!found) return { text, ends: false, rest: '' };
  const length = found.index + 1;
  return { text: text.slice(0, length), ends: true, rest: text.slice(length) };
}

export function createTyping() {
  let write = null;
  let closed = false;
  /**
   * What waits. `follows`: it came after an Enter in the same piece. `from`: when it may go at the earliest. `done`: told
   * whether all that was typed in one go has reached the program.
   */
  const held = [];
  let heardAt = 0;
  let enterAt = 0;
  let timer = null;

  const now = () => performance.now();

  /** Whether the program has done with the line before, as far as one can see. */
  function isDealtWith() {
    const since = now() - enterAt;
    return since >= LEAST && (since >= LONGEST || now() - Math.max(heardAt, enterAt) >= STILL);
  }

  function pump() {
    clearTimeout(timer);
    if (!write || closed) return;
    while (held.length) {
      const first = held[0];
      if (first.from ? first.from > now() : first.follows && !isDealtWith()) break;
      held.shift();
      const { done } = first;
      const { text, ends, rest } = cut(first.text);
      if (ends && text.length > 1) {
        write(text.slice(0, -1));
        held.unshift({ text: text.at(-1) + rest, from: now() + ENTER, done });
        continue;
      }
      write(text);
      if (ends) enterAt = now();
      if (rest) held.unshift({ text: rest, follows: ends || first.follows, done });
      else done(true);
    }
    if (!held.length) return;
    timer = setTimeout(pump, held[0].from ? Math.max(1, held[0].from - now()) : STEP);
    timer.unref?.();
  }

  return {
    /**
     * @param {string} text Enter is `\r`
     * @returns {Promise<boolean>} true once the program has all of it, false if it ended first
     */
    type(text) {
      if (closed || !text) return Promise.resolve(!closed);
      let done;
      const went = new Promise((resolve) => { done = resolve; });
      let rest = text;
      // Ctrl+C is for whatever runs now, so it doesn't stand in the queue. What waits there isn't lost.
      if (write && rest.startsWith(CTRL_C)) {
        write(CTRL_C);
        rest = rest.slice(1);
        // The program probably ends of it, and what comes next is for the shell.
        enterAt = now();
      }
      if (rest) held.push({ text: rest, follows: rest !== text, done });
      else done(true);
      pump();
      return went;
    },
    /** What the program printed. */
    heard() { heardAt = now(); },
    /** The program is alive. */
    open(fn) {
      write = fn;
      pump();
    },
    close() {
      closed = true;
      for (const { done } of held.splice(0)) done(false);
      clearTimeout(timer);
    },
  };
}
