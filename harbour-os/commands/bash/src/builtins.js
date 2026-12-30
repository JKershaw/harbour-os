import { holdable } from './streams.js';
// The commands that are part of bash itself. Built from canon/packs/shell-commands.md (bash).
import { interrupt, onHit } from './interrupt.js';
import fs from 'node:fs';
import path from 'node:path';
import { constants } from 'node:os';
import { ShellError, Jump, SET_LETTERS, SET_NAMES, SHOPT_NAMES } from './state.js';
import { decode, encode, quoteSingle } from './text.js';
import { echo, format } from './printf.js';
import { test } from './conditions.js';
import { ownBin, problem } from './shell.js';
import { alive, onPath, running } from './programs.js';
import { hasLibrary } from './library.js';
import { quick } from './quick.js';

const NAME = /^[A-Za-z_]\w*$/;
const whole = (s, what) => { if (!/^[-+]?\d+$/.test(s)) throw new ShellError(`${what}: ${s}: numeric argument required`, 2); return Number(s); };
/** Splits -abc into letters. `takes` are the letters followed by a value. */
function flags(args, letters, takes, name) {
  const o = {}; let i = 0;
  for (; i < args.length; i++) {
    const a = args[i]; if (a === '--') { i++; break; } if (a[0] !== '-' || a === '-') break;
    for (let j = 1; j < a.length; j++) {
      const c = a[j];
      if (takes.includes(c)) { o[c] = a.slice(j + 1) || args[++i]; if (o[c] === undefined) throw new ShellError(`${name}: -${c}: option requires an argument`, 2); break; }
      if (!letters.includes(c)) throw new ShellError(`${name}: -${c}: invalid option`, 2);
      o[c] = true;
    }
  }
  return [o, args.slice(i)];
}

/** NAME=( ... ) */
export async function declareAssign(sh, st, a) {
  const name = st.ref(a.name); st.writable(name);
  let v = st.vars.get(name); const old = v; const keep = a.append && v;
  const items = [];
  for (const it of a.array) {
    if (it.sub) items.push({ key: (w) => (w.assoc ? sh.expand.string(st, it.sub) : sh.expand.arith(st, it.sub).then(Number)), value: await sh.expand.string(st, it.value), append: it.append }); else for (const x of await sh.expand.words(st, [it.value])) items.push({ value: x });
  }
  v = { ...(old ?? {}), arr: keep && old.arr ? old.arr : new Map() }; if (keep && !old.arr && old.v !== undefined) v.arr.set(0, old.v); delete v.v;
  st.vars.set(name, v);
  if (v.assoc && items.length && !items[0].key) { for (let i = 0; i < items.length; i += 2) v.arr.set(items[i].value, items[i + 1]?.value ?? ''); return; }
  let next = v.assoc ? 0 : Math.max(-1, ...v.arr.keys()) + 1;
  for (const it of items) { const k = it.key ? await it.key(v) : next; st.setElement(name, k, it.value, { append: it.append }); if (!v.assoc) next = Number(k) + 1; }
}

