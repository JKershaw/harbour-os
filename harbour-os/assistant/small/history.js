// Built from canon/harbour-os/controls/assistant/small.md: it has room for little, so only the last few messages go.

const ROOM = 9000;

/** Cuts an answer, keeping its beginning and its end. */
export function cut(text, max = 1500) {
  if (text.length <= max) return text;
  const note = ' […] ';
  const head = Math.ceil((max - note.length) / 2);
  return text.slice(0, head) + note + text.slice(text.length - (max - note.length - head));
}

/** The messages to send: the instructions and as much of the past as there is room for. `from` starts the request. */
export function messages(system, history, from) {
  let start = 0;
  let size = system.length + history.reduce((sum, m) => sum + m.content.length, 0);
  while (size > ROOM && start < from) size -= history[start++].content.length;
  while (start < from && history[start].role === 'assistant') start++;
  return [{ role: 'system', content: system }, ...history.slice(start).map(({ role, content }) => ({ role, content }))];
}
