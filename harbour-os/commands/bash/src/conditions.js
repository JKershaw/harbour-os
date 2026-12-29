// test, [ and [[ ]]. Built from canon/packs/shell-commands.md (bash).
import fs from 'node:fs';
import path from 'node:path';
import { matches } from './pattern.js';
import { ShellError } from './state.js';
import { traced } from './shell.js';

const stat = (st, f, l) => { try { return f === '' ? null : (l ? fs.lstatSync : fs.statSync)(path.resolve(st.cwd, f)); } catch { return null; } };
const can = (st, f, m) => { try { if (f === '') return false; fs.accessSync(path.resolve(st.cwd, f), m); return true; } catch { return false; } };
function unary(st, op, a) {
  switch (op) {
    case '-z': return a === ''; case '-n': return a !== '';
    case '-e': case '-a': return !!stat(st, a) || /^\/dev\/(stdin|stdout|stderr)$/.test(a); case '-f': return !!stat(st, a)?.isFile(); case '-d': return !!stat(st, a)?.isDirectory();
    case '-L': case '-h': return !!stat(st, a, true)?.isSymbolicLink(); case '-s': return (stat(st, a)?.size ?? 0) > 0;
    case '-r': return can(st, a, fs.constants.R_OK); case '-w': return can(st, a, fs.constants.W_OK);
    case '-x': { const s = stat(st, a); return !!s && (s.isDirectory() ? can(st, a, fs.constants.X_OK) : (s.mode & 0o111) !== 0); }
    case '-b': return !!stat(st, a)?.isBlockDevice(); case '-c': return !!stat(st, a)?.isCharacterDevice(); case '-p': return !!stat(st, a)?.isFIFO(); case '-S': return !!stat(st, a)?.isSocket();
    case '-g': return ((stat(st, a)?.mode ?? 0) & 0o2000) !== 0; case '-u': return ((stat(st, a)?.mode ?? 0) & 0o4000) !== 0; case '-k': return ((stat(st, a)?.mode ?? 0) & 0o1000) !== 0;
    case '-O': return stat(st, a)?.uid === process.geteuid?.(); case '-G': return stat(st, a)?.gid === process.getegid?.(); case '-N': { const s = stat(st, a); return !!s && s.mtimeMs > s.atimeMs; }
    case '-t': return !!st.fds.get(Number(a))?.isTTY(); case '-o': return !!st.opts[a];
    case '-v': { const m = /^(\w+)\[(.*)\]$/s.exec(a); if (m) return m[2] === '@' || m[2] === '*' ? st.keys(m[1]).length > 0 : st.element(m[1], m[2]) !== undefined; return (/^\d+$/.test(a) ? st.special(a) : st.get(a)) !== undefined; }
    case '-R': return !!st.vars.get(a)?.n;
    default: return undefined;
  }
}
function files(st, op, a, b) {
  const x = stat(st, a); const y = stat(st, b);
  if (op === '-ef') return !!x && !!y && x.ino === y.ino && x.dev === y.dev;
  if (op === '-nt') return !!x && (!y || x.mtimeMs > y.mtimeMs);
  return !!y && (!x || x.mtimeMs < y.mtimeMs);
}
const compare = (op, a, b) => ({ '-eq': a === b, '-ne': a !== b, '-lt': a < b, '-le': a <= b, '-gt': a > b, '-ge': a >= b }[op]);
const NUMERIC = /^-(eq|ne|lt|le|gt|ge)$/; const FILES = /^-(nt|ot|ef)$/;

