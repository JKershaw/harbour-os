// Built from canon/harbour-os/controls/assistant/talk.md: shortening, and writing a talk out as text.

/** Cuts the middle out of a text that is longer than `max`, and says how much is missing. */
export function cut(text, max) {
  if (text.length <= max) return text;
  const note = (n) => `\n[… ${n} characters left out …]\n`;
  const keepChars = Math.max(0, max - note(text.length).length);
  const head = Math.ceil(keepChars / 2);
  const tail = keepChars - head;
  return text.slice(0, head) + note(text.length - keepChars) + text.slice(text.length - tail);
}

/** The talk as plain text, shortened, for summing up or for another AI to read. */
export function writeOut(lines, max) {
  return cut(lines.map((line) => {
    if (line.from === 'person') return `Person: ${cut(line.text, 2000)}`;
    if (line.from === 'ai') return `AI: ${cut(line.text, 2000)}`;
    return `Action: ${line.name} ${cut(JSON.stringify(line.input ?? {}), 300)} → ${cut(JSON.stringify(line.answer ?? 'no answer'), 500)}`;
  }).join('\n'), max);
}
