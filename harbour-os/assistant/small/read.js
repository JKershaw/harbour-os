// Built from canon/harbour-os/controls/assistant/small.md, "Forgiving about form, strict about what is done".

const ACTION = /^(open|colou?rs?|folder|copy|rename|delete|write|read|run|install|look[ _]?up|fetch)\s*:(.*)$/i;
const NAMES = ['open', 'colours', 'colors', 'folder', 'copy', 'rename', 'delete', 'write', 'read', 'run', 'install', 'look up', 'fetch'];

export const isAddress = (text) => /^https?:\/\/\S+$/i.test(text);

/** Without the thoughts, also one that is still being written. */
export const withoutThoughts = (raw) => raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/<(t(h(i(n(k)?)?)?)?)?$/, '').trim();

/** Quotes, backticks and a full stop around a value. A dot that stands alone, as in `du -sh .`, is part of it. */
export function bare(value) {
  let text = value.trim();
  for (;;) {
    const next = text.replace(/(?<=[^\s./])\.$/, '').replace(/^(["'`])((?:(?!\1)[\s\S])*)\1$/, '$2').replace(/^“([^“”]*)”$/, '$1').trim();
    if (next === text) return text;
    text = next;
  }
}

/** JSON and nothing else is no answer in words. */
function isData(text) {
  const inside = text.replace(/^```\w*\s*|\s*```$/g, '').trim();
  if (/^[[{][[\]{}\s,]*$/.test(inside)) return true;
  if (!/^[[{]/.test(inside)) return false;
  try { JSON.parse(inside); return true; } catch { return false; }
}

/** The first line that says something, without a fence or quotes around it. */
function firstLine(text) {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l && !/^```\w*$/.test(l)) ?? '';
  return line.replace(/^(`{1,3}|["'])([\s\S]*)\1\.?$/, '$2').replace(/^“([\s\S]*)”\.?$/, '$1').trim();
}

/**
 * What the AI answered: `{ name, value }` for an action, `{ text }` for words, which stay as they are,
 * or `{ empty: true }`. `opens` are the names of the apps and screens.
 */
export function read(raw, opens = []) {
  const text = withoutThoughts(raw);
  const line = firstLine(text);
  const named = (word) => opens.find((n) => n.toLowerCase() === bare(word).toLowerCase());
  const found = ACTION.exec(line);
  if (found) {
    let name = found[1].toLowerCase().replace(/^colou?rs?$/, 'colours').replace(/^look[ _]?up$/, 'look up');
    let value = found[2].trim();
    if (name === 'run' && named(value)) name = 'open';
    if ((name === 'read' || name === 'open') && isAddress(bare(value))) name = 'fetch';
    return { name, value };
  }
  if (named(line)) return { name: 'open', value: line };
  if (!text || isData(text)) return { empty: true };
  return { text };
}

/** While it is being written: what can be shown, which is nothing as long as it may still turn into an action. */
export function showable(raw, opens = []) {
  const text = withoutThoughts(raw);
  const start = text.replace(/^(```\w*\s*|["'`“\s])+/, '').toLowerCase();
  if (!start || /^[[{]/.test(start) || /^`{1,3}\w*$/.test(text)) return '';
  const head = start.split('\n')[0];
  if (ACTION.test(head)) return '';
  const mayBecome = NAMES.some((n) => n.startsWith(head.trimEnd()) || (head.startsWith(n) && /^\s*:?\s*$/.test(head.slice(n.length))))
    || opens.some((n) => `${n.toLowerCase()}."'\``.startsWith(head));
  // Whatever is held back is shown when the answer is whole.
  return mayBecome ? '' : text;
}