/** [[ ... ]] @returns true, false, or 2 for a mistake */
export async function condition(sh, st, e) {
  switch (e.c) {
    case 'and': { const l = await condition(sh, st, e.l); return l === true ? condition(sh, st, e.r) : l; }
    case 'or': { const l = await condition(sh, st, e.l); return l === true ? l : condition(sh, st, e.r); }
    case 'not': { const r = await condition(sh, st, e.e); return r === 2 ? 2 : !r; }
    case 'word': { const s = await sh.expand.string(st, e.w); if (st.opts.xtrace) sh.trace(st, `[[ -n ${traced(s)} ]]`); return s !== ''; }
    case 'un': { const s = await sh.expand.string(st, e.w); if (st.opts.xtrace) sh.trace(st, `[[ ${e.op} ${traced(s)} ]]`); return unary(st, e.op, s); }
    default: {
      const l = await sh.expand.string(st, e.l);
      if (NUMERIC.test(e.op)) { const r = await sh.expand.string(st, e.r); if (st.opts.xtrace) sh.trace(st, `[[ ${traced(l)} ${e.op} ${traced(r)} ]]`); try { return compare(e.op, sh.expand.calc(st, l), sh.expand.calc(st, r)); } catch (x) { if (x instanceof ShellError && x.code === 1) { sh.complain(st, `[[: ${x.message}`); return false; } throw x; } }
      const { t, p, r } = await sh.expand.one(st, e.r);
      if (st.opts.xtrace) sh.trace(st, `[[ ${traced(l)} ${e.op} ${e.op === '=~' ? r : /=/.test(e.op) ? p : traced(t)} ]]`);
      if (FILES.test(e.op)) return files(st, e.op, l, t);
      if (e.op === '<') return l < t; if (e.op === '>') return l > t;
      if (e.op === '=~') {
        const re = regex(e.r.length ? r : '', st.shopt.nocasematch); if (!re) return 2;
        const m = re.exec(l);
        st.vars.set('BASH_REMATCH', { arr: new Map((m ? [...m] : []).map((x, i) => [i, x ?? ''])) });
        return !!m;
      }
      const same = matches(l, p, { ext: true, nocase: st.shopt.nocasematch });
      return e.op === '!=' ? !same : same;
    }
  }
}
/** A POSIX extended expression, where the quoted characters have a backslash, as one of JavaScript's. */
function regex(p, nocase) {
  let out = '';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '\\') { const n = p[++i] ?? '\\'; out += /[<>]/.test(n) ? '\\b' : /[wWsSbB]/.test(n) ? `\\${n}` : /[\\^$.*+?()[\]{}|/]/.test(n) ? `\\${n}` : n; continue; }
    if (c === '[') {
      let j = i + 1; let neg = ''; if (p[j] === '^') { neg = '^'; j++; } let set = '';
      for (let first = true; j < p.length && (p[j] !== ']' || first); j++, first = false) {
        if (p[j] === '[' && p[j + 1] === ':') { const e = p.indexOf(':]', j); const k = { alpha: 'A-Za-z', digit: '0-9', alnum: 'A-Za-z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9A-Fa-f', word: '\\w', cntrl: '\\x00-\\x1f', print: '\\x20-\\x7e', graph: '\\x21-\\x7e' }[p.slice(j + 2, e)]; if (k) { set += k; j = e + 1; continue; } }
        if (p[j] === '\\') { const n = p[j + 1]; if (n !== undefined && /[\\\]^[-]/.test(n)) { set += `\\${n}`; j++; } else if (n && /[*?()|@+!{}]/.test(n)) { set += n; j++; } else set += '\\\\'; continue; }
        set += p[j] === '[' || p[j] === ']' ? `\\${p[j]}` : p[j];
      }
      out += `[${neg}${set}]`; i = j; continue;
    }
    if (c === '{' && !/^\{\d+(,\d*)?\}/.test(p.slice(i))) { out += '\\{'; continue; }
    out += c;
  }
  try { return new RegExp(out, nocase ? 'i' : ''); } catch { return null; }
}

/** test and [ @returns 0 for true, 1 for false, 2 for a mistake */
export function test(sh, st, args, name) {
  const wrong = (m) => { throw new ShellError(`${name}: ${m}`, 2); };
  if (name === '[') { if (args.at(-1) !== ']') wrong("missing `]'"); args = args.slice(0, -1); }
  const whole = (s) => { if (!/^\s*[-+]?\d+\s*$/.test(s)) wrong(`${s}: integer expression expected`); return BigInt(s.trim().replace(/^\+/, '')); };
  const isBinary = (o) => NUMERIC.test(o) || FILES.test(o) || ['=', '==', '!=', '<', '>', '=~'].includes(o);
  const binary = (a, o, b) => {
    if (NUMERIC.test(o)) return compare(o, whole(a), whole(b)); if (FILES.test(o)) return files(st, o, a, b);
    switch (o) { case '=': case '==': return a === b; case '!=': return a !== b; case '<': return a < b; case '>': return a > b; default: return wrong(`${o}: binary operator expected`); }
  };
  const one = (op, a) => { const r = /^-[a-zA-Z]$/.test(op) ? (op === '-t' ? unary(st, op, String(whole(a))) : unary(st, op, a)) : undefined; if (r === undefined) wrong(`${op}: unary operator expected`); return r; };
  const go = (a) => {
    switch (a.length) {
      case 0: return false;
      case 1: return a[0] !== '';
      case 2: return a[0] === '!' ? a[1] === '' : one(a[0], a[1]);
      case 3:
        if (isBinary(a[1])) return binary(a[0], a[1], a[2]);
        if (a[1] === '-a') return a[0] !== '' && a[2] !== ''; if (a[1] === '-o') return a[0] !== '' || a[2] !== '';
        if (a[0] === '!') return !go(a.slice(1)); if (a[0] === '(' && a[2] === ')') return a[1] !== '';
        return wrong(`${a[1]}: binary operator expected`);
      case 4: if (a[0] === '!') return !go(a.slice(1)); if (a[0] === '(' && a[3] === ')') return go(a.slice(1, 3));
      // falls through
      default: {
        let i = 0;
        const or = () => { let l = and(); while (a[i] === '-o') { i++; const r = and(); l = l || r; } return l; };
        const and = () => { let l = not(); while (a[i] === '-a') { i++; const r = not(); l = l && r; } return l; };
        const not = () => { if (a[i] === '!') { i++; return !not(); } return prim(); };
        const prim = () => {
          if (i >= a.length) wrong('argument expected');
          if (a[i] === '(') { i++; const r = or(); if (a[i] !== ')') wrong("`)' expected"); i++; return r; }
          if (i + 2 < a.length && isBinary(a[i + 1])) { i += 3; return binary(a[i - 3], a[i - 2], a[i - 1]); }
          if (/^-[a-zA-Z]$/.test(a[i]) && i + 1 < a.length && !['-a', '-o'].includes(a[i + 1])) { i += 2; return one(a[i - 2], a[i - 1]); }
          return a[i++] !== '';
        };
        const r = or(); if (i < a.length) wrong('too many arguments'); return r;
      }
    }
  };
  return go(args) ? 0 : 1;
}