/** declare, typeset, local, export and readonly */
async function declare(sh, st, args, name) {
  const on = {}; const off = {}; let i = 0; let print = false; let funcs = false; let global = name === 'export' || name === 'readonly'; let names = false;
  for (; i < args.length; i++) {
    const a = args[i]; if (typeof a !== 'string' || !/^[-+]./.test(a)) break; if (a === '--') { i++; break; }
    for (const c of a.slice(1)) {
      if (c === 'p') print = true; else if (c === 'f') funcs = true; else if (c === 'F') { funcs = true; names = true; } else if (c === 'g') global = true; else if (c === 'n' && name === 'export') off.x = true;
      else if ('aAilnrtuxI'.includes(c)) (a[0] === '-' ? on : off)[c] = true; else { sh.complain(st, `${name}: ${a[0]}${c}: invalid option`); return 2; }
    }
  }
  if (name === 'export' && !off.x) on.x = true; if (name === 'readonly') on.r = true;
  if (name === 'local' && !st.frames.length) throw new ShellError('local: can only be used in a function');
  const rest = args.slice(i); let code = 0;
  if (funcs) {
    if (!rest.length) { for (const [k, f] of [...st.funcs].sort()) await sh.print(st, names ? `declare -f ${k}\n` : `${k} () \n${f.text}\n`); return 0; }
    for (const n of rest) { const f = st.funcs.get(n); if (!f) { code = 1; if (on.x) sh.complain(st, `${name}: ${n}: not a function`); } else if (off.x) f.x = false; else if (on.x) f.x = true; else await sh.print(st, names ? `${n}\n` : `${n} () \n${f.text}\n`); }
    return code;
  }
  if (!rest.length) {
    if (name === 'local') { for (const k of st.frames.at(-1).keys()) await sh.print(st, `${st.plain(k)}\n`); return 0; }
    const want = Object.keys(on).filter((c) => 'xriaAn'.includes(c));
    let out = '';
    for (const k of [...st.vars.keys()].sort()) { const v = st.vars.get(k); const has = { x: v.x, r: v.r, i: v.i, a: v.arr && !v.assoc, A: v.assoc, n: v.n }; if (want.length && !want.every((c) => has[c])) continue; if (!want.length && name === 'declare' && !print) out += `${st.plain(k)}\n`; else if (!want.length || !v.arr || want.includes('a') || want.includes('A') || want.includes('r')) out += `${st.shown(k)}\n`; }
    await sh.print(st, out); return 0;
  }
  for (const r of rest) {
    let a = r;
    if (typeof r === 'string') {
      const m = /^([A-Za-z_]\w*)(?:\[([^\]]*)\])?(?:(\+?)=([\s\S]*))?$/.exec(r);
      if (!m) { sh.complain(st, `${name}: \`${r}': not a valid identifier`); code = 1; continue; }
      a = { name: m[1], sub: m[2] === undefined ? null : [{ t: 'q', v: m[2] }], append: !!m[3], value: m[4] === undefined ? null : [{ t: 'q', v: m[4] }], bare: m[4] === undefined };
      if (print) { const s = st.shown(m[1]); if (s) await sh.print(st, `${s}\n`); else { sh.complain(st, `${name}: ${m[1]}: not found`); code = 1; } continue; }
    }
    // The value is worked out before the name becomes local: local x=$x
    const value = a.array || !a.value ? null : await sh.expand.string(st, a.value, { assign: true });
    if ((name === 'local' || (st.frames.length && !global)) && a.name !== '-') { if (st.vars.get(a.name)?.r && !st.frames.at(-1).has(a.name)) { sh.complain(st, `${name}: ${a.name}: readonly variable`); code = 1; continue; } st.local(a.name); }
    const target = on.n || off.n ? a.name : st.ref(a.name);
    let v = st.vars.get(target);
    if (v?.r && (value !== null || a.array)) { sh.complain(st, `${name === 'declare' || name === 'typeset' || name === 'local' ? `${name}: ` : ''}${a.name}: readonly variable`); code = 1; continue; }
    if (!v) { v = {}; st.vars.set(target, v); }
    if (on.A && !v.assoc) { if (v.arr && !v.assoc && v.arr.size) { sh.complain(st, `${name}: ${a.name}: cannot convert indexed to associative array`); code = 1; continue; } v.arr = new Map(); v.assoc = true; delete v.v; }
    if (on.a && !v.arr) { v.arr = new Map(); if (v.v !== undefined) v.arr.set(0, v.v); delete v.v; }
    for (const c of ['i', 'l', 'u']) { if (on[c]) v[c] = true; if (off[c]) delete v[c]; }
    if (on.l) delete v.u; if (on.u) delete v.l;
    if (on.n) { v.n = true; if (value !== null) v.v = value; continue; } if (off.n) delete v.n;
    if (a.array) { await declareAssign(sh, st, a); v = st.vars.get(target); } else if (value !== null) { if (a.sub && !(name === 'declare' && on.a && a.bare)) st.setElement(target, await sh.expand.key(st, target, a.sub), value, a); else st.set(target, value, a); }
    if (on.x) v.x = true; if (off.x) delete v.x;
    if (on.r) v.r = true; if (off.r && v.r) { sh.complain(st, `${name}: ${a.name}: readonly variable`); code = 1; }
  }
  return code;
}

function where(st, name) { return [...onPath(name, st.get('PATH'), st.cwd)]; }
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'case', 'esac', 'for', 'select', 'while', 'until', 'do', 'done', 'in', 'function', 'time', '{', '}', '!', '[[', ']]', 'coproc']);
/** What command -v and which say about a command of ours that has no file: the usual place. */
export const inventedPath = (name) => (hasLibrary(name) || Object.hasOwn(quick, name) || name === 'bash' || name === 'sh' ? `/usr/bin/${name}` : null);

/** The app that a file in `.harbour-os/apps` starts a command of. Its second line says it: `// app ID`. */
function appOf(file) {
  try {
    if (fs.realpathSync(path.dirname(file)) !== path.join(ownBin, '..', 'apps')) return null;
    return /^\/\/ app (\S+)$/.exec(fs.readFileSync(file, 'utf8').split('\n')[1])?.[1] ?? null;
  } catch { return null; }
}

async function describe(sh, st, args, o) {
  let code = 0;
  for (const n of args) {
    const lines = [];
    const files = where(st, n); if (!files.length && !n.includes('/') && inventedPath(n)) files.push(inventedPath(n)); if (n.includes('/') && fs.existsSync(path.resolve(st.cwd, n))) files.push(n);
    if (!o.p && !o.P) {
      if (st.shopt.expand_aliases && st.aliases.has(n)) lines.push(o.t ? 'alias' : o.v ? `alias ${n}='${st.aliases.get(n)}'` : `${n} is aliased to \`${st.aliases.get(n)}'`);
      if (KEYWORDS.has(n)) lines.push(o.t ? 'keyword' : o.v ? n : `${n} is a shell keyword`);
      if (st.funcs.has(n) && !o.f) lines.push(o.t ? 'function' : o.v ? n : `${n} is a function\n${n} () \n${st.funcs.get(n).text}`);
      if (Object.hasOwn(builtins, n)) lines.push(o.t ? 'builtin' : o.v ? n : `${n} is a shell builtin`);
    }
    if (!(o.p && Object.hasOwn(builtins, n) && !o.P)) for (const f of files) { const app = o.name === 'type' && !(o.t || o.p || o.P) ? appOf(path.resolve(st.cwd, f)) : null; lines.push(o.t ? 'file' : o.v || o.p || o.P ? f : `${n} is ${f}${app ? `, from the app ${app}` : ''}`); }
    if (!lines.length) { code = 1; if (!o.v && !o.t && !o.p && !o.P) sh.complain(st, `${o.name}: ${n}: not found`); } else await sh.print(st, `${(o.a ? lines : lines.slice(0, 1)).join('\n')}\n`);
  }
  return code;
}

