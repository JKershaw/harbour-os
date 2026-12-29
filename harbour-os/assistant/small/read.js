// Built from canon/harbour-os/controls/assistant/small.md, "It is forgiving about form".

export const NAMES = ['open', 'run', 'install', 'write_file', 'read_file', 'change', 'close', 'say'];
const MAIN = { say: 'text', run: 'command', open: 'app', install: 'source', read_file: 'path', write_file: 'path', change: 'look' };

const withoutThoughts = (raw) => raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '');

/** JSON with the slips small models make put right: new lines inside texts, and a comma too many. */
function parse(text) {
  let out = '';
  let inText = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inText) {
      if (c === '\\') { out += c + (text[++i] ?? ''); continue; }
      if (c === '"') inText = false;
      else if (c < ' ') { out += JSON.stringify(c).slice(1, -1); continue; }
    } else if (c === '"') inText = true;
    else if (c === ',' && /^\s*[}\]]/.test(text.slice(i + 1))) continue;
    out += c;
  }
  try { return JSON.parse(out); } catch { return undefined; }
}

/** Where the object that starts at `from` ends, and what would be needed to close it if it doesn't. */
function span(text, from) {
  let depth = 0;
  let inText = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (inText) {
      if (c === '\\') i++;
      else if (c === '"') inText = false;
    } else if (c === '"') inText = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return { end: i + 1, missing: 0 };
  }
  return { end: text.length, missing: inText ? -1 : depth };
}

/** Puts an object into `{ name, input }`. `name` may be one that doesn't exist. */
function asAction(object) {
  let name = typeof object.do === 'string' ? object.do.trim() : null;
  let input;
  if (name !== null) {
    const { do: _, input: given, ...rest } = object;
    input = given ?? rest;
  } else {
    name = NAMES.find((n) => Object.hasOwn(object, n)) ?? '';
    input = name ? object[name] : object;
  }
  if (typeof input === 'string') input = { [MAIN[name] ?? 'text']: input };
  return { name, input };
}

/**
 * What the AI wrote: `{ actions: [{ name, input }] }`, or `{ text }` for words without any JSON,
 * or `{ broken: true }` for JSON that can't be read. With `empty`, it is JSON that says nothing, such as `{}`.
 */
export function read(raw) {
  const text = withoutThoughts(raw);
  const actions = [];
  for (let i = text.indexOf('{'); i >= 0; i = text.indexOf('{', i)) {
    const { end, missing } = span(text, i);
    const object = missing < 0 ? undefined : parse(text.slice(i, end) + '}'.repeat(missing));
    if (object && typeof object === 'object' && Object.keys(object).length) {
      actions.push(asAction(object));
      i = end;
    } else i += 1;
  }
  if (actions.length) return { actions };
  if (/\{\s*["']?(do|input|say|open|run)["']?\s*:/.test(text) || /\{\s*"/.test(text)) return { broken: true };
  const words = text.replace(/```\w*/g, '').trim();
  if (isData(words)) return { broken: true, empty: true };
  // Words in quotes, and nothing else, are JSON too: without the quotes they are what was said.
  const quoted = /^"[\s\S]*"$/.test(words) ? parse(words) : undefined;
  return { text: typeof quoted === 'string' ? quoted : words };
}

/**
 * JSON that says nothing: an empty object or a list. In the middle of a sentence `{}` or `[1]` are words, so it counts
 * when it is all there is, when it starts or ends the answer, or when it is a list of texts or objects.
 */
function isData(words) {
  if (/^[[{][[\]{}\s,]*$/.test(words)) return true;
  if (/^\{\s*\}|(^|[:.!?]\s*)\{\s*\}$/.test(words) || /\[\s*["{[]/.test(words)) return true;
  // A list that was cut off.
  if (/^\[\s*(-?\d+\s*,|true\b|false\b|null\b)[^\]]*$/.test(words)) return true;
  const end = /(?:^|[:.!?]\s*)(\[[^[\]]*\])$/.exec(words)?.[1] ?? words;
  return end.startsWith('[') && Array.isArray(parse(end));
}

/** While the answer is being written: the part of what it says that is there, if it starts with `say`. */
export function saying(raw) {
  const text = withoutThoughts(raw);
  const from = text.indexOf('{');
  if (from < 0) return '';
  const start = /^(?:\{\s*)+(?:"do"\s*:\s*"say"\s*,\s*(?:"input"\s*:\s*\{\s*)?"text"|"say"\s*:\s*\{\s*"text"|"say")\s*:\s*"/.exec(text.slice(from));
  if (!start) return '';
  let body = '';
  for (let i = from + start[0].length; i < text.length; i++) {
    const c = text[i];
    if (c === '"') break;
    if (c !== '\\') { body += c < ' ' ? JSON.stringify(c).slice(1, -1) : c; continue; }
    const length = text[i + 1] === 'u' ? 6 : 2;
    if (i + length > text.length) break;
    body += text.slice(i, i + length);
    i += length - 1;
  }
  try { return JSON.parse(`"${body}"`).replace(/[\ud800-\udbff]$/, ''); } catch { return ''; }
}
