// POSIX expressions, as grep and sed take them, turned into JavaScript's. Built from canon/harbour-os/commands.md.
const CLASS = { alpha: '\\p{L}', digit: '0-9', alnum: '\\p{L}\\p{N}', upper: '\\p{Lu}', lower: '\\p{Ll}', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`\\{-~', xdigit: '0-9A-Fa-f', cntrl: '\\x00-\\x1f\\x7f', print: '\\x20-\\x7e\\u{a0}-\\u{10ffff}', graph: '\\x21-\\x7e\\u{a1}-\\u{10ffff}' };
const W = '[\\p{L}\\p{N}_]';
const lit = (c) => (/[\\^$.*+?()[\]{}|/]/.test(c) ? `\\${c}` : c);
export class BadRegex extends Error {}

/** @param {string} p @param {{ext?: boolean, sed?: boolean}} o @returns {{source: string, groups: number}} */
export function posix(p, { ext = false, sed = false } = {}) {
  let out = ''; let groups = 0; let open = 0; let atom = false; // atom: is there something for * to repeat
  const start = () => out === '' || /(^|[^\\])(\\\\)*(\((\?:)?|\|)$/.test(out);
  for (let i = 0; i < p.length; i++) {
    let c = p[i]; let special = ext && '(){}|+?'.includes(c);
    if (c === '\\') {
      c = p[++i];
      if (c === undefined) throw new BadRegex('Trailing backslash');
      if ('(){}|+?'.includes(c) && !ext) special = true;
      else {
        if (/[1-9]/.test(c)) { if (Number(c) > groups) throw new BadRegex('Invalid back reference'); out += `(?:\\${c})`; } else if (c === 'w') out += W; else if (c === 'W') out += '[^\\p{L}\\p{N}_]'; else if (c === 's' || c === 'S') out += `\\${c}`;
        else if (c === 'b') out += `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`; else if (c === 'B') out += `(?:(?<=${W})(?=${W})|(?<!${W})(?!${W}))`; else if (c === '<') out += `(?<!${W})(?=${W})`; else if (c === '>') out += `(?<=${W})(?!${W})`; else if (c === '`') out += '(?<![\\s\\S])'; else if (c === "'") out += '(?![\\s\\S])';
        else if (c === 'n') out += '\\n'; else if (sed && 'tfvra'.includes(c)) out += c === 'a' ? '\\x07' : `\\${c}`; else out += lit(c);
        atom = true; continue;
      }
    }
    if (special) {
      if (c === '(') { out += '('; groups++; open++; atom = false; continue; }
      if (c === ')') { if (!open) { if (ext) { out += '\\)'; atom = true; continue; } throw new BadRegex('Unmatched ) or \\)'); } open--; out += ')'; atom = true; continue; }
      if (c === '|') { out += '|'; atom = false; continue; }
      if (c === '{') {
        const m = (ext ? /^\{(\d*)(,?)(\d*)\}/ : /^\{(\d*)(,?)(\d*)\\\}/).exec(p.slice(i));
        if (m && (m[1] || m[2]) && atom) { if (m[3] && Number(m[3]) < Number(m[1])) throw new BadRegex('Invalid content of \\{\\}'); out = again(out); out += `{${m[1] || 0}${m[2]}${m[3]}}`; i += m[0].length - 1; continue; }
        if (!ext) throw new BadRegex(m ? 'Invalid preceding regular expression' : 'Unmatched { or \\{'); out += '\\{'; atom = true; continue;
      }
      if (c === '+' || c === '?') { if (!atom) { out += `\\${c}`; atom = true; } else { out = again(out); out += c; } continue; }
      out += lit(c); atom = true; continue;
    }
    if (c === '*') { if (!atom) { if (ext && !start()) continue; out += '\\*'; atom = true; } else { out = again(out); out += '*'; } continue; }
    if (c === '^' && (ext || start())) { out += '^'; atom = false; continue; }
    if (c === '$' && (ext || i === p.length - 1 || p.startsWith('\\)', i + 1) || p.startsWith('\\|', i + 1))) { out += '$'; atom = false; continue; }
    if (c === '.') { out += '[^\\n]'; if (sed) out = `${out.slice(0, -5)}[\\s\\S]`; atom = true; continue; }
    if (c === '[') {
      let j = i + 1; let neg = ''; if (p[j] === '^') { neg = '^'; j++; } let set = ''; let first = true;
      for (; ; j++, first = false) {
        const d = p[j]; if (d === undefined) throw new BadRegex('Unmatched [, [^, [:, [., or [=');
        if (d === ']' && !first) break;
        if (d === '[' && /[:.=]/.test(p[j + 1] ?? '')) { const e = p.indexOf(`${p[j + 1]}]`, j + 2); if (e > 0) { const n = p.slice(j + 2, e); if (p[j + 1] === ':') { if (!CLASS[n]) throw new BadRegex('Invalid character class name'); set += CLASS[n]; } else set += lit(n); j = e + 1; continue; } }
        if (d === '\\') { if (sed && /[ntrfv\]\\]/.test(p[j + 1] ?? '') && p[j + 1] !== ']') { set += `\\${p[++j]}`; } else set += '\\\\'; continue; }
        if (d === '-') { set += first || p[j + 1] === ']' ? '\\-' : '-'; continue; }
        if (p[j + 1] === '-' && p[j + 2] !== undefined && p[j + 2] !== ']' && p[j + 2] !== '[' && d > p[j + 2]) throw new BadRegex('Invalid range end');
        set += /[\]\\^[]/.test(d) ? `\\${d}` : d;
      }
      out += `[${neg}${set}${neg && !sed ? '\\n' : ''}]`; i = j; atom = true; continue;
    }
    const code = p.codePointAt(i); if (code > 0xffff) { out += String.fromCodePoint(code); i++; } else out += lit(c);
    atom = true;
  }
  if (open) throw new BadRegex('Unmatched ( or \\(');
  return { source: longest(out), groups };
}
/** a** is a* : JavaScript doesn't allow two in a row. */
const again = (out) => (/(^|[^\\])(\\\\)*([*+?]|\{\d*,?\d*\})$/.test(out) ? out.replace(/((?:\\.|\((?:[^()\\]|\\.)*\)|\[(?:[^\]\\]|\\.)*\]|[^\\])(?:[*+?]|\{\d*,?\d*\}))$/, '(?:$1)') : out);
/** POSIX takes the longest of several alternatives and JavaScript the first. Plain words are put in order of length. */
function longest(s) {
  const plain = /^(?:[^\\()[\]{}|*+?.^$]|\\[.*+?()[\]{}|/$^\\])+$/;
  const order = (t) => { const a = t.split(/(?<!\\)\|/); return a.length > 1 && a.every((x) => plain.test(x)) ? a.map((x, i) => [x, i]).sort((x, y) => y[0].length - x[0].length || x[1] - y[1]).map((x) => x[0]).join('|') : t; };
  return s.includes('|') ? order(s.replace(/\(([^()]*)\)/g, (m, t) => `(${order(t)})`)) : s;
}
export function regex(p, { ext, sed, icase, flags = '', perl = false } = {}) {
  if (perl) { try { return new RegExp(p.replace(/\\h/g, '[ \\t]').replace(/\(\?i\)/g, () => { icase = true; return ''; }).replace(/\\K/g, () => { throw new BadRegex('\\K is not supported'); }), `${flags}${icase ? 'i' : ''}`); } catch (e) { throw new BadRegex(e.message); } }
  const { source } = posix(p, { ext, sed });
  try { return new RegExp(source, `u${flags}${icase ? 'i' : ''}`); } catch { throw new BadRegex('Invalid regular expression'); }
}
