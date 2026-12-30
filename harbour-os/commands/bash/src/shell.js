// Runs the tree that parse.js makes. Built from canon/packs/shell-commands.md (bash).
// Pipes, $( ) and ( ) run side by side in this one program, each with its own copy of the state, so output appears as it comes.
import { interrupt, hit, stopped } from './interrupt.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Parser, ShellSyntaxError, wordText } from './parse.js';
import { Expander } from './expand.js';
import { matches } from './pattern.js';
import { State, ShellError, Jump } from './state.js';
import { Collector, FileStream, copies, Nothing, pipe, piped, PipeClosed, Text, text, holdable, moment } from './streams.js';
import { decode, encode, quoteSingle } from './text.js';
import { builtins, declareAssign } from './builtins.js';
import { condition } from './conditions.js';
import { firstLine, halt, isRunnable, never, onPath, start } from './programs.js';
import { quick } from './quick.js';
import { hasLibrary, runLibrary, PROGRAM_FIRST } from './library.js';

const SYSTEM = new Set(['/bin', '/usr/bin', '/usr/local/bin', '/sbin', '/usr/sbin', '/usr/local/sbin']);
export const ownBin = (() => { try { return path.dirname(fs.realpathSync(process.argv[1])); } catch { return ''; } })();
const CANT = { make: 1, gcc: 1, cc: 1, 'g++': 1, clang: 1, docker: 1, sudo: 1, 'apt-get': 1, apt: 1, brew: 1 };
/** What to say about an error. A Ctrl+C that a command's own `catch` caught is none, and goes on its way. */
export const problem = (e) => { if (e instanceof Jump) throw e; return ({ ENOENT: 'No such file or directory', EACCES: 'Permission denied', EISDIR: 'Is a directory', ENOTDIR: 'Not a directory', EEXIST: 'File exists', EBADF: 'Bad file descriptor', ELOOP: 'Too many levels of symbolic links', ENOTEMPTY: 'Directory not empty', EPERM: 'Operation not permitted', EROFS: 'Read-only file system', EXDEV: 'Invalid cross-device link', ENOSPC: 'No space left on device', EINVAL: 'Invalid argument', ENAMETOOLONG: 'File name too long', EPIPE: 'Broken pipe' }[e.code] ?? e.message); };

let lastPause = Date.now(); let lastMoment = Date.now();
/** Lets everything else that is running have its turn, now and then. */
export const breathe = () => { if (Date.now() - lastPause < 8) return undefined; if (copies && Date.now() - lastMoment > 100) return moment().then(() => { lastPause = lastMoment = Date.now(); });
  return new Promise((r) => setImmediate(() => { lastPause = Date.now(); r(); })); };
let nextPid = 0;

export class Shell {
  constructor({ nested = false } = {}) { this.nested = nested; this.expand = new Expander(this); this.state = new State(); this.state.calc = (st, t) => this.expand.calc(st, t); this.temps = []; this.later = []; if (nested) this.state.pid = process.pid + 100000 * ++nextPid; }

  // Saying things
  print(st, s) { const f = st.fds.get(1); if (!f) throw Object.assign(new Error('Bad file descriptor'), { code: 'EBADF' }); return f.write(typeof s === 'string' ? encode(s) : s); }
  say(st, s) { try { return st.fds.get(2)?.write(encode(s)); } catch { return undefined; } }
  complain(st, message) { return this.say(st, `${st.interactive ? `${st.name}: ` : `${st.source ?? st.name}: line ${st.line}: `}${message}\n`); }

