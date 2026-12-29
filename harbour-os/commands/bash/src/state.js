// What a shell knows: variables, options, folder, functions. Built from canon/packs/shell-commands.md (bash).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { quoteDouble, quoteSingle } from './text.js';

export class ShellError extends Error { constructor(message, code = 1, { fatal = false } = {}) { super(message); this.code = code; this.fatal = fatal; } }
export class Jump { constructor(kind, value) { this.kind = kind; this.value = value; } } // break, continue, return and exit

export const VERSION = '5.2.21(1)-release';
const started = Date.now();
export const SET_LETTERS = { a: 'allexport', b: 'notify', e: 'errexit', f: 'noglob', h: 'hashall', k: 'keyword', m: 'monitor', n: 'noexec', p: 'privileged', t: 'onecmd', u: 'nounset', v: 'verbose', x: 'xtrace', B: 'braceexpand', C: 'noclobber', E: 'errtrace', H: 'histexpand', P: 'physical', T: 'functrace' };
export const SET_NAMES = ['allexport', 'braceexpand', 'emacs', 'errexit', 'errtrace', 'functrace', 'hashall', 'histexpand', 'history', 'ignoreeof', 'interactive-comments', 'keyword', 'monitor', 'noclobber', 'noexec', 'noglob', 'nolog', 'notify', 'nounset', 'onecmd', 'physical', 'pipefail', 'posix', 'privileged', 'verbose', 'vi', 'xtrace'];
export const SHOPT_NAMES = ['autocd', 'cdable_vars', 'cdspell', 'checkhash', 'checkjobs', 'checkwinsize', 'cmdhist', 'dirspell', 'dotglob', 'execfail', 'expand_aliases', 'extdebug', 'extglob', 'extquote', 'failglob', 'force_fignore', 'globasciiranges', 'globskipdots', 'globstar', 'gnu_errfmt', 'histappend', 'histreedit', 'histverify', 'hostcomplete', 'huponexit', 'inherit_errexit', 'interactive_comments', 'lastpipe', 'lithist', 'localvar_inherit', 'localvar_unset', 'login_shell', 'mailwarn', 'no_empty_cmd_completion', 'nocaseglob', 'nocasematch', 'nullglob', 'patsub_replacement', 'progcomp', 'progcomp_alias', 'promptvars', 'restricted_shell', 'shift_verbose', 'sourcepath', 'xpg_echo'];
const SHOPT_ON = ['checkwinsize', 'cmdhist', 'complete_fullquote', 'extquote', 'force_fignore', 'globasciiranges', 'globskipdots', 'hostcomplete', 'interactive_comments', 'patsub_replacement', 'progcomp', 'promptvars', 'sourcepath'];

export class State {
  constructor() {
    this.vars = new Map(); this.funcs = new Map(); this.aliases = new Map();
    this.opts = { hashall: true, braceexpand: true, 'interactive-comments': true };
    this.shopt = Object.fromEntries(SHOPT_ON.map((n) => [n, true]));
    this.cwd = process.cwd(); this.name = 'bash'; this.params = []; this.fds = new Map(); this.traps = new Map();
    this.status = 0; this.pipestatus = [0]; this.lastBg = ''; this.lastArg = ''; this.line = 1; this.pid = process.pid;
    this.calls = []; this.frames = []; this.cond = 0; this.loops = 0; this.level = 0; this.jobs = []; this.dirs = []; this.script = null; this.zeroSeconds = started; this.dash = false; this.tag = null;
  }
  /** A copy for ( ), $( ) and the parts of a pipe: what changes in it stays in it. */
  fork() {
    const s = Object.create(State.prototype); Object.assign(s, this);
    s.vars = new Map();
    for (const [k, v] of this.vars) s.vars.set(k, v.arr ? { ...v, arr: new Map(v.arr) } : { ...v });
    s.funcs = new Map(this.funcs); s.aliases = new Map(this.aliases); s.opts = { ...this.opts }; s.shopt = { ...this.shopt };
    s.params = [...this.params]; s.fds = new Map(this.fds); s.pipestatus = [...this.pipestatus]; s.calls = [...this.calls]; s.dirs = [...this.dirs];
    s.traps = new Map([...this.traps].filter(([, v]) => v === '')); s.frames = this.frames.map(() => new Map()); s.jobs = [...this.jobs]; s.level = this.level + 1; s.loops = 0;
    return s;
  }

