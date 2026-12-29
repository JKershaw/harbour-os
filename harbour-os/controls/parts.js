// Built from canon/harbour-os/controls.md, "Look": what there is to see as lines and things, and how a long one is cut
// into parts.
//
// A document is `{ lines, heads, things }`: `heads` says which lines are headings, and a thing's `at` which line it is on.

const MOST_TEXT = 8000;
const MOST_THINGS = 200;

export const empty = () => ({ lines: [], heads: [], things: [] });
export const said = (text) => ({ ...empty(), lines: String(text).split('\n') });

/** Puts `more` at the end of `doc`, with an empty line between them unless `close`. */
export function append(doc, more, { close = false } = {}) {
  if (!more.lines.length && !more.things.length) return doc;
  if (!close && doc.lines.length) doc.lines.push('');
  const from = doc.lines.length;
  for (const line of more.lines) doc.lines.push(line);
  for (const head of more.heads) doc.heads.push(head + from);
  for (const thing of more.things) doc.things.push({ ...thing, at: (thing.at ?? 0) + from });
  return doc;
}

export const textOf = (doc) => doc.lines.join('\n').trim();
const bare = ({ at, ...thing }) => thing;

/** The lines from `from` to `to`, as pieces that are each short enough. */
function cut(lines, things, from, to) {
  const pieces = [];
  let text = [];
  let held = [];
  let length = 0;
  const close = () => { if (text.length || held.length) pieces.push({ text: text.join('\n').trim(), things: held }); text = []; held = []; length = 0; };
  for (let at = from; at < to; at++) {
    const line = lines[at] ?? '';
    const here = things.get(at) ?? [];
    // A line that fits in a piece of its own goes to the next one whole.
    if (held.length + here.length > MOST_THINGS || (length + line.length > MOST_TEXT && line.length <= MOST_TEXT)) close();
    let rest = line;
    while (length + rest.length > MOST_TEXT) {
      const room = Math.max(0, MOST_TEXT - length);
      if (room) text.push(rest.slice(0, room));
      close();
      rest = rest.slice(room);
    }
    text.push(rest);
    length += rest.length + 1;
    for (const thing of here) {
      if (held.length >= MOST_THINGS) close();
      held.push(thing);
    }
  }
  close();
  return pieces;
}

/**
 * What `look` answers for a document: `{ text, things, parts }`, or one of its parts when `part` is given. `parts` is
 * empty unless it is long. It gives undefined for a part that isn't there, and the names of those that are.
 */
export function inParts(doc, part) {
  const all = textOf(doc);
  if (part === undefined && all.length <= MOST_TEXT && doc.things.length <= MOST_THINGS) return { text: all, things: doc.things.map(bare), parts: [] };

  const count = Math.max(1, doc.lines.length);
  const things = new Map();
  for (const thing of doc.things) {
    const at = Math.min(thing.at ?? 0, count - 1);
    if (!things.has(at)) things.set(at, []);
    things.get(at).push(bare(thing));
  }
  const heads = [...new Set(doc.heads)].filter((head) => head < count).sort((a, b) => a - b);
  const before = cut(doc.lines, things, 0, heads[0] ?? count);
  const parts = [];
  // What is before the first heading is given straight away, as far as it is short enough.
  before.slice(1).forEach((piece, at) => parts.push({ part: `0.${at + 2}`, title: `More of the start (${at + 2} of ${before.length})`, piece }));
  heads.forEach((head, number) => {
    const title = doc.lines[head].replace(/^#+ /, '').slice(0, 200);
    const pieces = cut(doc.lines, things, head, heads[number + 1] ?? count);
    pieces.forEach((piece, at) => parts.push(pieces.length === 1 ? { part: `${number + 1}`, title, piece }
      : { part: `${number + 1}.${at + 1}`, title: `${title} (${at + 1} of ${pieces.length})`, piece }));
  });

  if (part !== undefined) {
    const found = parts.find((one) => one.part === part);
    return found ? { ...found.piece, parts: [] } : { missing: parts.map((one) => one.part) };
  }
  return { text: before[0]?.text ?? '', things: before[0]?.things ?? [], parts: parts.map(({ part: name, title, piece }) => ({ part: name, title, things: piece.things.length })) };
}
