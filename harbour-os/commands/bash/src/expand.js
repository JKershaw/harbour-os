// Turns the words of a command into its arguments: ${x}, $( ), splitting, braces, ~ and *.
// Built from canon/packs/shell-commands.md (bash).
import path from 'node:path';
import os from 'node:os';
import { evaluate, ArithError } from './arith.js';
import { glob, hasGlob, matches, replace, strip } from './pattern.js';
import { ShellError } from './state.js';
import { quoteSingle, quoteDouble } from './text.js';
import { unescapeC } from './parse.js';

const escapeAll = (s) => s.replace(/[\\*?[\]()|@+!{}^-]/g, '\\$&');

/** Collects the pieces of a word into fields. Each keeps its text and the same as a pattern, where quoted characters are ordinary. */
class Fields {
  constructor(ifs) { this.ifs = ifs ?? ' \t\n'; this.done = []; this.cur = null; this.white = false; }
  field() { this.white = false; return (this.cur ??= { t: '', p: '', q: false }); }
  quoted(s) { const f = this.field(); f.t += s; f.p += escapeAll(s); f.q = true; }
  literal(s) { const f = this.field(); f.t += s; f.p += s; }
  end() { if (this.cur) { this.done.push(this.cur); this.cur = null; } }
  /** The result of an expansion outside quotes: split at IFS. */
  split(s) {
    if (s === '') return;
    if (this.ifs === '') { const f = this.field(); f.t += s; f.p += s.replace(/\\/g, '\\\\'); return; }
    let run = '';
    const flush = () => { if (run) { const f = this.field(); f.t += run; f.p += run.replace(/\\/g, '\\\\'); run = ''; } };
    for (const c of s) {
      if (!this.ifs.includes(c)) { run += c; continue; }
      const had = run !== '' || this.cur !== null;
      flush();
      if (c === ' ' || c === '\t' || c === '\n') { if (had) { this.end(); this.white = true; } } else if (had) this.end();
      else if (this.white) this.white = false;
      else this.done.push({ t: '', p: '', q: true });
    }
    flush();
  }
}

export class Expander {
  /** @param {import('./shell.js').Shell} shell what runs commands for $( ) */
  constructor(shell) { this.shell = shell; }

