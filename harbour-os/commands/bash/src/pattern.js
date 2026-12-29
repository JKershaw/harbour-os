// Patterns such as *.js: matching text against them, and finding the files they name.
// Built from canon/packs/shell-commands.md (bash). In a pattern, a backslash makes the next character ordinary.
import fs from 'node:fs';
import path from 'node:path';

const CLASSES = { alpha: 'A-Za-z\\p{L}', digit: '0-9', alnum: 'A-Za-z0-9\\p{L}\\p{N}', upper: 'A-Z\\p{Lu}', lower: 'a-z\\p{Ll}', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', print: '\\x20-\\x7e\\u{a0}-\\u{10ffff}', graph: '\\x21-\\x7e\\u{a1}-\\u{10ffff}', cntrl: '\\x00-\\x1f\\x7f', xdigit: '0-9A-Fa-f', word: '\\w' };
const esc = (c) => (/[\\^$.*+?()[\]{}|/]/.test(c) ? `\\${c}` : c);
const escIn = (c) => (/[\\^$.*+?()[\]{}|/-]/.test(c) ? `\\${c}` : c);
const cache = new Map();

export const hasGlob = (p, ext) => /(^|[^\\])(\\\\)*([*?]|\[.*\])/s.test(p) || (ext && /(^|[^\\])(\\\\)*[@+!]\(/.test(p));
export const unescapePattern = (p) => p.replace(/\\([\s\S])/g, '$1');

/** The text of a regular expression for a pattern. @param {{ext?: boolean, path?: boolean}} o */
export function toRegex(p, o = {}, inner = false) {
  let r = '';
  const star = o.path ? '[^/]*' : '[\\s\\S]*'; const any = o.path ? '[^/]' : '[\\s\\S]';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (o.ext && '?*+@!'.includes(c) && p[i + 1] === '(') {
      const e = closeParen(p, i + 2);
      if (e > 0) {
        const alts = splitAlts(p.slice(i + 2, e)).map((a) => toRegex(a, o, true)).join('|');
        if (c === '!') { const rest = toRegex(p.slice(e + 1), o, inner); r += `(?:(?!(?:${alts})${rest}${inner ? '' : '$'})${star})`; } else r += `(?:${alts})${c === '@' ? '' : c}`;
        i = e; continue;
      }
    }
    if (c === '*') { while (p[i + 1] === '*' && !(o.ext && p[i + 2] === '(')) i++; r += star; } else if (c === '?') r += any;
    else if (c === '\\') { i++; r += i < p.length ? esc(p[i]) : '\\\\'; } else if (c === '[') {
      const b = bracket(p, i); if (b) { r += o.path ? `(?!/)${b.text}` : b.text; i = b.end; } else r += '\\[';
    } else r += esc(c);
  }
  return r;
}
function closeParen(p, i) { let d = 1; for (; i < p.length; i++) { if (p[i] === '\\') i++; else if (p[i] === '(') d++; else if (p[i] === ')' && --d === 0) return i; } return -1; }
function splitAlts(s) { const out = ['']; let d = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '\\') { out[out.length - 1] += c + (s[++i] ?? ''); continue; } if (c === '(') d++; else if (c === ')') d--; if (c === '|' && !d) out.push(''); else out[out.length - 1] += c; } return out; }
function bracket(p, i) {
  let j = i + 1; let neg = false; let set = '';
  if (p[j] === '!' || p[j] === '^') { neg = true; j++; }
  for (let first = true; ; first = false, j++) {
    const c = p[j];
    if (c === undefined) return null;
    if (c === ']' && !first) break;
    if (c === '[' && p[j + 1] === ':') { const e = p.indexOf(':]', j + 2); const k = e > 0 && CLASSES[p.slice(j + 2, e)]; if (k) { set += k; j = e + 1; continue; } }
    if (c === '\\') { j++; if (p[j] === undefined) return null; set += escIn(p[j]); continue; }
    if (c === '-' && !first && p[j + 1] !== ']' && set && p[j + 1] !== undefined) { set += '-'; continue; }
    set += c === '-' ? '\\-' : c === '[' || c === ']' || c === '&' || c === '~' ? `\\${c}`.replace('\\&', '&').replace('\\~', '~') : escIn(c);
  }
  return { text: `[${neg ? '^' : ''}${set}]`, end: j };
}
export function compile(p, { ext = true, nocase = false, pathMode = false } = {}) {
  const key = `${ext}${nocase}${pathMode}${p}`;
  let r = cache.get(key);
  if (!r) {
    try { r = new RegExp(`^(?:${toRegex(p, { ext, path: pathMode })})$`, nocase ? 'iu' : 'u'); } catch { r = { test: (s) => s === p }; }
    if (cache.size > 500) cache.clear();
    cache.set(key, r);
  }
  return r;
}
export const matches = (s, p, o) => compile(p, o).test(s);