  // Variables: { v?: string, arr?: Map, assoc?, x?, r?, i?, l?, u?, n? }
  /** Follows references made with declare -n. */
  ref(name) {
    for (let i = 0; i < 20; i++) { const v = this.vars.get(name); if (!v?.n || !v.v) return name; name = v.v; if (name.includes('[')) return name; }
    return name;
  }
  special(name) {
    switch (name) {
      case '?': return String(this.status);
      case '$': return String(this.pid);
      case '!': return this.lastBg === '' ? undefined : String(this.lastBg);
      case '#': return String(this.params.length);
      case '-': return `${this.opts.allexport ? 'a' : ''}${this.opts.errexit ? 'e' : ''}${this.opts.noglob ? 'f' : ''}${this.opts.hashall ? 'h' : ''}${this.interactive ? 'i' : ''}${this.opts.monitor ? 'm' : ''}${this.opts.noexec ? 'n' : ''}${this.opts.nounset ? 'u' : ''}${this.opts.verbose ? 'v' : ''}${this.opts.xtrace ? 'x' : ''}${this.opts.braceexpand ? 'B' : ''}${this.opts.noclobber ? 'C' : ''}${this.opts.errtrace ? 'E' : ''}${this.opts.functrace ? 'T' : ''}${this.fromC ? 'c' : ''}${this.fromStdin ? 's' : ''}`;
      case '0': return this.name;
      case '_': return this.lastArg;
      default: return /^\d+$/.test(name) ? this.params[Number(name) - 1] : undefined;
    }
  }
  dynamic(name) {
    switch (name) {
      case 'RANDOM': return String(Math.floor(this.random() * 32768));
      case 'SRANDOM': return String(Math.floor(Math.random() * 2 ** 32));
      case 'SECONDS': return String(Math.floor((Date.now() - this.zeroSeconds) / 1000));
      case 'LINENO': return String(this.line);
      case 'BASHPID': return String(this.bashpid ?? this.pid);
      case 'EPOCHSECONDS': return String(Math.floor(Date.now() / 1000));
      case 'EPOCHREALTIME': { const t = performance.timeOrigin + performance.now(); return (t / 1000).toFixed(6); }
      case 'BASH_SUBSHELL': return String(this.level);
      case 'SHELLOPTS': return SET_NAMES.filter((n) => this.opts[n]).join(':');
      case 'BASHOPTS': return SHOPT_NAMES.filter((n) => this.shopt[n]).join(':');
      case 'BASH_COMMAND': return this.command ?? '';
      default: return undefined;
    }
  }
  random() { if (this.seed === undefined) return Math.random(); this.seed = (this.seed * 1103515245 + 12345) % 2147483648; return this.seed / 2147483648; }
  dynamicArray(name) {
    const m = (a) => new Map(a.map((v, i) => [i, String(v)]));
    switch (name) {
      case 'PIPESTATUS': return m(this.pipestatus);
      case 'FUNCNAME': return this.calls.length ? m([...this.calls.map((c) => c.name).reverse(), ...(this.script ? ['main'] : [])]) : new Map();
      case 'BASH_SOURCE': return m([...this.calls.map((c) => c.source).reverse(), ...(this.script ? [this.script] : [])]);
      case 'BASH_LINENO': return m([...this.calls.map((c) => c.line).reverse(), 0]);
      case 'BASH_VERSINFO': return m(['5', '2', '21', '1', 'release', 'x86_64-pc-linux-gnu']);
      case 'DIRSTACK': return m([this.cwd, ...this.dirs]);
      case 'GROUPS': return m([process.getgid?.() ?? 0]);
      default: return undefined;
    }
  }
  array(name) { const v = this.vars.get(name); if (v?.arr) return v.arr; return this.dynamicArray(name) ?? (v?.v !== undefined ? new Map([[0, v.v]]) : undefined); }
  get(name) {
    if (this.vars.get(name)?.n) name = this.ref(name);
    if (name.includes('[')) { const m = /^(\w+)\[(.*)\]$/s.exec(name); if (m) return this.element(m[1], m[2]); }
    const v = this.vars.get(name);
    if (v) { if (v.arr) return v.assoc ? v.arr.get('0') : v.arr.get(0); if (v.v !== undefined) return v.v; }
    return this.dynamic(name) ?? this.dynamicArray(name)?.get(0);
  }
  element(name, key) {
    name = this.ref(name);
    const a = this.array(name); if (!a) return undefined;
    if (this.vars.get(name)?.assoc) return a.get(key);
    let i = Number(key); if (i < 0) i += Math.max(-1, ...a.keys()) + 1;
    return a.get(i);
  }
  keys(name) { name = this.ref(name); const a = this.array(name); if (!a) return []; return this.vars.get(name)?.assoc ? [...a.keys()] : [...a.keys()].sort((x, y) => x - y); }
  values(name) { name = this.ref(name); const a = this.array(name); return a ? this.keys(name).map((k) => a.get(k)) : []; }
  number(text) { return String(this.calc(this, text)); }
  /** What an attribute makes of a value: -i works it out, -u and -l change the letters. */
  shaped(v, value) { if (v.i) value = this.number(value); if (v.u) value = value.toUpperCase(); if (v.l) value = value.toLowerCase(); return value; }
  writable(name) { if (this.vars.get(name)?.r) throw new ShellError(`${name}: readonly variable`, 1, { fatal: true }); }
  set(name, value, { append = false } = {}) {
    name = this.ref(name);
    if (name.includes('[')) { const m = /^(\w+)\[(.*)\]$/s.exec(name); this.setElement(m[1], m[2], value); return; }
    let v = this.vars.get(name);
    if (v?.r) this.writable(name);
    if (v?.arr) { this.setElement(name, v.assoc ? '0' : 0, value, { append }); return; }
    if (!v) { v = {}; this.vars.set(name, v); }
    if (append) value = v.i ? this.number(`${v.v || 0}+(${value || 0})`) : (v.v ?? '') + value;
    v.v = this.shaped(v, value);
    if (this.opts.allexport) v.x = true;
    if (name === 'RANDOM') { this.seed = Number(value) || 0; this.vars.delete(name); } else if (name === 'SECONDS') { this.zeroSeconds = Date.now() - (Number(value) || 0) * 1000; this.vars.delete(name); } else if (name === 'OPTIND') this.optAt = 0;
  }
  setElement(name, key, value, { append = false } = {}) {
    name = this.ref(name); this.writable(name);
    let v = this.vars.get(name);
    if (!v) { v = { arr: new Map() }; this.vars.set(name, v); }
    if (!v.arr) { v.arr = new Map(); if (v.v !== undefined) v.arr.set(0, v.v); delete v.v; }
    if (!v.assoc) { key = Number(key); if (key < 0) { key += Math.max(-1, ...v.arr.keys()) + 1; if (key < 0) throw new ShellError(`${name}[${key}]: bad array subscript`); } }
    if (append) value = v.i ? this.number(`${v.arr.get(key) || 0}+(${value || 0})`) : (v.arr.get(key) ?? '') + value;
    v.arr.set(key, this.shaped(v, value));
  }
  unset(name) { name = this.ref(name); if (this.vars.get(name)?.r) throw new ShellError(`unset: ${name}: cannot unset: readonly variable`); this.vars.delete(name); }
  /** Makes a variable belong to the function that is running. */
  local(name) {
    const f = this.frames[this.frames.length - 1];
    if (!f.has(name)) { f.set(name, this.vars.get(name)); const old = this.vars.get(name); this.vars.set(name, this.shopt.localvar_inherit && old ? { ...old } : old?.x ? { x: true } : {}); }
    return this.vars.get(name);
  }
  leave() { for (const [k, v] of this.frames.pop()) { if (v) this.vars.set(k, v); else this.vars.delete(k); if (k === 'OPTIND') this.optAt = 0; } }