  numbers(st) {
    const key = (name, sub) => (st.vars.get(st.ref(name))?.assoc ? sub.replace(/^(["'])([\s\S]*)\1$/, '$2') : String(evaluate(sub, vars)));
    const vars = {
      get: (name, sub) => {
        const v = sub === undefined ? st.get(name) : st.element(name, key(name, sub));
        if (v === undefined && st.opts.nounset) throw new ShellError(`${name}${sub === undefined ? '' : `[${sub}]`}: unbound variable`, 127, { fatal: true });
        return v;
      },
      set: (name, sub, value) => { if (sub === undefined) st.set(name, value); else st.setElement(name, key(name, sub), value); },
    };
    return vars;
  }
  calc(st, text) { try { return evaluate(text, this.numbers(st)); } catch (e) { if (e instanceof ArithError) throw new ShellError(e.message, 1, { fatal: true }); throw e; } }
  async arith(st, parts) { return this.calc(st, await this.string(st, parts)); }

  // Words
  /** All the arguments a list of words makes. */
  async words(st, words) {
    const out = [];
    for (const w of words) {
      if (w.length === 1 && w[0].t === 'lit' && !/[~*?[{\\]/.test(w[0].v) && !st.shopt.extglob) { out.push(w[0].v); continue; }
      for (const one of st.opts.braceexpand && w.some((p) => p.t === 'lit' && p.v.includes('{')) ? braces(w) : [w]) for (const f of await this.fields(st, one)) this.names(st, f, out);
    }
    return out;
  }
  names(st, f, out) {
    const ext = !!st.shopt.extglob;
    if (st.opts.noglob || !hasGlob(f.p, ext)) { out.push(f.t); return; }
    const found = glob(f.p, st.cwd, { ext, dotglob: st.shopt.dotglob, globstar: st.shopt.globstar, nocase: st.shopt.nocaseglob });
    if (found.length) out.push(...found);
    else if (st.shopt.failglob) throw new ShellError(`no match: ${f.t}`, 1, { fatal: true });
    else if (!st.shopt.nullglob) out.push(f.t);
  }
  async fields(st, w) {
    const b = new Fields(st.vars.get('IFS')?.v);
    await this.parts(st, this.tilde(st, w), b, false);
    b.end();
    return b.done;
  }
  /** A word as one string: an assignment, a here-document, a file name. */
  async string(st, w, o) { return (await this.one(st, w, o)).t; }
  /** A word as a pattern. */
  async pattern(st, w) { return (await this.one(st, w)).p; }
  async one(st, w, { assign = false } = {}) {
    if (w.length === 1 && (w[0].t === 'q' || (w[0].t === 'lit' && !w[0].v.includes('~')))) { const p = w[0].t === 'q' ? escapeAll(w[0].v) : w[0].v; return { t: w[0].v, p, r: p }; }
    const b = { t: '', p: '', r: '', join: true, assign, ifs: st.vars.get('IFS')?.v, quoted(s) { this.t += s; this.p += escapeAll(s); this.r += escapeAll(s); }, literal(s) { this.t += s; this.p += s; this.r += s; }, split(s) { this.t += s; this.p += s.replace(/\\(?![*?[\]\\])/g, '\\\\'); this.r += s; }, end() {}, field() {} };
    await this.parts(st, this.tilde(st, w, assign), b, false);
    return b;
  }
  tilde(st, w, assign) {
    if (!w.length || !w.some((p) => p.t === 'lit' && p.v.includes('~'))) return w;
    const home = (u) => (u === '' ? st.get('HOME') ?? os.homedir() : u === '+' ? st.get('PWD') : u === '-' ? st.get('OLDPWD') : u === os.userInfo().username || u === 'root' ? (u === 'root' ? '/root' : os.homedir()) : undefined);
    return w.flatMap((p, i) => {
      if (p.t !== 'lit') return [p];
      const re = assign ? /(^|:)~([\w.+-]*)(?=[/:]|$)/g : /(^)~([\w.+-]*)(?=\/|$)/g;
      const out = []; let from = 0;
      for (const m of p.v.matchAll(re)) {
        if (m.index === 0 && m[1] === '' && i > 0) continue;
        const end = m.index + m[0].length;
        if (end === p.v.length && i < w.length - 1) continue; // ~$x is not a home folder
        const h = home(m[2]); if (h === undefined) continue;
        out.push({ t: 'lit', v: p.v.slice(from, m.index) + m[1] }, { t: 'q', v: h }); from = end;
      }
      out.push({ t: 'lit', v: p.v.slice(from) });
      return out.filter((x) => x.t === 'q' || x.v);
    });
  }
  async parts(st, w, b, inQuotes) {
    for (const p of w) {
      switch (p.t) {
        case 'lit': if (inQuotes) b.quoted(p.v); else b.literal(p.v); break;
        case 'q': b.quoted(p.v); if (p.b && b.r !== undefined && /[a-zA-Z<>]/.test(p.v)) b.r = `${b.r.slice(0, -1)}\\${p.v}`; break;
        case 'dq': {
          if (!p.p.length) { b.quoted(''); break; }
          // "$@" with nothing in it makes no argument at all
          if (!(p.p.every((x) => x.t === 'par' && (x.name === '@' || x.sub === '@') && !x.len) && !b.join)) b.quoted('');
          await this.parts(st, p.p, b, true); break;
        }
        case 'cmd': { const s = await this.shell.capture(st, p); if (inQuotes) b.quoted(s); else b.split(s); break; }
        case 'arith': { const s = String(await this.arith(st, p.expr)); if (inQuotes) b.quoted(s); else b.split(s); break; }
        case 'proc': b.literal(await this.shell.substitute(st, p)); break;
        case 'par': await this.param(st, p, b, inQuotes); break;
        default: throw new Error(`unknown part ${p.t}`);
      }
    }
  }

  // ${ }
  async key(st, name, sub) {
    if (st.vars.get(st.ref(name))?.assoc) return this.string(st, sub);
    return Number(await this.arith(st, sub));
  }
  async param(st, p, b, inQuotes) {
    const put = (s) => { if (inQuotes) b.quoted(s); else b.split(s); };
    const list = (values, star) => {
      if (b.join || (star && inQuotes)) { const sep = star ? (b.ifs ?? st.vars.get('IFS')?.v ?? ' ')[0] ?? '' : ' '; if (!values.length && !inQuotes) return; put(values.join(sep)); return; }
      values.forEach((v, i) => { if (i) { b.end(); } if (inQuotes) b.quoted(v); else b.split(v); });
    };
    if (p.bad) throw new ShellError(`${p.bad}: bad substitution`, 1, { fatal: true });
    if (p.names) { list([...new Set([...st.vars.keys()])].filter((k) => k.startsWith(p.name)).sort(), p.names === '*'); return; }
    let { name, sub } = p;
    if (p.ind) {
      if (sub === '@' || sub === '*') { list(st.keys(name).map(String), sub === '*'); return; }
      const v = st.vars.get(name);
      if (v?.n) { put(v.v); return; }
      const to = sub ? st.element(name, await this.key(st, name, sub)) : this.scalar(st, name);
      if (to === undefined || to === '') { if (p.op && /^:?[-+=?]/.test(p.op) && to === undefined) { await this.operate(st, p, undefined, null, put, list, inQuotes, b); return; } throw new ShellError(`${name}: invalid indirect expansion`, 1, { fatal: true }); }
      const m = /^([A-Za-z_]\w*|\d+|[@*#?$!-])(?:\[(.*)\])?$/s.exec(to);
      if (!m) throw new ShellError(`${to}: invalid variable name`, 1, { fatal: true });
      name = m[1]; sub = m[2] === undefined ? undefined : m[2] === '@' || m[2] === '*' ? m[2] : [{ t: 'q', v: m[2] }];
    }
    let star = null; let values; let value;
    if (name === '@' || name === '*') { star = name; values = st.params; } else if (sub === '@' || sub === '*') { star = sub; values = st.values(name); } else if (sub) value = st.element(name, await this.key(st, name, sub));
    else value = this.scalar(st, name);
    const label = sub ? `${name}[${typeof sub === 'string' ? sub : sub.map((x) => x.v ?? (x.name ? `$${x.name}` : '')).join('')}]` : name;
    if (p.len) { if (star) { put(String(values.length)); return; } if (value === undefined && st.opts.nounset) this.unbound(label); put(String([...(value ?? '')].length)); return; }
    if (!p.op) {
      if (star) { list(values, star === '*'); return; }
      if (value === undefined) { if (st.opts.nounset) this.unbound(label); if (inQuotes) b.quoted(''); return; }
      put(value); return;
    }
    await this.operate(st, { ...p, name, sub, label }, star ? undefined : value, star && { values, star }, put, list, inQuotes, b);
  }
  unbound(name) { throw new ShellError(`${name}: unbound variable`, 127, { fatal: true }); }
  scalar(st, name) { if (/^[A-Za-z_]/.test(name)) return name === '_' ? st.lastArg : st.get(name); return st.special(name); }

  async operate(st, p, value, many, put, list, inQuotes, b) {
    const { op } = p;
    if (/^:?[-+=?]$/.test(op)) {
      const colon = op[0] === ':'; const kind = op.at(-1);
      const joined = many ? (many.values.length ? many.values.join(' ') : undefined) : value;
      const missing = joined === undefined || (colon && joined === '');
      const word = async () => { const w = this.tilde(st, p.arg); if (inQuotes) { if (!w.length) b.quoted(''); await this.parts(st, w, b, true); } else for (const x of w) await (x.t === 'lit' ? b.split(x.v) : this.parts(st, [x], b, false)); };
      if (kind === '+') { if (!missing) await word(); else if (inQuotes) b.quoted(''); return; }
      if (!missing) { if (many) list(many.values, many.star === '*'); else put(value); return; }
      if (kind === '-') { await word(); return; }
      const s = await this.string(st, p.arg);
      if (kind === '=') { if (many || !/^[A-Za-z_]/.test(p.name)) throw new ShellError(`$${p.name}: cannot assign in this way`, 1, { fatal: true }); if (p.sub) st.setElement(p.name, await this.key(st, p.name, p.sub), s); else st.set(p.name, s); put(p.sub ? s : st.get(p.name)); return; }
      throw new ShellError(`${p.label ?? p.name}: ${s || (colon ? 'parameter null or not set' : 'parameter not set')}`, 127, { fatal: true });
    }
    if (!many && value === undefined) { if (st.opts.nounset) this.unbound(p.label ?? p.name); if (op[0] === '@') { if (op !== '@a' && op !== '@A') { if (inQuotes) b.quoted(''); return; } } else value = ''; }
    if (op === ':') {
      let off = Number(await this.arith(st, p.off)); const len = p.length ? Number(await this.arith(st, p.length)) : undefined;
      if (many) {
        let v = many.values; let keys = null;
        if (p.name === '@' || p.name === '*') { v = off === 0 || off < 0 ? [st.name, ...v] : [undefined, ...v]; if (off < 0) off += v.length; } else { keys = st.keys(p.name); if (off < 0) off += (keys.at(-1) ?? -1) + 1; }
        if (off < 0) { list([], many.star === '*'); return; }
        if (len < 0) throw new ShellError(`${await this.string(st, p.length)}: substring expression < 0`, 1, { fatal: true });
        if (keys && !st.vars.get(st.ref(p.name))?.assoc) v = v.filter((_, i) => keys[i] >= off); else v = v.slice(off);
        list(len === undefined ? v : v.slice(0, len), many.star === '*'); return;
      }
      const c = [...value]; if (off < 0) off += c.length;
      if (off < 0 || off > c.length) { put(''); return; }
      const end = len === undefined ? c.length : len < 0 ? c.length + len : off + len;
      if (end < off) throw new ShellError(`${await this.string(st, p.length)}: substring expression < 0`, 1, { fatal: true });
      put(c.slice(off, end).join('')); return;
    }
    const o = { ext: true, nocase: st.shopt.nocasematch };
    let change;
    if (op[0] === '#' || op[0] === '%') { const pat = await this.pattern(st, p.arg); change = (s) => strip(s, pat, op, { ext: true }); } else if (op[0] === '/') {
      const pat = await this.pattern(st, p.arg);
      const rep = p.rep ? await this.one(st, inQuotes ? p.rep.map((x) => (x.t === 'lit' ? { t: 'dq', p: [{ t: 'q', v: x.v }] } : x)) : p.rep) : { t: '', p: '' };
      const amp = st.shopt.patsub_replacement && p.rep?.some((x) => (x.t === 'lit' && x.v.includes('&')) || x.t === 'par') && rep.t.includes('&') ? p.rep.length === 1 && x1(p.rep) ? rep.t : rep.p.replace(/\\([^&\\])/g, '$1') : null;
      const by = amp === null ? () => rep.t : (m) => amp.replace(/\\([\s\S])|&/g, (x, c) => (c === undefined ? m : c));
      change = (s) => replace(s, pat, op, by, o);
    } else if (op[0] === '^' || op[0] === ',') {
      const pat = p.arg.length ? await this.pattern(st, p.arg) : '?'; const f = op[0] === '^' ? (c) => c.toUpperCase() : (c) => c.toLowerCase();
      change = (s) => { const c = [...s]; return (op.length === 2 ? c.map((x) => (matches(x, pat, o) ? f(x) : x)) : c.map((x, i) => (i === 0 && matches(x, pat, o) ? f(x) : x))).join(''); };
    } else {
      const v = st.vars.get(st.ref(p.name));
      const attrs = v ? `${v.arr ? (v.assoc ? 'A' : 'a') : ''}${v.i ? 'i' : ''}${v.l ? 'l' : ''}${v.r ? 'r' : ''}${v.u ? 'u' : ''}${v.x ? 'x' : ''}` : '';
      switch (op) {
        case '@Q': change = quoteSingle; break;
        case '@E': change = (s) => unescapeC(s); break;
        case '@U': change = (s) => s.toUpperCase(); break;
        case '@L': change = (s) => s.toLowerCase(); break;
        case '@u': change = (s) => { const c = [...s]; return (c[0]?.toUpperCase() ?? '') + c.slice(1).join(''); }; break;
        case '@P': change = (s) => prompt(st, s); break;
        case '@a': if (many) list(many.values.map(() => attrs), many.star === '*'); else if (v) put(attrs); return;
        case '@A': if (many && /^\w/.test(p.name)) put(st.shown(st.ref(p.name)) ?? ''); else if (many) put(`set -- ${many.values.map(quoteSingle).join(' ')}`); else if (value !== undefined) put(attrs ? `declare -${attrs} ${p.name}=${quoteSingle(value)}` : `${p.name}=${quoteSingle(value)}`); return;
        case '@K': case '@k': {
          if (!many || !/^\w/.test(p.name)) { change = quoteSingle; break; }
          const ks = st.keys(p.name); const vs = st.values(p.name);
          if (op === '@K') put(ks.map((k, i) => `${v?.assoc && /\W/.test(k) ? quoteDouble(k) : k} ${quoteDouble(vs[i])}`).join(' ')); else list(ks.flatMap((k, i) => [String(k), vs[i]]), many.star === '*');
          return;
        }
        default: throw new ShellError(`\${${p.name}${op}}: bad substitution`, 1, { fatal: true });
      }
    }
    if (many) list(many.values.map(change), many.star === '*'); else put(change(value));
  }
}

const x1 = (r) => r[0].t === 'lit';
/** PS1 and ${x@P}. */
export function prompt(st, s) {
  const home = st.get('HOME'); const dir = home && (st.cwd === home || st.cwd.startsWith(`${home}/`)) ? `~${st.cwd.slice(home.length)}` : st.cwd;
  return s.replace(/\\(\[|\]|.)/g, (m, c) => ({ u: os.userInfo().username, h: os.hostname().split('.')[0], H: os.hostname(), w: dir, W: dir === '~' ? '~' : path.basename(dir) || '/', $: process.getuid?.() === 0 ? '#' : '$', n: '\n', r: '\r', s: 'bash', v: '5.2', V: '5.2.21', e: '\x1b', a: '\x07', '\\': '\\', '[': '', ']': '', j: String(st.jobs.length), t: new Date().toTimeString().slice(0, 8) }[c] ?? m));
}

/** {a,b} and {1..3}: one word becomes several, before anything else is worked out. */
export function braces(w) {
  // Look for the first { in plain text that has a , or .. before its }
  for (let i = 0; i < w.length; i++) {
    if (w[i].t !== 'lit') continue;
    for (let j = w[i].v.indexOf('{'); j !== -1; j = w[i].v.indexOf('{', j + 1)) {
      if (j === 0 && i > 0 && w[i - 1].t === 'q' && w[i - 1].v === '$') continue;
      const m = closeBrace(w, i, j + 1);
      if (!m) continue;
      const before = [...w.slice(0, i), ...lit(w[i].v.slice(0, j))];
      const after = braces([...lit(w[m.i].v.slice(m.j + 1)), ...w.slice(m.i + 1)]);
      let middle;
      if (m.cuts.length) {
        const marks = [{ i, j }, ...m.cuts, { i: m.i, j: m.j }];
        middle = marks.slice(1).flatMap((e, k) => braces(cut(w, marks[k], e)));
      } else {
        const inside = cut(w, { i, j }, { i: m.i, j: m.j });
        const r = inside.length === 1 && inside[0].t === 'lit' ? range(inside[0].v) : null;
        if (!r) continue;
        middle = r.map((v) => [{ t: 'q', v }]);
      }
      return middle.flatMap((x) => after.map((a) => [...before, ...x, ...a]));
    }
  }
  return [w];
}
const lit = (v) => (v ? [{ t: 'lit', v }] : []);
function cut(w, a, b) {
  if (a.i === b.i) return lit(w[a.i].v.slice(a.j + 1, b.j));
  return [...lit(w[a.i].v.slice(a.j + 1)), ...w.slice(a.i + 1, b.i), ...lit(w[b.i].v.slice(0, b.j))];
}
function closeBrace(w, i, j) {
  let depth = 1; const cuts = [];
  for (; i < w.length; i++, j = 0) {
    if (w[i].t !== 'lit') continue;
    for (; j < w[i].v.length; j++) {
      const c = w[i].v[j];
      if (c === '{') depth++; else if (c === '}') { if (--depth === 0) return { i, j, cuts }; } else if (c === ',' && depth === 1) cuts.push({ i, j });
    }
  }
  return null;
}
function range(s) {
  const m = /^(-?\d+|[A-Za-z])\.\.(-?\d+|[A-Za-z])(?:\.\.(-?\d+))?$/.exec(s);
  if (!m) return null;
  const letters = /[A-Za-z]/.test(m[1]); if (letters !== /[A-Za-z]/.test(m[2])) return null;
  const a = letters ? m[1].charCodeAt(0) : Number(m[1]); const b = letters ? m[2].charCodeAt(0) : Number(m[2]);
  const step = Math.abs(Number(m[3] ?? 1)) || 1; const out = [];
  const width = !letters && (/^-?0\d/.test(m[1]) || /^-?0\d/.test(m[2])) ? Math.max(m[1].length, m[2].length) : 0;
  for (let n = a; a <= b ? n <= b : n >= b; n += a <= b ? step : -step) out.push(letters ? String.fromCharCode(n) : width ? (n < 0 ? '-' : '') + String(Math.abs(n)).padStart(width - (n < 0 ? 1 : 0), '0') : String(n));
  return out;
}
