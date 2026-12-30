// bash and sh: reads the arguments, then runs a line, a script or what is typed. Built from canon/packs/shell-commands.md (bash).
import fs from 'node:fs';
import path from 'node:path';
import { Shell, problem } from './shell.js';
import { ShellSyntaxError, parseAll } from './parse.js';
import { Jump, SET_LETTERS, SET_NAMES, SHOPT_NAMES, VERSION, ShellError } from './state.js';
import { hearClosing, Inherited } from './streams.js';
import { halt, inFront, running, stopAll } from './programs.js';
import { interrupt, hit } from './interrupt.js';
import { keyboard, CANCELLED } from './keyboard.js';
import { decode, encode } from './text.js';
import { prompt } from './expand.js';

/** @param {string[]} argv the name, then the arguments @returns {Promise<number>} the exit code */
/** How many shells of this process are at a prompt. A nested one has no signal handler of its own: `bash -c bash`. */
let talking = 0;
export async function runShell(argv, { env, cwd, fds, nested = false }) {
  const sh = new Shell({ nested }); const st = sh.state;
  st.fds = fds; if (cwd) st.cwd = cwd;
  const isSh = /(^|\/|-)(sh|dash)$/.test(argv[0]); const name = argv[0].replace(/^-/, ''); st.name = name;
  let command = false; let login = argv[0][0] === '-'; let interactive = false; let fromStdin = false; let norc = false; let i = 1;
  const say = (s) => fds.get(2)?.write(encode(s));
  for (; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--' || a === '-') { i++; break; }
    if (a.startsWith('--')) {
      if (a === '--login') login = true; else if (a === '--norc' || a === '--noprofile') norc = true; else if (a === '--posix') st.opts.posix = true; else if (a === '--noediting' || a === '--verbose' || a === '--debugger') continue; else if (a === '--rcfile' || a === '--init-file') i++; else if (a === '--version') { await fds.get(1).write(encode(`GNU bash, version ${VERSION} (x86_64-pc-linux-gnu)\nThis is Harbour's bash, written in JavaScript, which behaves as that version does.\n`)); return 0; } else if (a === '--help') { await fds.get(1).write(encode(`usage: ${name} [-l] [-abefhkmnptuvxBCEHPT] [-o option] [-c command [name [arg ...]] | file [arg ...]]\n`)); return 0; } else { say(`${name}: ${a}: invalid option\n`); return 2; }
      continue;
    }
    if (!/^[-+]./.test(a)) break;
    for (const c of a.slice(1)) {
      if (c === 'c') command = true; else if (c === 'l') login = true; else if (c === 'i') interactive = true; else if (c === 's') fromStdin = true;
      else if (c === 'o' || c === 'O') { const n = argv[++i]; if (c === 'O' ? !SHOPT_NAMES.includes(n) : !SET_NAMES.includes(n)) { say(`${name}: ${n}: invalid ${c === 'O' ? 'shell option' : 'option'} name\n`); return 2; } if (c === 'O') st.shopt[n] = a[0] === '-'; else st.opts[n] = a[0] === '-'; } else if (SET_LETTERS[c]) st.opts[SET_LETTERS[c]] = a[0] === '-'; else { say(`${name}: ${a[0]}${c}: invalid option\n`); return 2; }
    }
  }
  if (isSh) { st.opts.posix = true; st.shopt.expand_aliases = true; }
  const rest = argv.slice(i);
  if (command && !rest.length) { say(`${name}: -c: option requires an argument\n`); return 2; }
  st.inherit(env);
  for (const [n, text] of st.inherited ?? []) { try { const f = parseAll(`${n} ${text}`).items[0].node; st.funcs.set(n, { body: f.body, text: f.text, x: true, source: 'environment' }); } catch { /* not a function */ } }
  if (!nested) catchSignals(sh, st);
  if (login) st.shopt.login_shell = true;
  if (login && !norc) {
    const files = ['/etc/profile']; const home = st.get('HOME'); if (home && !isSh) { const f = ['.bash_profile', '.bash_login', '.profile'].map((x) => path.join(home, x)).find((x) => fs.existsSync(x)); if (f) files.push(f); } else if (home) files.push(path.join(home, '.profile'));
    for (const f of files) if (fs.existsSync(f)) { const s = st.source; st.source = f; st.sourcing = 1; try { await sh.runText(st, decode(fs.readFileSync(f))); } catch (e) { if (e instanceof Jump && e.kind === 'exit') return sh.finish(st, e.value); if (e instanceof ShellError) sh.complain(st, e.message); else if (!(e instanceof Jump)) throw e; } st.sourcing = 0; st.source = s; st.status = 0; }
  }
  if (!isSh && !interactive && st.get('BASH_ENV') && fs.existsSync(st.get('BASH_ENV'))) { st.source = st.get('BASH_ENV'); await sh.runText(st, decode(fs.readFileSync(st.source))); st.source = undefined; }
  if (command) {
    st.fromC = true; st.vars.set('BASH_EXECUTION_STRING', { v: rest[0] }); if (rest.length > 1) { st.name = rest[1]; st.params = rest.slice(2); }
    if (st.opts.verbose) say(`${rest[0]}\n`);
    return sh.runAll(st, rest[0], { label: '-c: ' });
  }
  if (rest.length && !fromStdin) {
    let file = path.resolve(st.cwd, rest[0]); let text;
    if (!fs.existsSync(file) && !rest[0].includes('/')) for (const d of (st.get('PATH') ?? '').split(':')) if (fs.existsSync(path.join(d, rest[0]))) { file = path.join(d, rest[0]); break; }
    if (/^\/dev\/(stdin|fd\/0)$/.test(rest[0])) text = decode(await fds.get(0).all()); else try { if (fs.statSync(file).isDirectory()) { say(`${rest[0]}: ${rest[0]}: Is a directory\n`); return 126; } text = decode(fs.readFileSync(file)); } catch (e) { say(`${name}: ${rest[0]}: ${problem(e)}\n`); return e.code === 'ENOENT' ? 127 : 126; }
    if (/^[^\n]{0,80}\0/.test(text)) { say(`${rest[0]}: ${rest[0]}: cannot execute binary file\n`); return 126; }
    st.name = rest[0]; st.script = rest[0]; st.params = rest.slice(1);
    if (st.opts.verbose) say(text);
    return sh.runAll(st, text);
  }
  st.params = rest; st.fromStdin = true;
  const input = fds.get(0);
  if (interactive || input?.isTTY()) { talking++; try { return await talk(sh, st, input); } finally { talking--; } }
  // A script on standard input is read a line at a time, so that its commands can read what follows
  let waiting = ''; let line = 1; let code = 0;
  try {
    for (;;) {
      const l = await input?.until(10); const text = l ? decode(l.bytes) + (l.whole ? '\n' : '') : null;
      if (text !== null) waiting += text;
      if (text !== null && unfinished(waiting)) continue;
      if (waiting) {
        const run = waiting; waiting = '';
        // A program can't be asked how much of a pipe it has read, so it isn't handed the rest of the script
        const was = input?.script; if (input) input.script = true;
        try { await sh.runText(st, run, { line, top: true }); } finally { if (input) input.script = was; }
        line += run.split('\n').length - 1;
      }
      if (text === null) { code = st.status; break; }
    }
  } catch (e) { code = sh.ending(st, e); }
  return sh.finish(st, code);
}
const unfinished = (text) => { if (/(^|[^\\])(\\\\)*\\\n$/.test(text)) return true; try { let warned = false; const p = parseAll(text, { extglob: () => true }); void p; if (/<</.test(text)) { warned = heredocOpen(text); } return warned; } catch (e) { return e instanceof ShellSyntaxError && e.eof; } };
function heredocOpen(text) { for (const m of text.matchAll(/<<(-?)\s*(\\?)(['"]?)([\w.!-]+)\3/g)) { if (text[m.index - 1] === '<' || text[m.index + 2] === '<') continue; const after = text.slice(m.index).split('\n').slice(1); if (!after.some((l) => (m[1] ? l.replace(/^\t+/, '') : l) === m[4])) return true; } return false; }

/** A small shell to type into. The one that people normally type into is the runtime's own. */
async function talk(sh, st, input) {
  st.interactive = true; st.shopt.expand_aliases = true;
  // Typed at a terminal, or piped in. What is piped in is taken a line at a time, so that whatever the line starts,
  // such as another shell, can read the rest.
  const typed = input.fd === 0 && input.isTTY(); if (typed) input.prompted = true;
  const rc = path.join(st.get('HOME') ?? '/', '.bashrc'); if (fs.existsSync(rc)) { try { await sh.runText(st, decode(fs.readFileSync(rc))); } catch (e) { sh.ending(st, e); } }
  let waiting = ''; let line = 1;
  for (;;) {
    const ps = waiting ? prompt(st, st.get('PS2') ?? '> ') : prompt(st, st.get('PS1') ?? '\\s-\\v\\$ ');
    let text;
    try {
      if (typed) text = await keyboard.line(ps);
      else { process.stderr.write(ps); const l = await input?.until(10); text = l ? decode(l.bytes) : null; }
    } catch (e) { if (!(e instanceof Jump) || e.kind !== 'interrupt') throw e; text = CANCELLED; }
    if (text === CANCELLED) { waiting = ''; interrupt.aborted = false; continue; }
    if (text === null) break;
    waiting += `${text}\n`; if (unfinished(waiting)) continue; const run = waiting; waiting = ''; interrupt.aborted = false;
    // A program that the line starts must not be given the lines that follow it: see the script below
    const was = input?.script; if (!typed && input) input.script = true;
    try { await sh.runText(st, run, { line }); } catch (e) { if (e instanceof Jump && e.kind === 'exit') return sh.finish(st, e.value); st.status = e instanceof ShellSyntaxError ? 2 : sh.ending(st, e); } finally { if (input) input.script = was; }
    line += run.split('\n').length - 1;
    if (interrupt.aborted) { interrupt.aborted = false; st.status = 130; process.stderr.write('\n'); }
    if (typed) input.release?.();
  }
  return sh.finish(st, st.status);
}

/** Being stopped stops what we started. A script's own trap comes first. */
function catchSignals(sh, st) {
  let stopping = false; const waiting = []; sh.pending = [];
  sh.interrupted = () => new Promise((r) => waiting.push(r));
  const numbers = { SIGINT: 2, SIGTERM: 15, SIGHUP: 1, SIGQUIT: 3, SIGUSR1: 10, SIGUSR2: 12 };
  const handler = (sig) => async () => {
    if (st.traps.has(sig)) { if (st.traps.get(sig) !== '') { if (sig === 'SIGINT') hit(false); sh.pending.push(sig); if (sig === 'SIGTERM' && running.size) await stopAll(sig); waiting.splice(0).forEach((r) => r(128 + numbers[sig])); if (!running.size) setTimeout(async () => { if (sh.pending.length) { try { await sh.runPending(st); } catch (e) { process.exit(await sh.finish(st, sh.ending(st, e))); } } }, 50); } return; }
    // A program in front decides, and we follow. Without one, a shell that is typed into gives up its line, and a
    // script ends as if it were stopped.
    const front = sig === 'SIGINT' && inFront();
    if (sig === 'SIGINT' && (front || st.interactive || talking)) { if (!process.stdin.isTTY) for (const c of running.values()) if (!c.apart) c.kill(sig); hit(!front); return; }
    if (stopping) return; stopping = true; halt.on = true;
    await stopAll(sig); halt.on = false;
    if (st.traps.get('EXIT')) { st.status = 128 + numbers[sig]; await sh.finish(st, st.status); }
    for (const f of sh.temps) fs.rmSync(f, { force: true });
    process.removeAllListeners(sig); process.kill(process.pid, sig); setTimeout(() => process.exit(128 + numbers[sig]), 100);
  };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, handler(s));
  sh.onTrap = (n, act) => { if (n.startsWith('SIG') && !['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGKILL', 'SIGSTOP'].includes(n) && act !== '-' && !process.listenerCount(n)) { numbers[n] ??= 0; try { process.on(n, handler(n)); } catch { /* it can't be caught */ } } };
}

/** The other half of `cmd &`: carries on with the state that Shell.background wrote down. */
async function job(file, fds) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8')); fs.rmSync(file, { force: true });
  const sh = new Shell(); const st = sh.state;
  Object.assign(st, { opts: d.opts, shopt: d.shopt, params: d.params, name: d.name, source: d.source, cwd: d.cwd, line: d.line, pid: d.pid, level: 0, fromC: d.fromC, fds, bashpid: process.pid, job: true });
  for (const [k, v] of d.vars) st.vars.set(k, v.arr ? { ...v, arr: new Map(v.arr) } : v);
  st.funcs = new Map(d.funcs); st.aliases = new Map(d.aliases); st.traps = new Map(d.traps);
  catchSignals(sh, st); st.interactive = false;
  let code; try { await sh.exec(st, d.node); code = st.status; } catch (e) { code = sh.ending(st, e); }
  return sh.finish(st, code);
}

export async function main(argv0) {
  hearClosing();
  const fds = new Map([0, 1, 2].map((n) => [n, new Inherited(n)])); const args = process.argv.slice(2);
  let code;
  try { if (args[0] === '--harbour-job') code = await job(args[1], fds); else if (args[0] === '--harbour-sh') code = await runShell(['sh', ...args.slice(1)], { env: process.env, fds }); else code = await runShell([argv0, ...args], { env: process.env, fds }); } catch (e) { if (e?.code === 'EPIPE') code = 141; else { fs.writeSync(2, `bash: something went wrong inside Harbour's bash: ${e?.stack ?? e}\n`); code = 70; } }
  process.exit(code);
}