/** Removes a match from the start or end: ${x#p}, ${x##p}, ${x%p} and ${x%%p}. */
export function strip(s, p, op, o) {
  if (!hasGlob(p, true)) {
    const t = unescapePattern(p);
    if (op[0] === '#') return t && s.startsWith(t) ? s.slice(t.length) : s;
    return t && s.endsWith(t) ? s.slice(0, s.length - t.length) : s;
  }
  const re = compile(p, o); const n = s.length;
  if (op === '#') { for (let i = 0; i <= n; i++) if (re.test(s.slice(0, i))) return s.slice(i); } else if (op === '##') { for (let i = n; i >= 0; i--) if (re.test(s.slice(0, i))) return s.slice(i); } else if (op === '%') { for (let i = n; i >= 0; i--) if (re.test(s.slice(i))) return s.slice(0, i); } else for (let i = 0; i <= n; i++) if (re.test(s.slice(i))) return s.slice(0, i);
  return s;
}
/** ${x/p/r}. `rep` is a function of the text that matched. */
export function replace(s, p, op, rep, o) {
  if (p === '') return op === '/#' ? rep('') + s : op === '/%' ? s + rep('') : s;
  let src;
  try { src = toRegex(p, { ext: o.ext }); new RegExp(src, 'u'); } catch { return s; }
  // Bash takes the longest match at each place; a greedy expression does too, except between alternatives
  const flags = `u${op === '//' ? 'g' : ''}${o.nocase ? 'i' : ''}`;
  const re = new RegExp(op === '/#' ? `^(?:${src})` : op === '/%' ? `(?:${src})$` : `(?:${src})`, flags);
  let done = false;
  return s.replace(re, (m) => { if (m === '' && op === '//' && s !== '') { return done ? m : m; } done = true; return rep(m); });
}

/** Names in byte order, near enough to what the original prints in the C.UTF-8 locale. */
export const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The files a pattern names, sorted, or [] for none. */
export function glob(p, cwd, o) {
  const parts = p.split('/');
  let found = [''];
  if (parts[0] === '') { found = ['/']; parts.shift(); while (parts[0] === '') parts.shift(); }
  parts.forEach((part, i) => {
    const last = i === parts.length - 1; const next = [];
    if (part === '') { if (last) found = found.filter((f) => isDir(path.resolve(cwd, f))).map((f) => (f.endsWith('/') ? f : `${f}/`)); return; }
    const join = (f, n) => (f === '' || f.endsWith('/') ? f + n : `${f}/${n}`);
    for (const f of found) {
      if (o.globstar && part === '**') {
        const walk = (dir) => {
          let list; try { list = fs.readdirSync(path.resolve(cwd, dir || '.'), { withFileTypes: true }); } catch { return; }
          for (const e of list.sort((a, b) => byName(a.name, b.name))) {
            if (e.name.startsWith('.') && !o.dotglob) continue;
            const t = join(dir, e.name);
            if (e.isDirectory()) { next.push(t); walk(t); } else if (last) next.push(t);
          }
        };
        if (!last) next.push(f); else if (f) next.push(f.endsWith('/') ? f : `${f}/`);
        walk(f); continue;
      }
      if (!hasGlob(part, o.ext)) { const t = join(f, unescapePattern(part)); if (exists(path.resolve(cwd, t))) next.push(t); continue; }
      let list; try { list = fs.readdirSync(path.resolve(cwd, f || '.')); } catch { continue; }
      const re = compile(part, { ext: o.ext, nocase: o.nocase, pathMode: true });
      const dots = o.dotglob || part.startsWith('.') || part.startsWith('\\.');
      if (part.startsWith('.')) list = ['.', '..', ...list].filter((n) => !(n === '.' || n === '..') || (part !== '.*' && part !== '.?*' && !/[*?]/.test(part)));
      for (const n of list) if ((dots || !n.startsWith('.')) && re.test(n)) { const t = join(f, n); if (last || isDir(path.resolve(cwd, t))) next.push(t); }
    }
    found = next;
  });
  return [...new Set(found)].filter(Boolean).sort(byName);
}
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
