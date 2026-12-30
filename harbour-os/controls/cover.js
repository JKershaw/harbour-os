// Built from canon/harbour-os/controls/actions.md, "No action reads or sets a secret": "also where a narrow terminal or a
// line break cuts it in two".
//
// Permissions covers a kept secret where it stands in one piece, and knows more secrets than it lists. So the lines are
// put together again, Permissions is asked about that, and what it covered there is covered where it came from.

const FRAME = '[\\u2500-\\u257f|]';

/**
 * A line break, with what may stand around it: spaces, the frame of a terminal's box, the `\` of a shell line that goes
 * on, and the `⏎` that a line of Activity has in its place.
 */
export const BREAK = `[ \\t]*(?:${FRAME}[ \\t]*)?(?:\\\\?\\r?\\n|\\\\? ?⏎)(?:[ \\t]*${FRAME})?[ \\t]*`;

const HAS_BREAK = /[\n⏎]/;
const DOTS = '••••••••';

/** `text` without its line breaks, with `between` in their place, and where in `text` each of its letters was. */
function joined(text, between) {
  let out = '';
  const at = [];
  let from = 0;
  const keep = (to) => { for (; from < to; from++) { out += text[from]; at.push(from); } };
  // Only from where a run of spaces begins, or a long one would be gone through once for each of them.
  for (const found of text.matchAll(new RegExp(`(?<![ \\t])${BREAK}`, 'g'))) {
    keep(found.index);
    for (const letter of between) { out += letter; at.push(-1); }
    from = found.index + found[0].length;
  }
  keep(text.length);
  return { out, at };
}

/** Which stretches of `text` `hide` puts dots in the place of, as `[from, to]`. */
function covered(text, hide) {
  // Dots that are there already aren't news.
  const plain = text.replaceAll('•', '\u0001');
  const hidden = hide(plain);
  if (hidden === plain) return [];
  const pieces = hidden.split(DOTS);
  const found = [];
  let from = pieces[0].length;
  for (let number = 1; number < pieces.length; number++) {
    const piece = pieces[number];
    let to = number === pieces.length - 1 ? plain.length - piece.length : plain.indexOf(piece, from + 1);
    if (to < from) to = plain.length;
    found.push([from, to]);
    from = to + piece.length;
  }
  return found;
}

/**
 * `text` with its secrets covered, also those that stand across lines. No line is taken away, so that whoever counts
 * them still can. With `whole`, all of a secret that was cut in two goes, and not only its middle.
 *
 * @param {(text: string) => string} hide Permissions' own
 */
export function cover(text, hide, { whole = false } = {}) {
  let out = hide(text);
  if (typeof out !== 'string' || !HAS_BREAK.test(out)) return out;
  // A line may break inside a word, or instead of the space between two.
  for (const between of ['', ' ']) {
    const one = joined(out, between);
    const gone = new Set();
    const starts = new Set();
    for (const [from, to] of covered(one.out, hide)) {
      // The first four and the last four stay, as Permissions leaves them.
      const more = whole ? 4 : 0;
      let first = true;
      for (let i = Math.max(0, from - more); i < Math.min(one.out.length, to + more); i++) {
        if (one.at[i] < 0) continue;
        gone.add(one.at[i]);
        if (first) starts.add(one.at[i]);
        first = false;
      }
    }
    if (!gone.size) continue;
    let next = '';
    for (let i = 0; i < out.length; i++) next += starts.has(i) ? DOTS : gone.has(i) ? '' : out[i];
    out = next;
  }
  return out;
}