const signalName = (s) => { if (/^\d+$/.test(s)) { if (s === '0') return 'EXIT'; return Object.keys(constants.signals).find((k) => constants.signals[k] === Number(s)) ?? null; } const n = s.toUpperCase().replace(/^SIG/, ''); if (['EXIT', 'ERR', 'DEBUG', 'RETURN'].includes(n)) return n; return `SIG${n}` in constants.signals ? `SIG${n}` : null; };

function job(st, spec) {
  if (!spec || spec === '%%' || spec === '%+' || spec === '%') return st.jobs.at(-1);
  if (spec === '%-') return st.jobs.at(-2) ?? st.jobs.at(-1);
  if (spec[0] === '%') return st.jobs.find((j) => String(j.id) === spec.slice(1)) ?? st.jobs.find((j) => j.text.startsWith(spec.slice(1)));
  return st.jobs.find((j) => String(j.pid) === spec);
}

async function source(sh, st, args, name) {
  if (args[0] === '--') args = args.slice(1);
  if (!args.length) throw new ShellError(`${name}: filename argument required\n${name}: usage: ${name} filename [arguments]`, 2);
  let f = args[0]; let file = path.resolve(st.cwd, f);
  if (!f.includes('/')) { for (const d of (st.get('PATH') ?? '').split(':')) { const x = path.resolve(st.cwd, d || '.', f); if (fs.existsSync(x) && fs.statSync(x).isFile()) { file = x; f = path.join(d, f); break; } } }
  let text;
  try { if (f.startsWith('/dev/fd/') || f === '/dev/stdin') text = decode(await st.fds.get(f === '/dev/stdin' ? 0 : Number(f.slice(8))).all()); else { if (fs.statSync(file).isDirectory()) throw new ShellError(`${name}: ${args[0]}: is a directory`); text = decode(fs.readFileSync(file)); } } catch (e) { if (e instanceof ShellError) throw e; sh.complain(st, `${args[0]}: ${problem(e)}`); if (st.opts.posix) throw new Jump('exit', 1); return 1; }
  const params = st.params; const was = st.source; const { line } = st; if (args.length > 1) st.params = args.slice(1);
  st.source = args[0]; st.calls.push({ name: 'source', line, source: args[0] }); st.sourcing = (st.sourcing ?? 0) + 1; st.status = 0;
  try { return await sh.runText(st, text); } catch (e) { if (e instanceof Jump && e.kind === 'return') return e.value; throw e; } finally { st.source = was; st.calls.pop(); st.sourcing--; if (args.length > 1) st.params = params; st.line = line; }
}
async function chdir(sh, st, dir, { physical, name = 'cd', say } = {}) {
  let to = path.resolve(st.cwd, dir);
  try { if (physical) to = fs.realpathSync(to); if (!fs.statSync(to).isDirectory()) throw Object.assign(new Error(), { code: 'ENOTDIR' }); fs.accessSync(to, fs.constants.X_OK); } catch (e) { sh.complain(st, `${name}: ${dir}: ${problem(e)}`); return 1; }
  const old = st.cwd; st.cwd = to; if (st.vars.get('OLDPWD')?.r !== true) st.set('OLDPWD', old); st.vars.get('OLDPWD').x = true; st.set('PWD', to); st.vars.get('PWD').x = true;
  if (say) await sh.print(st, `${to}\n`);
  return 0;
}
const jumpOut = (kind) => (sh, st, args) => {
  if (!st.loops) { if (!st.calls.length || kind) sh.complain(st, `${kind}: only meaningful in a \`for', \`while', or \`until' loop`); return 0; }
  const n = args[0] === undefined ? 1 : whole(args[0], kind); if (n < 1) throw new ShellError(`${kind}: ${args[0]}: loop count out of range`);
  throw new Jump(kind, n);
};
const setOption = (sh, st, name, on) => { if (!SET_NAMES.includes(name)) throw new ShellError(`set: ${name}: invalid option name`, 2); st.opts[name] = on; };

