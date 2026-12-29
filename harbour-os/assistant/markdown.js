// Built from canon/harbour-os/controls/assistant.md: headings, lists, bold, links and code are shown as such.
// Everything is built as elements and text, never as HTML, because what an AI writes is a stranger's.
import { el } from './dom.js';

const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*(?=\S)([\s\S]*?\S)\*\*|(?<![\w])__(?=\S)([\s\S]*?\S)__(?![\w])|(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])|(?<![\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w])|(!?)\[([^\]\n]*)\]\((\S+?)(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>()"'`]*[^\s<>()"'`.,;:!?*_])/g;

function inline(text, onLink) {
  const out = [];
  let from = 0;
  const link = (address, label) => {
    if (!/^(https?:|mailto:)/i.test(address)) return document.createTextNode(label);
    return el('a', {
      href: address, target: '_blank', rel: 'noopener noreferrer',
      onclick: (e) => { if (onLink?.(address)) e.preventDefault(); },
    }, ...inline(label === address ? '' : label), label === address ? address : '');
  };
  for (const m of text.matchAll(INLINE)) {
    out.push(text.slice(from, m.index));
    from = m.index + m[0].length;
    if (m[1]) out.push(el('code', { text: m[2].replace(/^ (.*) $/, '$1') }));
    else if (m[3] ?? m[4]) out.push(el('strong', {}, ...inline(m[3] ?? m[4], onLink)));
    else if (m[5] ?? m[6]) out.push(el('em', {}, ...inline(m[5] ?? m[6], onLink)));
    // A picture is only linked: fetching it would tell its maker something.
    else if (m[9]) out.push(link(m[9], m[8] || m[9]));
    else out.push(link(m[10], m[10]));
  }
  out.push(text.slice(from));
  return out;
}

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

/** The elements that show a piece of Markdown. `onLink(address)` may take a link over, and says so with true. */
export function markdown(text, onLink) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const starts = (line) => /^\s*(```|~~~|#{1,6}\s|>)/.test(line) || ITEM.test(line) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line);
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) i++;
    else if ((m = /^\s*(```|~~~)/.exec(line))) {
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) code.push(lines[i]);
      i++;
      out.push(el('pre', {}, el('code', { text: code.join('\n') })));
    } else if ((m = /^\s*(#{1,6})\s+(.*)$/.exec(line))) {
      out.push(el(`h${Math.min(6, m[1].length + 2)}`, {}, ...inline(m[2].replace(/\s+#+$/, ''), onLink)));
      i++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push(el('hr'));
      i++;
    } else if (/^\s*>/.test(line)) {
      const quoted = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quoted.push(lines[i].replace(/^\s*>\s?/, ''));
      out.push(el('blockquote', {}, ...markdown(quoted.join('\n'), onLink)));
    } else if (ITEM.test(line)) {
      const [, indent, mark] = ITEM.exec(line);
      const list = el(/\d/.test(mark) ? 'ol' : 'ul', { start: /\d/.test(mark) && parseInt(mark, 10) !== 1 ? parseInt(mark, 10) : null });
      while (i < lines.length) {
        const item = ITEM.exec(lines[i]);
        if (!item || item[1].length > indent.length + 1 || /\d/.test(item[2]) !== /\d/.test(mark)) break;
        const own = [item[3]];
        // What is indented further, also after an empty line, belongs to this item.
        for (i++; i < lines.length; i++) {
          const deeper = lines[i].length - lines[i].trimStart().length > indent.length + 1;
          if (deeper) own.push(lines[i].slice(indent.length + 2));
          else if (!lines[i].trim() && (lines[i + 1]?.length - lines[i + 1]?.trimStart().length > indent.length + 1 || ITEM.test(lines[i + 1] ?? ''))) continue;
          else if (lines[i].trim() && !starts(lines[i]) && lines[i - 1]?.trim()) own.push(lines[i].trim());
          else break;
        }
        const [first, ...rest] = own;
        const children = markdown(rest.join('\n'), onLink);
        list.append(el('li', {}, ...inline(first, onLink), ...children));
      }
      out.push(list);
    } else if (line.includes('|') && /^[\s|:-]*-[\s|:-]*$/.test(lines[i + 1] ?? '')) {
      const row = (tag, source) => el('tr', {}, ...cells(source).map((c) => el(tag, {}, ...inline(c, onLink))));
      const head = el('thead', {}, row('th', line));
      const body = el('tbody');
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) body.append(row('td', lines[i]));
      out.push(el('div', { class: 'assistant-table' }, el('table', {}, head, body)));
    } else {
      const paragraph = [line];
      for (i++; i < lines.length && lines[i].trim() && !starts(lines[i]); i++) paragraph.push(lines[i]);
      const p = el('p');
      paragraph.forEach((part, n) => p.append(...(n ? [el('br')] : []), ...inline(part, onLink)));
      out.push(p);
    }
  }
  return out;
}