  /** What a program we start gets as its environment. */
  environment(extra) {
    const env = {};
    for (const [k, v] of this.vars) if (v.x && !v.arr && v.v !== undefined) env[k] = v.v;
    for (const [k, f] of this.funcs) if (f.x) env[`BASH_FUNC_${k}%%`] = `() ${f.text}`;
    env.PWD = this.vars.get('PWD')?.v ?? this.cwd; 
    if (!this.vars.get('PWD')?.x) delete env.PWD;
    for (const [k, v] of extra ?? []) env[k] = v;
    env._ = this.programPath ?? env._ ?? '';
    return env;
  }
  /** Takes over the environment this program was started with. */
  inherit(env) {
    for (const [k, v] of Object.entries(env)) {
      const f = /^BASH_FUNC_(.+)%%$/.exec(k);
      if (f) { (this.inherited ??= []).push([f[1], v]); continue; }
      if (/^[A-Za-z_]\w*$/.test(k) && k !== '_' && k !== 'SHELLOPTS' && k !== 'BASHOPTS') this.vars.set(k, { v, x: true });
    }
    const def = (k, v, o) => { if (!this.vars.has(k)) this.vars.set(k, { v, ...o }); };
    let pwd = this.vars.get('PWD')?.v; try { if (!pwd || !path.isAbsolute(pwd) || fsReal(pwd) !== fsReal(this.cwd)) pwd = this.cwd; } catch { pwd = this.cwd; }
    this.cwd = pwd; this.vars.set('PWD', { v: pwd, x: true });
    if (!this.vars.has('OLDPWD')) this.vars.set('OLDPWD', { x: true });
    this.vars.set('SHLVL', { v: String((Number(this.vars.get('SHLVL')?.v) || 0) + 1), x: true });
    this.vars.set('IFS', { v: ' \t\n' }); this.vars.set('PS4', this.vars.get('PS4') ?? { v: '+ ' }); this.vars.set('OPTIND', { v: '1' }); this.vars.set('OPTERR', { v: '1' });
    this.vars.set('BASH_VERSION', { v: VERSION }); this.vars.set('PPID', { v: String(process.ppid ?? 1), r: true, i: true });
    this.vars.set('UID', { v: String(process.getuid?.() ?? 0), r: true, i: true }); this.vars.set('EUID', { v: String(process.geteuid?.() ?? 0), r: true, i: true });
    def('PATH', '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'); def('HOSTNAME', os.hostname()); def('HOSTTYPE', 'x86_64'); def('OSTYPE', 'linux-gnu'); def('MACHTYPE', 'x86_64-pc-linux-gnu'); def('TERM', 'dumb'); def('BASH', '/bin/bash');
    if (!this.vars.has('SHELL')) this.vars.set('SHELL', { v: '/bin/bash' });
  }
  /** One variable as declare -p writes it. */
  shown(name) {
    const v = this.vars.get(name); if (!v) return null;
    const flags = `${v.arr ? (v.assoc ? 'A' : 'a') : ''}${v.i ? 'i' : ''}${v.l ? 'l' : ''}${v.n ? 'n' : ''}${v.r ? 'r' : ''}${v.u ? 'u' : ''}${v.x ? 'x' : ''}`;
    const value = v.arr ? `=(${this.keys(name).map((k) => `[${v.assoc && /[^\w@%+=:,./-]/.test(k) ? quoteDouble(k) : k}]=${quoteDouble(v.arr.get(k))}`).join(' ')}${v.assoc && v.arr.size ? ' ' : ''})` : v.v === undefined ? '' : `=${quoteDouble(v.v)}`;
    return `declare -${flags || '-'} ${name}${value}`;
  }
  /** One variable as `set` writes it. */
  plain(name) { const v = this.vars.get(name); if (v.arr) return this.shown(name).replace(/^declare -\S+ /, ''); return `${name}=${/^[\w@%+=:,./-]*$/.test(v.v ?? '') ? v.v ?? '' : quoteSingle(v.v)}`; }
}
const fsReal = (p) => fs.realpathSync(p);
