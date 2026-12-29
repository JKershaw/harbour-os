// Page: harbour-os/things.md. What a program has printed: the newest million characters, kept with the program.

const KEPT = 1_000_000;

export function createOutput(limit = KEPT) {
  let pieces = [];
  let length = 0;
  let listeners = new Set();

  /** Lets go of the oldest, up to the start of a line, so that no colour code is cut in two. */
  function trim() {
    while (length - pieces[0].length >= limit) length -= pieces.shift().length;
    if (length <= limit) return;
    const first = pieces[0];
    const least = length - limit;
    const end = first.indexOf('\n', least - 1);
    const from = end >= 0 && end - least < 10000 ? end + 1 : least;
    length -= from;
    pieces[0] = first.slice(from);
  }

  return {
    add(text) {
      if (!text) return;
      pieces.push(text);
      length += text.length;
      if (length > limit) trim();
      else if (pieces.length > 2000) pieces = [pieces.join('')];
      for (const fn of [...listeners]) fn(text);
    },
    /** @param {(text: string) => void} fn gets what is kept first, and then each piece as it comes */
    on(fn) {
      const mine = (text) => fn(text);
      const kept = pieces.join('');
      listeners.add(mine);
      if (kept) mine(kept);
      return () => listeners.delete(mine);
    },
    text: () => pieces.join(''),
    drop() {
      pieces = [];
      length = 0;
    },
  };
}

const CODE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[([0-9;?<=>]*)[ -/]*([@-~])|\x1b[PX^_][^\x1b]*\x1b\\|\x1b[()*+#][0-9A-Za-z]|\x1b[ -~]|[\x00-\x08\x0b-\x1a\x1c-\x1f\x7f]|\r|\n|\t/g;

/**
 * What a person would read: without colour codes, and a line that was written over only as it was last.
 * @param {string} raw
 */
export function plain(raw) {
  const lines = [''];
  let row = 0;
  let column = 0;
  let top = 0;
  const put = (text) => {
    if (!text) return;
    const old = lines[row];
    lines[row] = old.length === column ? old + text : old.slice(0, column).padEnd(column) + text + old.slice(column + text.length);
    column += text.length;
  };
  const go = (to) => {
    row = Math.max(top, Math.min(to, top + 1000));
    while (lines.length <= row) lines.push('');
  };
  let at = 0;
  for (const found of raw.matchAll(CODE)) {
    put(raw.slice(at, found.index));
    at = found.index + found[0].length;
    const [code, values, letter] = found;
    if (code === '\n') {
      row += 1;
      if (row === lines.length) lines.push('');
      if (row - top > 1000) top = row - 1000;
      column = 0;
    } else if (code === '\r') column = 0;
    else if (code === '\b') column = Math.max(0, column - 1);
    else if (code === '\t') put(' '.repeat(8 - (column % 8)));
    else if (letter) {
      const [one, two] = values.split(';').map(Number);
      const n = one || 1;
      if (letter === 'A') go(row - n);
      else if (letter === 'B') go(row + n);
      else if (letter === 'C') column += n;
      else if (letter === 'D') column = Math.max(0, column - n);
      else if (letter === 'G') column = n - 1;
      else if (letter === 'H' || letter === 'f') {
        go(top + n - 1);
        column = (two || 1) - 1;
      } else if (letter === 'K') {
        const old = lines[row];
        if (one === 2) lines[row] = '';
        else if (one === 1) lines[row] = ' '.repeat(Math.min(column, old.length)) + old.slice(column);
        else lines[row] = old.slice(0, column);
      } else if (letter === 'J') {
        if (one >= 2) {
          // A cleared screen starts a new one below what was said before.
          top = lines.length;
          lines.push('');
          row = top;
          column = 0;
        } else if (!one) {
          lines.length = row + 1;
          lines[row] = lines[row].slice(0, column);
        }
      }
    }
  }
  put(raw.slice(at));
  return lines.map((line) => line.trimEnd()).join('\n').trimEnd();
}

/** The last lines of a text. */
export const lastLines = (text, count) => text.split('\n').slice(-count).join('\n');