export const builtins = {
  ':': () => 0, true: () => 0, false: () => 1,
  echo: async (sh, st, args) => { const w = sh.print(st, echo(args, { always: st.shopt.xpg_echo })); if (w) await w; return 0; },
  printf: async (sh, st, args) => {
    let into = null; if (args[0] === '-v') { into = args[1]; args = args.slice(2); if (!/^[A-Za-z_]\w*(\[.*\])?$/s.test(into ?? '')) throw new ShellError(`printf: \`${into}': not a valid identifier`, 2); } if (args[0] === '--') args = args.slice(1); else if (/^-./.test(args[0] ?? '') && !args[0].includes('%') && !args[0].includes('\\')) throw new ShellError(`printf: ${args[0].slice(0, 2)}: invalid option\nprintf: usage: printf [-v var] format [arguments]`, 2);
    if (!args.length) throw new ShellError('printf: usage: printf [-v var] format [arguments]', 2);
    const r = format(args[0], args.slice(1));
    if (into) { const m = /^(\w+)\[(.*)\]$/s.exec(into); if (m) st.setElement(m[1], st.vars.get(m[1])?.assoc ? m[2] : Number(sh.expand.calc(st, m[2])), r.text); else st.set(into, r.text); } else { const w = sh.print(st, r.text); if (w) await w; }
    for (const e of r.errors) sh.complain(st, e);
    return r.errors.length ? 1 : 0;
  },
  test, '[': test,
  pwd: async (sh, st, args) => { const [o] = flags(args, 'LP', '', 'pwd'); await sh.print(st, `${o.P ? fs.realpathSync(st.cwd) : st.cwd}\n`); return 0; },
  cd: async (sh, st, args) => {
    const [o, r] = flags(args, 'LPe@', '', 'cd');
    if (r.length > 1) throw new ShellError('cd: too many arguments');
    let dir = r[0]; let say = false;
    if (dir === undefined) { dir = st.get('HOME'); if (!dir) throw new ShellError('cd: HOME not set'); }
    if (dir === '-') { dir = st.get('OLDPWD'); if (!dir) throw new ShellError('cd: OLDPWD not set'); say = true; }
    if (dir === '') return 0;
    if (!/^\.{0,2}\//.test(dir) && dir !== '.' && dir !== '..' && st.get('CDPATH')) for (const d of st.get('CDPATH').split(':')) if (fs.existsSync(path.resolve(st.cwd, d, dir))) { say = d !== '' && d !== '.'; dir = path.join(d, dir); break; }
    return chdir(sh, st, dir, { physical: o.P, say });
  },
  pushd: async (sh, st, args) => {
    const show = args[0] !== '-n'; if (!show) args = args.slice(1);
    if (!args.length) { if (!st.dirs.length) throw new ShellError('pushd: no other directory'); const to = st.dirs[0]; const from = st.cwd; const c = await chdir(sh, st, to, { name: 'pushd' }); if (c) return c; st.dirs[0] = from; } else if (/^[-+]\d+$/.test(args[0])) { const all = [st.cwd, ...st.dirs]; const n = args[0][0] === '+' ? Number(args[0].slice(1)) : all.length - 1 - Number(args[0].slice(1)); if (!all[n]) throw new ShellError(`pushd: ${args[0]}: directory stack index out of range`); const r = [...all.slice(n), ...all.slice(0, n)]; const c = await chdir(sh, st, r[0], { name: 'pushd' }); if (c) return c; st.dirs = r.slice(1); } else { const from = st.cwd; const c = await chdir(sh, st, args[0], { name: 'pushd' }); if (c) return c; st.dirs.unshift(from); }
    return builtins.dirs(sh, st, []);
  },
  popd: async (sh, st) => { if (!st.dirs.length) throw new ShellError('popd: directory stack empty'); const c = await chdir(sh, st, st.dirs[0], { name: 'popd' }); if (c) return c; st.dirs.shift(); return builtins.dirs(sh, st, []); },
  dirs: async (sh, st, args) => { const [o] = flags(args, 'clpv', '', 'dirs'); if (o.c) { st.dirs = []; return 0; } const h = st.get('HOME'); const f = (d) => (!o.l && h && (d === h || d.startsWith(`${h}/`)) ? `~${d.slice(h.length)}` : d); const all = [st.cwd, ...st.dirs].map(f); await sh.print(st, o.v ? all.map((d, i) => `${String(i).padStart(2)}  ${d}\n`).join('') : `${all.join(o.p ? '\n' : ' ')}\n`); return 0; },
  export: declare, readonly: declare, declare, typeset: declare, local: declare,
  unset: async (sh, st, args) => {
    const [o, names] = flags(args, 'fvn', '', 'unset'); let code = 0;
    for (const n of names) {
      if (o.f) { st.funcs.delete(n); continue; }
      const m = /^([A-Za-z_]\w*)\[(.*)\]$/s.exec(n);
      if (m) { const v = st.vars.get(st.ref(m[1])); if (v?.r) { sh.complain(st, `unset: ${m[1]}: cannot unset: readonly variable`); code = 1; continue; } if (v?.arr) { if (m[2] === '@' || m[2] === '*') st.vars.delete(st.ref(m[1])); else { let k = v.assoc ? m[2].replace(/^(['"])(.*)\1$/, '$2') : Number(sh.expand.calc(st, m[2])); if (k < 0) k += Math.max(-1, ...v.arr.keys()) + 1; v.arr.delete(k); } } continue; }
      if (!NAME.test(n)) { if (st.funcs.has(n) && !o.v) { st.funcs.delete(n); continue; } sh.complain(st, `unset: \`${n}': not a valid identifier`); code = 1; continue; }
      if (o.n) st.vars.delete(n); else if (st.vars.has(n) || o.v) { try { st.unset(n); } catch (e) { sh.complain(st, e.message); code = 1; } } else st.funcs.delete(n);
    }
    return code;
  },
  shift: (sh, st, args) => { const n = args[0] === undefined ? 1 : whole(args[0], 'shift'); if (n < 0) throw new ShellError(`shift: ${n}: shift count out of range`); if (n > st.params.length) return 1; st.params = st.params.slice(n); return 0; },
  set: async (sh, st, args) => {
    if (!args.length) { await sh.print(st, [...st.vars.keys()].sort().filter((k) => st.vars.get(k).v !== undefined || st.vars.get(k).arr).map((k) => `${st.plain(k)}\n`).join('')); return 0; }
    let i = 0;
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '--') { i++; st.params = args.slice(i); return 0; }
      if (a === '-') { i++; st.opts.xtrace = false; st.opts.verbose = false; if (i < args.length) st.params = args.slice(i); return 0; }
      if (!/^[-+]./.test(a)) break;
      const on = a[0] === '-';
      for (const c of a.slice(1)) {
        if (c === 'o') { const n = args[++i]; if (n === undefined) { await sh.print(st, SET_NAMES.map((x) => (on ? `${x.padEnd(15)}\t${st.opts[x] ? 'on' : 'off'}\n` : `set ${st.opts[x] ? '-' : '+'}o ${x}\n`)).join('')); return 0; } setOption(sh, st, n, on); } else if (SET_LETTERS[c]) st.opts[SET_LETTERS[c]] = on; else throw new ShellError(`set: ${a[0]}${c}: invalid option\nset: usage: set [-abefhkmnptuvxBCEHPT] [-o option-name] [--] [-] [arg ...]`, 2);
      }
    }
    if (i < args.length) st.params = args.slice(i);
    return 0;
  },
  shopt: async (sh, st, args) => {
    const [o, names] = flags(args, 'supqo', '', 'shopt'); const table = o.o ? st.opts : st.shopt; const all = o.o ? SET_NAMES : SHOPT_NAMES; let code = 0;
    const line = (n) => (o.p ? `${o.o ? 'set' : 'shopt'} ${o.o ? (table[n] ? '-o' : '+o') : table[n] ? '-s' : '-u'} ${n}\n` : `${n.padEnd(15)}\t${table[n] ? 'on' : 'off'}\n`);
    if (!names.length) { if (!o.q) await sh.print(st, all.filter((n) => (o.s ? table[n] : o.u ? !table[n] : true)).map(line).join('')); return 0; }
    for (const n of names) { if (!all.includes(n)) { sh.complain(st, `shopt: ${n}: invalid shell option name`); code = 1; } else if (o.s) table[n] = true; else if (o.u) table[n] = false; else { if (!table[n]) code = 1; if (!o.q) await sh.print(st, line(n)); } }
    return code;
  },
  eval: async (sh, st, args) => { if (args[0] === '--') args = args.slice(1); const s = args.join(' '); if (!s.trim()) return 0; st.status = 0; return sh.runText(st, s, { line: st.line, label: 'eval: ' }); },
  source, '.': source,
  exit: (sh, st, args) => { let code = args[0] === undefined ? st.status : /^\s*[-+]?\d+\s*$/.test(args[0]) ? Number(args[0]) & 255 : null; if (code === null) { sh.complain(st, `exit: ${args[0]}: numeric argument required`); code = 2; } else if (args.length > 1) throw new ShellError('exit: too many arguments'); throw new Jump('exit', code); },
  logout: (sh, st, args) => builtins.exit(sh, st, args),
  return: (sh, st, args) => { if (!st.frames.length && !st.sourcing) throw new ShellError("return: can only `return' from a function or sourced script", 2); const code = args[0] === undefined ? st.status : /^[-+]?\d+$/.test(args[0]) ? Number(args[0]) & 255 : null; if (code === null) { sh.complain(st, `return: ${args[0]}: numeric argument required`); throw new Jump('return', 2); } throw new Jump('return', code); },
  break: jumpOut('break'), continue: jumpOut('continue'),
  let: (sh, st, args) => { if (!args.length) throw new ShellError('let: expression expected'); let v = 0n; try { for (const a of args) v = sh.expand.calc(st, a); } catch (e) { if (e instanceof ShellError && e.code === 1) throw new ShellError(`let: ${e.message}`); throw e; } return v ? 0 : 1; },
  read: async (sh, st, args) => {
    const [o, names] = flags(args, 'resE', 'adinNptu', 'read');
    const fd = o.u === undefined ? 0 : Number(o.u); const from = st.fds.get(fd); if (!from) throw new ShellError(`read: ${fd}: invalid file descriptor: Bad file descriptor`);
    if (o.p !== undefined && from.isTTY()) sh.say(st, o.p);
    const delimiter = o.d === undefined ? 10 : o.d === '' ? 0 : encode(o.d)[0];
    let got; const want = o.N ?? o.n;
    const work = want === undefined ? from.until(delimiter) : (async () => { let b = Buffer.alloc(0); const n = Number(want); const count = () => [...decode(b)].length; let whole_ = n === 0; while (!whole_) { const c = await from.read(); if (!c) break; let i = 0; for (; i < c.length; i++) { if (o.N === undefined && c[i] === delimiter) { i++; from.unread(c.subarray(i)); return { bytes: b, whole: true }; } b = Buffer.concat([b, c.subarray(i, i + 1)]); if ((c[i + 1] === undefined || (c[i + 1] & 0xc0) !== 0x80) && count() >= n) { i++; whole_ = true; break; } } if (whole_) from.unread(c.subarray(i)); } return b.length || whole_ ? { bytes: b, whole: whole_ } : null; })();
    if (o.t !== undefined) {
      const ms = Number(o.t) * 1000; if (!(ms >= 0)) throw new ShellError(`read: ${o.t}: invalid timeout specification`);
      let timer; const late = Symbol('late'); got = await Promise.race([work, new Promise((r) => { timer = setTimeout(() => r(late), ms || 1); })]); clearTimeout(timer);
      if (got === late) { work.then((g) => { if (g) from.unread(g.whole ? Buffer.concat([g.bytes, Buffer.from([delimiter])]) : g.bytes); }, () => {}); for (const n of names.length ? names : ['REPLY']) st.set(n.replace(/\[.*/, ''), ''); return 142; }
    } else got = await work;
    let s = got ? decode(got.bytes).replace(/\0/g, '') : '';
    // A backslash joins lines and keeps the next character as it is, unless -r
    const kept = new Set();
    if (!o.r && s.includes('\\')) {
      let out = '';
      for (;;) {
        let i = 0; let more = false;
        for (; i < s.length; i++) { if (s[i] === '\\') { if (i + 1 < s.length) { kept.add(out.length); out += s[++i]; } else more = true; } else out += s[i]; }
        if (!more || !got?.whole || delimiter !== 10) break;
        got = await from.until(delimiter); if (!got) break; s = decode(got.bytes);
      }
      s = out;
    }
    const code = got?.whole ? 0 : 1; const ifs = st.vars.get('IFS')?.v ?? ' \t\n'; const isWhite = (c) => ' \t\n'.includes(c) && ifs.includes(c);
    const cut = (limit) => { // fields, the last of them taking the rest
      const out = []; let i = 0; const n = s.length; const is = (k) => ifs.includes(s[k]) && !kept.has(k); const white = (k) => k < n && isWhite(s[k]) && !kept.has(k);
      while (white(i)) i++;
      while (i < n) {
        if (out.length === limit - 1) {
          let e = n; while (e > i && white(e - 1)) e--;
          // one last delimiter that isn't a space goes too, if it is the only one
          if (e > i && is(e - 1) && !white(e - 1)) { let k = i; while (k < e - 1 && !is(k)) k++; if (k === e - 1) { e--; while (e > i && white(e - 1)) e--; } }
          out.push(s.slice(i, e)); return out;
        }
        let j = i; while (j < n && !is(j)) j++;
        out.push(s.slice(i, j)); while (white(j)) j++;
        if (j < n && is(j) && !white(j) && (j === i || true)) { if (!isWhite(s[j - 1] ?? '') || !white(j - 1) || true) j++; while (white(j)) j++; }
        i = j;
      }
      return out;
    };
    if (o.a !== undefined) { st.vars.set(o.a, { arr: new Map(cut(Infinity).map((x, i) => [i, x])) }); return code; }
    if (!names.length) { st.set('REPLY', s); return code; }
    for (const n of names) if (!/^[A-Za-z_]\w*(\[.*\])?$/.test(n)) throw new ShellError(`read: \`${n}': not a valid identifier`);
    const parts = o.N !== undefined ? [s] : cut(names.length);
    for (let i = 0; i < names.length; i++) { const m = /^(\w+)\[(.*)\]$/.exec(names[i]); if (m) st.setElement(m[1], st.vars.get(m[1])?.assoc ? m[2] : Number(sh.expand.calc(st, m[2])), parts[i] ?? ''); else st.set(names[i], parts[i] ?? ''); }
    return code;
  },
  mapfile: async (sh, st, args, name) => {
    const [o, r] = flags(args, 't', 'cCdnOsu', name); const from = st.fds.get(o.u === undefined ? 0 : Number(o.u)); const to = r[0] ?? 'MAPFILE'; const d = o.d === undefined ? 10 : o.d === '' ? 0 : encode(o.d)[0];
    const arr = o.O === undefined ? new Map() : new Map(st.array(to) ?? []); let i = Number(o.O ?? 0); let skip = Number(o.s ?? 0); const most = Number(o.n ?? 0) || Infinity; let n = 0; let weight = 0; // an entry costs far more than its bytes
    while (n < most) { const l = await from.until(d); if (!l) break; if (skip-- > 0) continue; holdable((weight += l.bytes.length + 100) / 2); arr.set(i++, decode(l.bytes) + (o.t || !l.whole ? '' : String.fromCharCode(d))); n++; }
    st.writable(to); st.vars.set(to, { arr }); return 0;
  },
  command: async (sh, st, args) => {
    const [o, r] = flags(args, 'pvV', '', 'command'); if (!r.length) return 0;
    if (o.v || o.V) return describe(sh, st, r, { v: o.v, name: 'command' });
    return sh.call(st, sh.find(st, r[0], { functions: false }), r);
  },
  builtin: async (sh, st, args) => { if (!args.length) return 0; if (!Object.hasOwn(builtins, args[0])) throw new ShellError(`builtin: ${args[0]}: not a shell builtin`); return sh.call(st, { kind: 'builtin', name: args[0] }, args); },
  type: async (sh, st, args) => { const [o, r] = flags(args, 'afptP', '', 'type'); return describe(sh, st, r, { ...o, name: 'type' }); },
  hash: (sh, st, args) => { let code = 0; for (const n of args) if (n[0] !== '-' && !where(st, n).length && !inventedPath(n)) { sh.complain(st, `hash: ${n}: not found`); code = 1; } return code; },
  exec: async (sh, st, args) => {
    let argv0 = null; if (args[0] === '-a') { argv0 = args[1]; args = args.slice(2); } if (args[0] === '--') args = args.slice(1); if (args[0] === '-c' || args[0] === '-l') args = args.slice(1);
    if (!args.length) return 0;
    const t = sh.find(st, args[0], { functions: false, builtin: false });
    if (t.kind === 'missing') { sh.complain(st, `exec: ${args[0]}: not found`); throw new Jump('exit', 127); }
    st.traps.delete('EXIT'); const code = await sh.call(st, t, argv0 ? [argv0, ...args.slice(1)] : args); throw new Jump('exit', code);
  },
  trap: async (sh, st, args) => {
    if (args[0] === '--') args = args.slice(1);
    if (args[0] === '-l') { await sh.print(st, `${Object.keys(constants.signals).join(' ')}\n`); return 0; }
    if (!args.length || args[0] === '-p') { const want = args.slice(1).map(signalName); for (const [k, v] of st.traps) if (!want.length || want.includes(k)) await sh.print(st, `trap -- ${quoteSingle(v)} ${k}\n`); return 0; }
    let act = args[0]; let names = args.slice(1); if (args.length === 1 || /^\d+$/.test(act)) { names = act === '-' ? names : args; act = '-'; } let code = 0;
    for (const s of names) { const n = signalName(s); if (!n) { sh.complain(st, `trap: ${s}: invalid signal specification`); code = 1; continue; } if (act === '-') st.traps.delete(n); else st.traps.set(n, act); sh.onTrap?.(n, act); }
    return code;
  },
  wait: async (sh, st, args) => {
    const [o, r] = flags(args, 'fn', 'p', 'wait'); let code = 0;
    const at = interrupt.hits;
    const until = async (p) => { let off; const cut = new Promise((r) => { off = onHit(() => r(130)); }); try { return await Promise.race([p, cut, ...(sh.interrupted ? [sh.interrupted()] : [])]); } finally { off(); } };
    if (o.n) { const live = st.jobs.filter((j) => !j.waited); if (!live.length) return 127; const j = await until(Promise.race(live.map((x) => x.done.then(() => x)))); if (typeof j === 'number') return j; j.waited = true; if (o.p) st.set(o.p, String(j.pid)); st.jobs = st.jobs.filter((x) => x !== j); return j.code; }
    if (!r.length) { const c = await until(Promise.all(st.jobs.map((j) => j.done)).then(() => 0)); if (interrupt.hits !== at) return c; st.jobs = []; (st.over ??= new Map()); return c; }
    for (const p of r) { const j = job(st, p) ?? st.over?.get(p); if (!j) { sh.complain(st, p[0] === '%' ? `wait: ${p}: no such job` : `wait: pid ${p} is not a child of this shell`); code = 127; continue; } code = await until(j.done); if (interrupt.hits !== at) return code; (st.over ??= new Map()).set(String(j.pid), j); st.jobs = st.jobs.filter((x) => x !== j); }
    return code;
  },
  jobs: async (sh, st, args) => { const [o] = flags(args, 'lnprs', '', 'jobs'); await new Promise((r) => setImmediate(r)); for (const j of st.jobs) { if (o.r && j.state !== 'Running') continue; const m = j === st.jobs.at(-1) ? '+' : j === st.jobs.at(-2) ? '-' : ' '; await sh.print(st, o.p ? `${j.pid}\n` : `[${j.id}]${m}  ${o.l ? `${j.pid} ` : ''}${j.state.padEnd(23)} ${j.text}${j.state === 'Running' ? ' &' : ''}\n`); } st.jobs = st.jobs.filter((j) => j.state === 'Running'); return 0; },
  kill: async (sh, st, args) => {
    let sig = 'SIGTERM'; let i = 0;
    if (args[0] === '-l' || args[0] === '-L') { if (args[1]) { const n = Number(args[1]); await sh.print(st, `${n ? signalName(String(n > 128 ? n - 128 : n))?.replace(/^SIG/, '') : constants.signals[signalName(args[1])]}\n`); } else await sh.print(st, `${Object.keys(constants.signals).map((s, k) => `${String(k + 1).padStart(2)}) ${s}`).join('\t')}\n`); return 0; }
    if (args[0] === '-s' || args[0] === '-n') { sig = signalName(args[1] ?? ''); i = 2; } else if (args[0] === '--') i = 1; else if (/^-./.test(args[0] ?? '')) { sig = signalName(args[0].slice(1)); if (args[0] === '-0') sig = 0; i = 1; } if (sig === 'EXIT') sig = 0; if (args[i] === '--') i++;
    if (sig === null) throw new ShellError(`kill: ${args[0].replace(/^-(?=\D)/, '')}: invalid signal specification`);
    if (i >= args.length) throw new ShellError('kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]', 2);
    let code = 0;
    for (const a of args.slice(i)) {
      const j = a[0] === '%' ? job(st, a) : null; if (a[0] === '%' && !j) { sh.complain(st, `kill: ${a}: no such job`); code = 1; continue; }
      if (!j && !/^-?\d+$/.test(a)) { sh.complain(st, `kill: ${a}: arguments must be process or job IDs`); code = 1; continue; }
      const pid = j ? j.pid : Number(a);
      if (pid === st.pid && st.pid !== process.pid) { if (sig) throw new Jump('exit', 128 + constants.signals[sig]); continue; }
      // Our own group: the jobs belong to it as far as a script can tell, but have their own
      if (pid === 0 && sig && sig !== 'SIGINT' && sig !== 'SIGQUIT') for (const c of running.values()) if (c.apart) { try { process.kill(-c.pid, sig); } catch { /* it ended */ } }
      try { if (!running.get(pid)?.kill(sig)) process.kill(pid, sig); } catch (e) { if (pid < 0 && e.code === 'ESRCH') { try { process.kill(-pid, sig); continue; } catch { /* as below */ } } sh.complain(st, `kill: (${pid}) - ${e.code === 'ESRCH' ? 'No such process' : problem(e)}`); code = 1; }
      if (pid === process.pid && sig) await new Promise((r) => setTimeout(r, 20));
    }
    return code;
  },
  disown: () => 0, suspend: () => 0, bind: () => 0, complete: () => 0, compopt: () => 0, history: () => 0, enable: (sh, st, args) => { if (args[0] === '-n') { st.disabled = new Set([...(st.disabled ?? []), ...args.slice(1)]); } else for (const a of args) st.disabled?.delete(a); return 0; },
  fg: async (sh, st, args) => { const j = job(st, args[0]); if (!j) throw new ShellError(`fg: ${args[0] ?? 'current'}: no such job`); await sh.print(st, `${j.text}\n`);
    // Now it is in front, and a Ctrl+C is for it and what it started
    const child = running.get(j.pid); if (child) child.stays = false; const off = child ? onHit(() => { try { process.kill(-child.pid, 'SIGINT'); } catch { /* it ended */ } }) : undefined;
    let c; try { c = await j.done; } finally { off?.(); if (child) child.stays = true; }
    st.jobs = st.jobs.filter((x) => x !== j); return c; },
  bg: (sh, st, args) => { if (!job(st, args[0])) throw new ShellError(`bg: ${args[0] ?? 'current'}: no such job`); return 0; },
  getopts: (sh, st, args) => {
    if (args.length < 2) throw new ShellError('getopts: usage: getopts optstring name [arg ...]', 2);
    let [spec, name] = args; const list = args.length > 2 ? args.slice(2) : st.params; const quiet = spec[0] === ':'; if (quiet) spec = spec.slice(1);
    let ind = Number(st.get('OPTIND')) || 1; let at = st.optAt || 0; const save = () => { const a = at; st.set('OPTIND', String(ind)); st.optAt = a; };
    const a = list[ind - 1];
    if (!at) { if (a === undefined || a[0] !== '-' || a === '-') { st.set(name, '?'); save(); return 1; } if (a === '--') { ind++; st.set(name, '?'); save(); return 1; } at = 1; }
    const c = a[at++]; const k = c === ':' ? -1 : spec.indexOf(c); const end = at >= a.length;
    if (k < 0) { if (end) { ind++; at = 0; } save(); st.set(name, '?'); if (quiet) st.set('OPTARG', c); else { st.vars.delete('OPTARG'); if (st.get('OPTERR') !== '0') sh.say(st, `${st.name}: illegal option -- ${c}\n`); } return 0; }
    if (spec[k + 1] === ':') {
      if (!end) { st.set('OPTARG', a.slice(at)); ind++; } else if (list[ind] !== undefined) { st.set('OPTARG', list[ind]); ind += 2; } else { ind++; at = 0; save(); if (quiet) { st.set(name, ':'); st.set('OPTARG', c); } else { st.set(name, '?'); st.vars.delete('OPTARG'); if (st.get('OPTERR') !== '0') sh.say(st, `${st.name}: option requires an argument -- ${c}\n`); } return 0; }
      at = 0;
    } else { st.vars.delete('OPTARG'); if (end) { ind++; at = 0; } }
    save(); st.set(name, c); return 0;
  },
  umask: async (sh, st, args) => { const [o, r] = flags(args, 'Sp', '', 'umask'); if (r[0]) { if (/^[0-7]{1,4}$/.test(r[0])) process.umask(parseInt(r[0], 8)); else throw new ShellError(`umask: ${r[0]}: only numbers such as 022 are supported`); return 0; } const m = process.umask(); await sh.print(st, o.S ? `u=${['r', 'w', 'x'].filter((_, i) => !(m & (0o400 >> i))).join('')},g=${['r', 'w', 'x'].filter((_, i) => !(m & (0o40 >> i))).join('')},o=${['r', 'w', 'x'].filter((_, i) => !(m & (4 >> i))).join('')}\n` : `${m.toString(8).padStart(4, '0')}\n`); return 0; },
  ulimit: async (sh, st, args) => { if (args.some((a) => /^(\d+|unlimited|hard|soft)$/.test(a))) return 0; await sh.print(st, `${args.some((a) => /n/.test(a)) ? '1024' : 'unlimited'}\n`); return 0; },
  times: async (sh, st) => { const c = process.cpuUsage(); const f = (u) => `${Math.floor(u / 6e7)}m${((u % 6e7) / 1e6).toFixed(3)}s`; await sh.print(st, `${f(c.user)} ${f(c.system)}\n0m0.000s 0m0.000s\n`); return 0; },
  alias: async (sh, st, args) => { let code = 0; if (args[0] === '-p') args = args.slice(1); const show = (k) => sh.print(st, `alias ${k}=${quoteSingle(st.aliases.get(k))}\n`); if (!args.length) for (const k of [...st.aliases.keys()].sort()) await show(k); for (const a of args) { const i = a.indexOf('='); if (i > 0) st.aliases.set(a.slice(0, i), a.slice(i + 1)); else if (st.aliases.has(a)) await show(a); else { sh.complain(st, `alias: ${a}: not found`); code = 1; } } return code; },
  unalias: (sh, st, args) => { let code = 0; if (args[0] === '-a') { st.aliases.clear(); return 0; } for (const a of args) if (!st.aliases.delete(a)) { sh.complain(st, `unalias: ${a}: not found`); code = 1; } return code; },
  caller: async (sh, st) => { const c = st.calls.at(-1); if (!c) return 1; await sh.print(st, `${c.line} ${st.calls.at(-2)?.source ?? st.script ?? 'NULL'}\n`); return 0; },
  help: async (sh, st) => { await sh.print(st, `Harbour's bash, which behaves as GNU bash 5.2 does. Its own commands:\n${Object.keys(builtins).sort().join(' ')}\n`); return 0; },
  compgen: async (sh, st, args) => { const p = args.at(-1)?.[0] === '-' ? '' : args.at(-1) ?? ''; const all = { '-A': [...st.funcs.keys()], '-b': Object.keys(builtins), '-v': [...st.vars.keys()], '-a': [...st.aliases.keys()], '-k': [...KEYWORDS], '-e': [...st.vars].filter(([, v]) => v.x).map(([k]) => k) }[args[0]]; if (!all) throw new ShellError(`compgen: ${args[0] ?? ''}: not supported by Harbour's bash`); const r = all.filter((x) => x.startsWith(p)).sort(); await sh.print(st, r.map((x) => `${x}\n`).join('')); return r.length ? 0 : 1; },
};
builtins.readarray = builtins.mapfile;
Object.setPrototypeOf(builtins, null);
