// Built from canon/harbour-os/controls/assistant/small.md, "Saying what came of it": what came back, as words.

/** Cuts a text, keeping its beginning and its end. */
export function cut(text, max) {
  if (text.length <= max) return text;
  const note = ' […] ';
  const head = Math.ceil((max - note.length) / 2);
  return text.slice(0, head) + note + text.slice(text.length - (max - note.length - head));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const letter = (all, name) => {
  if (name[0] !== '#') return ENTITIES[name] ?? all;
  const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
};

/** The words of a page in HTML. Anything else stays as it is. */
export function words(text) {
  if (!/<(!doctype html|html|head|body)[\s>]|<\/(p|div|a|li|h[1-6])>/i.test(text)) return text;
  return text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|svg|noscript|template)\b[\s\S]*?(<\/\1\s*>|$)/gi, ' ')
    .replace(/<\/?(p|div|br|li|ul|ol|tr|table|h[1-6]|title|section|article|header|footer|nav)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, letter)
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim();
}

/** What an action that reads came back with. `page` for what was fetched. */
export function result(plan, answer) {
  if (plan.action === 'look_up') return [answer.title, answer.text, answer.address].filter(Boolean).join('\n');
  if (Array.isArray(answer.items)) {
    return answer.items.length ? answer.items.map((i) => typeof i === 'string' ? i : `${i.name ?? i.path}${i.kind === 'folder' || i.folder ? '/' : ''}`).join('\n') : 'The folder is empty.';
  }
  const text = String(answer.text ?? '');
  return plan.page ? words(text) : text;
}

/** Why it hasn't happened, or null. A command that ends badly hasn't done what was asked, whatever `ok` says. */
export function failure(answer) {
  if (answer.ok === false) return String(answer.message ?? 'It didn’t work.');
  if (answer.ended === true && answer.exit) {
    const said = String(answer.text ?? '').trim().split('\n').at(-1);
    return said ? `That didn’t work: ${said}` : `That didn’t work (code ${answer.exit}).`;
  }
  return null;
}