  // Running text
  /** Runs shell text in this state, a complete command at a time. */
  async runText(st, src, { line = 1, label = '', top = false } = {}) {
    const p = new Parser(src, { line, extglob: () => !!st.shopt.extglob, alias: (n) => (st.shopt.expand_aliases ? st.aliases.get(n) : undefined) });
    for (;;) {
      let list;
      try { list = p.next(); } catch (e) {
        if (!(e instanceof ShellSyntaxError)) throw e;
        const where = `${st.source ?? st.name}: ${label}line ${e.line}: `;
        this.say(st, `${where}${e.message}\n${e.source === null ? '' : `${where}\`${e.source}'\n`}`);
        st.status = 2; if (top) throw new Jump('exit', 2); return 2;
      }
      for (const w of p.warnings.splice(0)) this.say(st, `${st.source ?? st.name}: line ${w.line}: ${w.text}\n`);
      if (!list) return st.status;
      if (st.opts.noexec) continue;
      try { await this.list(st, list); } catch (e) {
        if (!(e instanceof ShellError) || !top) throw e;
        this.complain(st, e.message); st.status = e.code === 127 && !st.fromC ? 1 : e.code;
        if (e.code === 127 || st.fromC) throw new Jump('exit', st.status);
        st.frames.splice(0); st.calls.splice(0); st.cond = 0; st.loops = 0;
      }
    }
  }
  /** Runs text to the very end: exit, its trap, and what is left to tidy up. @returns the exit code */
  async runAll(st, src, o) {
    let code;
    try { await this.runText(st, src, { ...o, top: true }); code = st.status; } catch (e) { code = this.ending(st, e); }
    return this.finish(st, code);
  }
  async finish(st, code) {
    if (halt.on && !st.exiting) await never();
    const t = st.traps.get('EXIT');
    // The trap still runs after a Ctrl+C. Only another one stops it.
    if (t && !st.exiting) { st.cleaning = interrupt.hits; st.exiting = true; st.status = code; st.cond = 0; try { await this.runText(st, t, { top: true }); } catch (e) { code = this.ending(st, e); } }
    if (!st.level) { await this.tidy(st); for (const f of this.temps.splice(0)) fs.rmSync(f, { force: true, recursive: true }); }
    return code & 255;
  }
  /** What an exception that reached the edge of a shell means as an exit code. */
  ending(st, e) {
    if (e instanceof Jump) return e.kind === 'exit' || e.kind === 'return' || e.kind === 'interrupt' ? e.value : st.status;
    if (e instanceof PipeClosed) return 141;
    if (e instanceof ShellError) { this.complain(st, e.message); return e.code; }
    if (e instanceof RangeError && /call stack/.test(e.message)) { this.complain(st, 'maximum function nesting level exceeded'); return 1; }
    if (e?.code) { this.complain(st, problem(e)); return 1; }
    throw e;
  }
  // Each is left to the shell that asked for it: one that runs inside `>( )` must not wait for itself
  async tidy(st) { const mine = this.later.filter((f) => f.owner === st); this.later = this.later.filter((f) => f.owner !== st); for (const f of mine) await f(st); }
  after(st, f) { f.owner = st; this.later.push(f); }

  async list(st, l) {
    for (const { node, bg, text: t } of l.items) {
      if (bg) await this.background(st, node, t); else await this.exec(st, node);
      if (this.pending?.length && !st.level) await this.runPending(st);
    }
    return st.status;
  }
  /** Traps for signals run between commands. */
  async runPending(st) { for (const name of this.pending.splice(0)) { const t = st.traps.get(name); const s = st.status; if (t) { await this.runText(st, t); st.status = s; } } }

  async exec(st, n) {
    switch (n.k) {
      case 'simple': return this.simple(st, n);
      case 'andor': {
        const quiet = async (x) => { st.cond++; try { await this.exec(st, x); } finally { st.cond--; } };
        const last = n.rest.length - 1;
        await quiet(n.first);
        for (let i = 0; i <= last; i++) { const { op, node } = n.rest[i]; if ((op === '&&') !== (st.status === 0)) continue; if (i === last) await this.exec(st, node); else await quiet(node); }
        return st.status;
      }
      case 'pipe': return this.pipeline(st, n);
      case 'func': st.funcs.set(n.name, { body: n.body, text: n.text, source: st.source ?? st.name }); return (st.status = 0);
      case 'list': return this.list(st, n);
      default: return this.compound(st, n);
    }
  }
  /** After a command that failed: the ERR trap, and stopping when `set -e` is on. */
  async failed(st) {
    if (st.status === 0 || st.cond > 0 || interrupt.aborted) return st.status;
    const t = st.traps.get('ERR');
    if (t && !st.inTrap && (!st.frames.length || st.opts.errtrace)) { const s = st.status; st.inTrap = true; try { await this.runText(st, t); } finally { st.inTrap = false; } st.status = s; }
    if (st.opts.errexit) throw new Jump('exit', st.status);
    return st.status;
  }

  async compound(st, n) {
    if (!n.rd?.length) { await this.inner(st, n); if (n.k === 'sub' || n.k === 'arith' || n.k === 'cond') await this.failed(st); return st.status; }
    let undo;
    st.line = n.line;
    try { undo = await this.redirect(st, n.rd); } catch (e) { if (!e.redirect) throw e; this.complain(st, e.message); st.status = 1; return this.failed(st); }
    try { await this.inner(st, n); } finally { undo(); }
    await this.tidy(st);
    if (n.k === 'sub' || n.k === 'arith' || n.k === 'cond') await this.failed(st);
    return st.status;
  }
  async inner(st, n) {
    st.line = n.line;
    switch (n.k) {
      case 'group': return this.list(st, n.body);
      case 'sub': return (st.status = await this.subshell(st, n.body));
      case 'if': {
        for (const c of n.clauses) { st.cond++; try { await this.list(st, c.cond); } finally { st.cond--; } if (st.status === 0) return this.list(st, c.body); }
        if (n.otherwise) return this.list(st, n.otherwise);
        return (st.status = 0);
      }
      case 'while': {
        let last = 0; const input = st.fds.get(0); const was = input?.loop;
        // A program inside "while read x; do ...; done" must not swallow the list that the loop reads
        if (input && reads(n.cond)) input.loop = true;
        try {
          await this.loop(st, async () => { st.cond++; try { await this.list(st, n.cond); } finally { st.cond--; } return (st.status === 0) !== n.until; }, async () => { last = await this.list(st, n.body); }, null, () => { last = 0; });
        } finally { if (input) input.loop = was; }
        return (st.status = last);
      }
      case 'for': {
        const words = n.words ? await this.expand.words(st, n.words) : [...st.params]; let i = 0;
        let last = 0;
        await this.loop(st, async () => { if (i >= words.length) return false; if (st.opts.xtrace) this.trace(st, `for ${n.name} in ${n.words ? n.words.map(wordText).join(' ') : '"$@"'}`); st.set(n.name, words[i++]); return true; }, async () => { last = await this.list(st, n.body); }, null, () => { last = 0; });
        return (st.status = last);
      }
      case 'cfor': {
        let last = 0; const calc = async (e) => { const t = await this.expand.string(st, e); return t.trim() ? this.expand.calc(st, t) : 1n; };
        await calc(n.init);
        await this.loop(st, async () => (await calc(n.cond)) !== 0n, async () => { last = await this.list(st, n.body); }, () => calc(n.step), () => { last = 0; });
        return (st.status = last);
      }
      case 'case': {
        const { t: value } = await this.expand.one(st, n.word); st.status = 0; let through = false;
        if (st.opts.xtrace) this.trace(st, `case ${value} in`);
        for (const c of n.items) {
          let hit = through;
          if (!hit) for (const p of c.patterns) if (matches(value, await this.expand.pattern(st, p), { ext: true, nocase: st.shopt.nocasematch })) { hit = true; break; }
          if (!hit) continue;
          through = false; st.status = 0; await this.list(st, c.body);
          if (c.end === ';;') break;
          if (c.end === ';&') through = true;
        }
        return st.status;
      }
      case 'arith': { if (st.opts.xtrace) this.trace(st, `(( ${(await this.expand.string(st, n.expr)).trim()} ))`); const v = await this.expand.arith(st, n.expr).catch((e) => { if (!(e instanceof ShellError) || e.code === 127) throw e; this.complain(st, `((: ${e.message}`); return 0n; }); return (st.status = v ? 0 : 1); }
      case 'cond': { const r = await condition(this, st, n.expr); return (st.status = r === 2 ? 2 : r ? 0 : 1); }
      default: throw new Error(`unknown command ${n.k}`);
    }
  }
  async loop(st, again, body, step, reset) {
    st.loops++;
    try {
      while (await again()) {
        this.heed(st);
        try { await body(); } catch (e) {
          if (!(e instanceof Jump) || (e.kind !== 'break' && e.kind !== 'continue')) throw e;
          reset(); st.status = 0;
          if (e.value > 1 && st.loops > 1) { e.value--; throw e; }
          if (e.kind === 'break') break;
        }
        if (step) await step();
        const w = breathe(); if (w) await w;
        this.heed(st);
        if (this.pending?.length && !st.level) await this.runPending(st);
      }
    } finally { st.loops--; }
  }
  /** ( ... ), a stage of a pipe or $( ): runs in a copy. @returns the exit code */
  async subshell(st, body, prepare) {
    const s = st.fork(); prepare?.(s);
    s.bashpid = st.pid + 1000 * s.level + (++nextPid);
    let code;
    try { if (typeof body === 'function') await body(s); else await this.exec(s, body); code = s.status; } catch (e) { code = this.ending(s, e); }
    return this.finish(s, code);
  }
  async capture(st, p) {
    const only = p.body.items.length === 1 && !p.body.items[0].bg ? p.body.items[0].node : null;
    if (only?.k === 'simple' && !only.words.length && !only.as.length && only.rd.length === 1 && only.rd[0].op === '<') {
      const f = await this.expand.string(st, only.rd[0].word);
      try { st.subStatus = 0; return trimEnd(fs.readFileSync(path.resolve(st.cwd, f))); } catch (e) { this.complain(st, `${f}: ${problem(e)}`); st.subStatus = 1; return ''; }
    }
    const into = new Collector();
    st.subStatus = await this.subshell(st, p.body, (s) => { s.fds.set(1, into); if (!s.shopt.inherit_errexit && !s.opts.posix) s.opts.errexit = false; s.tracing = (s.tracing ?? 1) + 1; });
    await into.alone();
    this.heed(st);
    st.status = st.subStatus;
    return trimEnd(into.bytes());
  }
  /** <(...) and >(...) as a file name. The first is ready before the command starts; the second runs when it has ended.
   * For a command that reads as it goes (`st.follows`), and `tee`, the name stands for a pipe and both run at once. */
  async substitute(st, p) {
    const f = path.join(os.tmpdir(), `.harbour-${process.pid}-${++nextPid}`);
    this.temps.push(f);
    const reads = p.dir === '<';
    if (st.follows && (st.follows === 'tee') !== reads) {
      fs.writeFileSync(f, '');
      const [reader, writer] = pipe(); const mine = reads ? reader : writer; const its = reads ? writer : reader;
      const run = this.subshell(st, p.body, (s) => { s.fds.set(reads ? 1 : 0, its); }).finally(() => its.drop());
      run.catch(() => {});
      piped.set(f, mine);
      // Nobody reads any more. In a tab a writer is stopped by us, so we don't leave before that
      st.piped.push(async () => { piped.delete(f); mine.drop(); if (!reads) await run; else if (copies) await within(300, run); });
    } else if (reads) {
      const out = new FileStream(f, 'w'); out.held = 0; // files are memory in a tab
      await this.subshell(st, p.body, (s) => { s.fds.set(1, out); });
      out.drop();
    } else {
      fs.writeFileSync(f, '');
      this.after(st, async () => { const input = new FileStream(f, 'r'); await this.subshell(st, p.body, (s) => { s.fds.set(0, input); }); input.drop(); });
    }
    return f;
  }

  async pipeline(st, n) {
    const begun = performance.now(); const cpu = process.cpuUsage();
    if (n.neg) st.cond++;
    let codes;
    try {
      if (n.cmds.length === 0) codes = [0];
      else if (n.cmds.length === 1) codes = [await this.exec(st, n.cmds[0])];
      else {
        const links = n.cmds.slice(1).map(() => pipe());
        const stage = async (c, i) => {
          const prepare = (s) => {
            if (i > 0) s.fds.set(0, links[i - 1][0]);
            if (i < links.length) { s.fds.set(1, links[i][1]); if (n.both[i]) s.fds.set(2, links[i][1]); }
          };
          const last = i === n.cmds.length - 1;
          try {
            if (last && st.shopt.lastpipe) { const old = st.fds; st.fds = new Map(old); prepare(st); try { return await this.exec(st, c); } finally { st.fds = old; } }
            return await this.subshell(st, c, prepare);
          } finally { if (i > 0) links[i - 1][0].drop(); if (i < links.length) links[i][1].drop(); }
        };
        codes = await Promise.all(n.cmds.map(stage));
        st.pipestatus = codes;
      }
    } finally { if (n.neg) st.cond--; }
    let code = codes.at(-1);
    if (st.opts.pipefail) for (const c of codes) if (c) code = c;
    if (n.time) {
      const real = (performance.now() - begun) / 1000; const c = process.cpuUsage(cpu);
      const f = (s) => (n.time.p ? s.toFixed(2) : `${Math.floor(s / 60)}m${(s % 60).toFixed(3)}s`); const sep = n.time.p ? ' ' : '\t';
      this.say(st, `${n.time.p ? '' : '\n'}real${sep}${f(real)}\nuser${sep}${f(c.user / 1e6)}\nsys${sep}${f(c.system / 1e6)}\n`);
    }
    st.status = n.neg ? (code ? 0 : 1) : code;
    if (n.neg || n.cmds.length < 2) return st.status;
    return this.failed(st);
  }

  // Redirection
  /** Changes where a command reads and writes. @returns what puts it back */
  async redirect(st, list) {
    const old = st.fds; const opened = [];
    st.fds = new Map(old);
    const undo = () => { st.fds = old; for (const s of opened) s.drop(); };
    const wrong = (message) => Object.assign(new ShellError(message), { redirect: true });
    try {
      for (const r of list) {
        const put = (n, s, fresh = true) => { if (fresh) opened.push(s); st.fds.set(n, s); };
        const input = r.op[0] === '<'; let fd = r.fd ?? (input ? 0 : 1);
        if (r.varName) { fd = 10; while (st.fds.has(fd)) fd++; if (!(r.word && (await this.expand.string(st, r.word)) === '-')) st.set(r.varName, String(fd)); else fd = Number(st.get(r.varName)); }
        if (r.op === '<<') { put(fd, new Text(encode(await this.expand.string(st, r.body)))); continue; }
        if (r.op === '<<<') { put(fd, text(`${await this.expand.string(st, r.word)}\n`)); continue; }
        if (r.word.length === 1 && r.word[0].t === 'proc') { // read from or write to a command that runs beside this one
          const p = r.word[0]; const [reader, writer] = pipe(); const mine = p.dir === '<' ? reader : writer; const its = p.dir === '<' ? writer : reader;
          const run = this.subshell(st, p.body, (s) => { s.fds = new Map(old); s.fds.set(p.dir === '<' ? 1 : 0, its); }).finally(() => its.drop());
          if (p.dir === '>') this.after(st, () => (list.permanent ? undefined : run)); if (p.dir === '>') (this.sinks ??= []).push({ run, mine });
          put(fd, mine); continue;
        }
        const names = await this.expand.words(st, [r.word]);
        if (names.length !== 1) throw wrong(`${show(r.word)}: ambiguous redirect`);
        const name = names[0];
        if (r.op === '>&' || r.op === '<&') {
          if (name === '-') { st.fds.delete(fd); continue; }
          const m = /^(\d+)(-?)$/.exec(name);
          if (m) { const from = st.fds.get(Number(m[1])); if (!from) throw wrong(`${m[1]}: Bad file descriptor`); put(fd, from, false); if (m[2]) st.fds.delete(Number(m[1])); continue; }
          if (r.op === '<&' || r.fd !== null) throw wrong(`${name}: ambiguous redirect`);
        }
        const both = r.op === '&>' || r.op === '&>>' || r.op === '>&';
        let s;
        const special = { '/dev/stdin': 0, '/dev/stdout': 1, '/dev/stderr': 2 }[name] ?? /^\/dev\/fd\/(\d+)$/.exec(name)?.[1];
        if (name === '/dev/null') { s = new Nothing(); opened.push(s); } else if (special !== undefined) { s = st.fds.get(Number(special)); if (!s) throw wrong(`${name}: No such file or directory`); } else if (/^\/dev\/(tcp|udp)\//.test(name)) throw wrong(`${name}: Harbour's bash can't open network connections`);
        else {
          const file = path.resolve(st.cwd, name);
          if (name === '') throw wrong(': No such file or directory');
          if (st.opts.noclobber && (r.op === '>' || r.op === '&>') && fs.existsSync(file) && fs.statSync(file).isFile()) throw wrong(`${name}: cannot overwrite existing file`);
          const flags = r.op === '<' ? 'r' : r.op === '<>' ? (fs.existsSync(file) ? 'r+' : 'w+') : r.op.endsWith('>>') ? 'a' : 'w';
          try { s = new FileStream(file, flags); } catch (e) { throw wrong(`${name}: ${problem(e)}`); }
          if (r.op === '<>') s.both = true;
          opened.push(s);
        }
        st.fds.set(fd, s); if (both) st.fds.set(2, s);
      }
    } catch (e) { undo(); throw e; }
    undo.keepAll = () => {};
    return undo;
  }

  // Simple commands
  trace(st, s) { this.say(st, `${(st.get('PS4') ?? '+ ').replace(/^(.)/, (c) => c.repeat(st.tracing ?? 1))}${s}\n`); }
  async assign(st, a) {
    if (a.array) { await declareAssign(this, st, a); return null; }
    const v = await this.expand.string(st, a.value, { assign: true });
    if (a.sub) st.setElement(a.name, await this.expand.key(st, a.name, a.sub), v, a); else st.set(a.name, v, a);
    return v;
  }
  /** Goes no further in a line that Ctrl+C has ended. */
  heed(st) { if (interrupt.aborted && st.cleaning !== interrupt.hits) throw stopped(); }
  /** After a program. One that Ctrl+C ended ends the line, or the script, unless that has a trap for it. */
  died(st, r) {
    if (r.signal !== 'SIGINT' || st.traps.get('SIGINT')) return;
    if (!st.interactive) throw new Jump('exit', 130);
    hit(true); throw stopped();
  }
  async simple(st, n) {
    if (halt.on) await never();
    this.heed(st);
    st.line = n.line; st.subStatus = null;
    const failSoft = (e) => { this.complain(st, e.message); st.status = 1; return this.failed(st); };
    // What it is called with
    const words = []; let argv;
    const piping = []; st.piped = piping; st.follows = follows(n.words);
    if (n.words.some((w) => w[0]?.t === 'assign')) for (const w of n.words) { if (w[0]?.t === 'assign') words.push(w[0].a); else words.push(...await this.expand.words(st, [w])); } else words.push(...await this.expand.words(st, n.words));
    argv = words; st.follows = null;
    if (!argv.length) {
      let undo; if (n.rd.length) { try { undo = await this.redirect(st, n.rd); } catch (e) { if (!e.redirect) throw e; return failSoft(e); } undo(); }
      for (const a of n.as) { const v = await this.assign(st, a); if (st.opts.xtrace) this.trace(st, `${a.name}${a.sub ? `[${await this.expand.string(st, a.sub)}]` : ''}${a.append ? '+' : ''}=${v === null ? `(${(a.array).map((i) => wordText(i.value)).join(' ')})` : traced(v)}`); }
      st.status = st.subStatus ?? 0;
      if (n.as.length) st.lastArg = '';
      await this.tidy(st);
      this.heed(st);
      return this.failed(st);
    }
    const name = argv[0];
    let target = this.find(st, name);
    // NAME=value before a command is only for that command
    const extra = new Map(); const kept = [];
    if (n.as.length) {
      for (const a of n.as) {
        if (a.array || a.sub) { await this.assign(st, a); continue; }
        let v = await this.expand.string(st, a.value, { assign: true }); if (a.append) v = (st.get(a.name) ?? '') + v;
        if (st.vars.get(a.name)?.r) { this.complain(st, `${a.name}: readonly variable`); st.status = 1; return this.failed(st); }
        if (st.opts.xtrace) this.trace(st, `${a.name}=${traced(v)}`);
        extra.set(a.name, v); kept.push([a.name, st.vars.get(a.name)]); st.vars.set(a.name, { v, x: true });
      }
    }
    if (extra.has('PATH')) target = this.find(st, name);
    if (st.opts.xtrace) this.trace(st, argv.map((a) => (typeof a === 'string' ? traced(a) : `${a.name}${a.append ? '+' : ''}=${a.array ? '(...)' : traced(wordText(a.value))}`)).join(' '));
    let undo = null;
    const permanent = name === 'exec' && target.kind === 'builtin';
    try {
      if (n.rd.length) { if (permanent) n.rd.permanent = true; try { undo = await this.redirect(st, n.rd); } catch (e) { if (!e.redirect) throw e; if (target.special && st.opts.posix) throw new Jump('exit', 1); return await failSoft(e); } if (permanent && argv.length === 1) undo = null; }
      const last = argv.at(-1); st.command = argv.map((a) => (typeof a === 'string' ? a : a.name)).join(' ');
      if (kept.length && target.kind === 'function') for (const [k] of kept) st.vars.get(k).x = true;
      st.status = await this.call(st, target, argv);
      if (typeof last === 'string') st.lastArg = last;
    } finally {
      undo?.();
      for (const done of piping) await done();
      for (const [k, v] of kept.reverse()) if (!(target.special && st.opts.posix)) { if (v) st.vars.set(k, v); else st.vars.delete(k); }
    }
    if (this.later.length) await this.tidy(st);
    st.pipestatus = [st.status];
    this.heed(st);
    return this.failed(st);
  }

  /** What a name means here: a function, a builtin, one of our own or the library's commands, or a program. */
  find(st, name, options) {
    const t = this.lookup(st, name, options);
    // In a job, what waits or goes on is a program as on other computers, so that `pgrep` finds it and `kill` reaches it
    if (st.job && t.kind === 'quick' && LASTS.has(path.basename(name)) && t.file && isRunnable(path.resolve(st.cwd, t.file))) return { kind: 'program', name, file: path.resolve(st.cwd, t.file), shown: t.shown };
    return t;
  }
  lookup(st, name, { functions = true, builtin = true } = {}) {
    if (functions && st.funcs.has(name)) return { kind: 'function', name };
    if (builtin && Object.hasOwn(builtins, name) && !st.disabled?.has(name)) return { kind: 'builtin', name, special: SPECIAL.has(name) };
    let file = null; let base = name;
    if (name.includes('/')) {
      const f = path.resolve(st.cwd, name); base = path.basename(name);
      if (!SYSTEM.has(path.dirname(f)) || (isRunnable(f) && !this.inside(base))) return { kind: 'program', name, file: f };
      file = f;
      // A script may name `curl` by where it is on other computers. Ours is a program only, so it is that one.
      if (base === 'curl' && !isRunnable(f) && isRunnable(path.join(ownBin, base))) return { kind: 'program', name, file: path.join(ownBin, base), shown: f };
    } else {
      for (const f of onPath(name, st.get('PATH'), st.cwd)) { file = path.resolve(st.cwd, f); const d = path.dirname(file); if (!SYSTEM.has(d) && d !== ownBin) return { kind: 'program', name, file, shown: f }; if (this.inside(base) && !(d === ownBin && PROGRAM_FIRST.has(base))) return { ...this.inside(base), name, file, shown: f }; return { kind: 'program', name, file, shown: f }; }
    }
    // In a job, what waits or goes on is a program as on other computers, so that `pgrep` finds it and `kill` reaches it
    // echo and a few others are programs on any other computer too, so `exec echo` and `env echo` find them
    return this.inside(base) ? { ...this.inside(base), name: base, file } : !builtin && BOTH.has(base) ? { kind: 'builtin', name: base } : { kind: 'missing', name, file };
  }
  inside(name) { return name === 'bash' || name === 'sh' || name === 'dash' ? { kind: 'shell' } : Object.hasOwn(quick, name) ? { kind: 'quick' } : hasLibrary(name) ? { kind: 'library' } : null; }

  /** Runs a command that find() found. @returns its exit code */
  async call(st, t, argv) {
    try {
      switch (t.kind) {
        case 'function': return await this.callFunction(st, st.funcs.get(t.name), t.name, argv.slice(1));
        case 'builtin': return (await builtins[t.name](this, st, argv.slice(1), t.name)) ?? 0;
        case 'quick': if (argv[1] === '--version') { await this.print(st, `${t.name} (Harbour's bash, for GNU ${t.name})\n`); return 0; } return (await quick[t.name](this, st, argv.slice(1), t)) ?? 0;
        case 'library': return await runLibrary(this, st, t, argv.slice(1));
        case 'shell': return await this.nestedShell(st, argv);
        case 'program': return await this.program(st, t, argv);
        default: return this.missing(st, t.name);
      }
    } catch (e) {
      if (e instanceof ShellError && !e.fatal) { this.complain(st, e.message); return e.code; }
      if (e instanceof PipeClosed && t.kind !== 'function' && !(t.kind === 'builtin' && RUNNERS.has(t.name))) { if (!st.level) return 141; throw e; }
      if (e?.code === 'ENOBUFS') { this.complain(st, `${t.name}: ${e.message}`); return 2; }
      if (e?.code === 'EBADF' && t.kind === 'builtin') { this.complain(st, `${t.name}: write error: Bad file descriptor`); return 1; }
      throw e;
    }
  }
  missing(st, name) {
    if (st.get('PATH') === undefined && !name.includes('/')) this.complain(st, `${name}: No such file or directory`);
    else if (CANT[name]) this.complain(st, `${name}: command not found (${name} can't work in Harbour OS: nothing native runs here)`);
    else this.complain(st, `${name}: ${name.includes('/') ? 'No such file or directory' : 'command not found'}`);
    return 127;
  }
  async callFunction(st, f, name, args) {
    if (st.calls.length > 2500) throw new ShellError(`${name}: maximum function nesting level exceeded (2500)`, 1, { fatal: true });
    await null;
    const params = st.params; const loops = st.loops; const { source } = st;
    st.params = args; st.loops = 0; st.frames.push(new Map()); st.calls.push({ name, line: st.line, source: f.source }); 
    try { await this.exec(st, f.body); } catch (e) { if (!(e instanceof Jump) || e.kind !== 'return') throw e; st.status = e.value; } finally {
      const t = st.traps.get('RETURN'); if (t && st.opts.functrace) await this.runText(st, t);
      st.params = params; st.loops = loops; st.calls.pop(); st.leave(); st.source = source;
    }
    return st.status;
  }
  async nestedShell(st, argv) {
    const { runShell } = await import('./main.js');
    return runShell(argv, { env: st.environment(), cwd: st.cwd, fds: new Map([...st.fds].filter(([n]) => n < 10)), nested: true });
  }
  /** For what can't take a pipe by a file's name: puts all of it in the file first. */
  async spill(args) {
    for (const a of args) if (piped.has(a)) for (let b, size = 0; (b = await piped.get(a).read());) { holdable(size += b.length); fs.appendFileSync(a, b); }
  }
  async program(st, t, argv, { onStart, detached, stays } = {}) {
    const { file, name } = t;
    let stat; try { stat = fs.statSync(file); } catch (e) { this.complain(st, `${name}: ${problem(e)}`); return e.code === 'ENOENT' ? 127 : 126; }
    if (stat.isDirectory()) { this.complain(st, `${name}: Is a directory`); return 126; }
    if (!(stat.mode & 0o111)) { this.complain(st, `${name}: Permission denied`); return 126; }
    let run = file; let args = argv; let { fds } = st;
    // A command of ours reads `/dev/stdin` as it comes, so one `<( )` can be handed to it that way
    const through = argv.filter((a) => piped.has(a));
    if (through.length === 1 && path.dirname(file) === ownBin) { args = argv.map((a) => (a === through[0] ? '/dev/stdin' : a)); fds = new Map(fds).set(0, piped.get(through[0])); } else await this.spill(through);
    const first = firstLine(file);
    if (first.empty) return 0;
    if (first.how === 'shell' || (first.how === 'none')) return this.nestedShell(st, ['bash', ...(first.args ?? []), t.shown ?? name, ...argv.slice(1)]);
    if (first.line && !isRunnable(first.line[0])) { // the interpreter isn't where the script says: use the one we have
      const by = this.find(st, first.name, { functions: false, builtin: false });
      if (by.kind === 'missing') { this.complain(st, `${name}: ${first.line[0]}: bad interpreter: No such file or directory`); return 126; }
      args = [first.name, ...first.args, file, ...argv.slice(1)];
      if (by.kind !== 'program') return this.call(st, by, args);
      run = by.file;
    }
    const env = st.environment(); env._ = file;
    const r = await start(run, args, { cwd: st.cwd, env, fds, onStart, detached, stays });
    if (halt.on) await never();
    if (r.error) { this.complain(st, `${name}: ${fs.existsSync(st.cwd) ? problem(r.error) : 'the current folder no longer exists'}`); return r.error.code === 'ENOENT' ? 127 : 126; }
    if (r.signal && r.signal !== 'SIGINT' && r.signal !== 'SIGPIPE' && !onStart) {
      const say = { SIGTERM: 'Terminated', SIGKILL: 'Killed', SIGSEGV: 'Segmentation fault', SIGABRT: 'Aborted', SIGHUP: 'Hangup' }[r.signal];
      if (say && !st.level) this.say(st, `${st.source ?? st.name}: line ${st.line}: ${String(process.pid).padStart(5)} ${say.padEnd(23)} ${argv.map(traced).join(' ')}\n`);
    }
    this.died(st, r);
    return r.code;
  }

  // Jobs
  /** cmd & : a program of its own, so that it lives on when this shell has ended. It is `detached`, which gives it a group
   * of its own: a Ctrl+C at the terminal is for what runs in front, and a runtime ends what is on a terminal with that. */
  async background(st, node, words) {
    const s = st.fork(); s.level = st.level; s.job = true; if (!node.rd?.some((r) => r.op[0] === '<' && (r.fd ?? 0) === 0)) s.fds.set(0, new Nothing());
    let known; const pid = new Promise((r) => { known = r; });
    const canPass = (f) => !f || f.nothing || (f.fd !== undefined && f.fd <= 2) || (f.fd !== undefined && !copies);
    const name = node.k === 'simple' && node.words[0]?.length === 1 && node.words[0][0].t === 'lit' ? node.words[0][0].v : null;
    const t = name && !node.as.some((a) => a.array) ? this.find(s, name) : null;
    let done;
    if (t?.kind === 'program' && firstLine(t.file).how === 'program' && canPass(s.fds.get(1)) && canPass(s.fds.get(2)) && (!copies || node.rd.every((r) => r.op === '>&' || (r.word && wordText(r.word) === '/dev/null')))) {
      s.traps = new Map();
      done = (async () => {
        const run = this.program; const me = Object.create(this); me.program = (a, b, c) => run.call(this, a, b, c, { onStart: known, stays: true, detached: true });
        try { return await me.simple(s, node); } catch (e) { return this.ending(s, e); }
      })();
    } else {
      const f = path.join(os.tmpdir(), `.harbour-job-${process.pid}-${++nextPid}`);
      const data = { node, vars: [...s.vars].map(([k, v]) => [k, v.arr ? { ...v, arr: [...v.arr] } : v]), funcs: [...s.funcs], opts: s.opts, shopt: s.shopt, params: s.params, name: s.name, source: s.source, cwd: s.cwd, line: s.line, pid: s.pid, aliases: [...s.aliases], level: st.level + 1, fromC: s.fromC, traps: [...s.traps] };
      fs.writeFileSync(f, JSON.stringify(data), { mode: 0o600 });
      // When all it prints goes to files, it must not hold on to our output: whoever started us may be waiting for its end
      const goes = (n) => node.rd?.some((r) => r.op[0] !== '<' && (r.op[0] === '&' || (r.fd ?? 1) === n)); const own = new Map(s.fds); for (const n of [1, 2]) if (goes(n)) own.set(n, new Nothing());
      done = start(process.execPath, ['node', process.argv[1], '--harbour-job', f], { cwd: s.cwd, env: s.environment(), fds: own, onStart: known, stays: true, detached: true }).then((r) => r.code);
    }
    const job = { id: (st.jobs.at(-1)?.id ?? 0) + 1, text: words, state: 'Running' };
    job.done = done.then((c) => { job.code = c; job.state = c ? `Exit ${c}` : 'Done'; known(0); return c; });
    job.pid = await pid; if (!job.pid) job.pid = process.pid + 1000 + ++nextPid;
    st.jobs.push(job); st.lastBg = job.pid; st.status = 0;
    if (st.interactive) this.say(st, `[${job.id}] ${job.pid}\n`);
    return 0;
  }
}

/** The command, if it reads a file from front to back and so can be given a pipe for one. Not when the file is a script. */
const FOLLOWERS = new Set(['awk', 'base64', 'cat', 'cut', 'egrep', 'fgrep', 'grep', 'head', 'nl', 'rev', 'sed', 'tee', 'uniq']);
const follows = (words) => { const name = words[0] && wordText(words[0]); return FOLLOWERS.has(name) && !(/^([ef]?grep|sed|awk)$/.test(name) && words.some((w) => /^(-[a-zA-Z]*f|--file)/.test(wordText(w)))) ? name : null; };
/** Waits for it, but not longer than this. */
const within = (ms, promise) => { let timer; return Promise.race([promise, new Promise((r) => { timer = setTimeout(r, ms); })]).finally(() => clearTimeout(timer)); };
const LASTS = new Set(['cat', 'sleep', 'tail', 'yes']);
const SPECIAL = new Set([':', '.', 'source', 'break', 'continue', 'eval', 'exec', 'exit', 'export', 'readonly', 'return', 'set', 'shift', 'times', 'trap', 'unset']);
const BOTH = new Set(['echo', 'printf', 'test', '[', 'true', 'false', 'pwd', 'kill']);
const RUNNERS = new Set(['eval', '.', 'source', 'command', 'builtin', 'exec']);
export const traced = (s) => (s === '' ? "''" : /^[\w@%+=:,./-]+$/.test(s) ? s : quoteSingle(s));
/** A word roughly as it was written, for messages. */
const show = (w) => w.map((p) => (p.t === 'par' ? `$${p.name}` : p.t === 'dq' ? `"${show(p.p)}"` : p.v ?? '')).join('');
const trimEnd = (b) => { let e = b.length; while (e && b[e - 1] === 10) e--; const s = decode(b.subarray(0, e)); return s.includes('\0') ? s.replace(/\0/g, '') : s; };
/** Whether a loop's condition is what reads the input: `while read x`. */
const reads = (l) => l.items.some(({ node }) => { const go = (n) => (n.k === 'simple' ? n.words.some((w) => ['read', 'mapfile', 'readarray'].includes(wordText(w))) : n.k === 'andor' ? go(n.first) || n.rest.some((r) => go(r.node)) : n.k === 'pipe' ? n.cmds.some(go) : false); return go(node); });
