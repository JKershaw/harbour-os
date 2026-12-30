// Built from canon/harbour-os/files/screen.md ("A text keeps the line ends that it had, line by line"). A text
// field knows only one kind of line end, so the kinds are taken from the text as it was before the change.

/** As a text field has it. */
export const toEditor = (text) => text.replace(/\r\n?/g, '\n');

/**
 * The text as it goes into the file: `typed` is what the field has now, `before` what it was made from, with its
 * line ends, and `caret` where the change ends. A field changes in one place at a time: what is before and
 * after it keeps its line ends, and a new line gets the kind of the line above it.
 */
export function keepEnds(before, typed, caret = typed.length) {
  const ends = before.match(/\r\n?|\n/g) ?? [];
  if (!ends.length) return typed;
  const old = toEditor(before);
  let after = 0; // how much is the same at the end: nothing before the caret
  const most = Math.min(typed.length - caret, old.length);
  while (after < most && old[old.length - 1 - after] === typed[typed.length - 1 - after]) after++;
  let same = 0;
  const limit = Math.min(old.length, typed.length) - after;
  while (same < limit && old[same] === typed[same]) same++;
  const count = (text) => text.split('\n').length - 1;
  const first = count(old.slice(0, same));
  const last = count(old.slice(old.length - after)); // line ends that follow the change
  const added = typed.slice(same, typed.length - after);
  const above = ends[first - 1];
  // Whole lines put in above a line are like the one above them. Anything else splits the line that it is
  // typed into, which hands its kind to the new one.
  const whole = (!same || old[same - 1] === '\n') && added.endsWith('\n') && same < old.length && old[same] !== '\n';
  const own = last ? ends[ends.length - last] : undefined;
  const kind = (whole ? above ?? own : own ?? above) ?? ends[0];
  const all = [...ends.slice(0, first), ...Array(count(added)).fill(kind), ...ends.slice(ends.length - last)];
  return typed.split('\n').reduce((text, line, i) => (i ? text + all[i - 1] + line : line), '');
}
