// The commands of the just-bash library, run inside a script. Built from canon/packs/shell-commands.md (bash) and canon/harbour-os/commands.md.
import { pause } from './interrupt.js';
import path from 'node:path';
import { loaders } from 'harbour:library'; // made by build.js
import { realFiles } from './files.js';
import { Parser } from './parse.js';
import { Collector, holdable, piped, Text } from './streams.js';
import { decode, encode } from './text.js';
import { isRunnable } from './programs.js';

export const hasLibrary = (name) => Object.hasOwn(loaders, name);
/** Where the library's answer differs from the original's without saying so, the program of the same name goes first, if there is one. */
export const PROGRAM_FIRST = new Set('du file tree date diff tar find awk rg seq whoami which readlink rm mv ln chmod touch tac nl comm tr sha256sum base64 xargs gzip gunzip zip unzip'.split(' '));
const NO_LIMIT = new Proxy({}, { get: () => 2 ** 31 - 2, has: () => true });
/** These print a line for a line they read. When their input is slow, the version that is a program of its own takes over, because it prints as it reads. */
const LINE_BY_LINE = new Set(['rg', 'awk', 'cut', 'tr', 'jq', 'nl', 'rev']);
/** These have no program of their own and treat each line by itself, so the library is given some lines at a time. */
const PER_LINE = new Set(['expand', 'unexpand']);
async function byLines(sh, st, command, args, context, give, stdin) {
  let code = 0;
  for (let parts = [], size = 0, more = true; more;) {
    const b = await stdin.read(); more = !!b;
    if (b && b.indexOf(10) < 0) { parts.push(b); holdable(size += b.length); continue; }
    const all = Buffer.concat(b ? [...parts, b] : parts); const end = more ? all.lastIndexOf(10) + 1 : all.length;
    const rest = all.subarray(end); parts = [rest]; size = rest.length;
    if (!end) continue;
    give(all.subarray(0, end));
    const r = await command.execute(args, context());
    if (r.stdout) await pour(sh, st, bytesOf(r));
    if (r.stderr) sh.say(st, r.stderr);
    code = r.exitCode; if (code) break;
  }
  return code;
}
class NeedsInput extends Error {}

/** @param {{name: string, file?: string}} t */
export async function runLibrary(sh, st, t, args) {
  // The library's awk forgets OFS and ORS when they come from -v, and remembers them when a BEGIN sets them
  if (t.name === 'awk') args = args.map((a, i) => (/^-v./.test(a) ? a.slice(2) : args[i - 1] === '-v' ? a : null)).some((a) => /^O[FR]S=/.test(a ?? '')) ? separators(args) : args;
  await sh.spill(args);
  const command = await loaders[t.name]();
  // The library's rg looks at its input even when it is told where to search
  const stdin = t.name === 'rg' && args.filter((x) => x[0] !== '-').length > 1 ? undefined : st.fds.get(0);
  let input = null; let wanted = false;
  const env = new Map(); const exported = {};
  for (const [k, v] of st.vars) if (v.v !== undefined && !v.arr) { env.set(k, v.v); if (v.x) exported[k] = v.v; }
  const context = () => {
    const c = {
      fs: realFiles(() => { if (!input) { wanted = true; throw new NeedsInput(); } return input; }), cwd: st.cwd, env, exportedEnv: exported, limits: NO_LIMIT,
      stdinProvided: !!stdin && !stdin.isTTY(), stdinUnavailable: !stdin || stdin.isTTY(),
      exec: (text, o) => execute(sh, st, text, o), getRegisteredCommands: () => Object.keys(loaders), sleep: async (ms) => { await pause(ms); },
    };
    // Input is only read once a command looks at it. Otherwise `grep x file` would wait for a terminal, and eat a loop's list
    Object.defineProperty(c, 'stdin', { enumerable: false, get() { if (input) return input.toString('latin1'); if (!stdin) return ''; wanted = true; throw new NeedsInput(); } });
    return c;
  };
  let r;
  try { r = await command.execute(args, context()); } catch (e) { if (!wanted) throw e; }
  if (wanted && PER_LINE.has(t.name)) return byLines(sh, st, command, args, context, (b) => { input = b; }, stdin);
  if (wanted) {
    const got = await gather(stdin, LINE_BY_LINE.has(t.name) && t.file && isRunnable(t.file));
    if (!got.all) { stdin.unread(got.bytes); return sh.program(st, { kind: 'program', name: t.name, file: t.file, shown: t.file }, [t.name, ...args]); }
    input = got.bytes;
    r = await command.execute(args, context());
  }
  // An option the library doesn't know may be known to the program of the same name
  if (r.exitCode !== 0 && !r.stdout && t.file && isRunnable(t.file) && /(unrecognized|invalid|unknown|unsupported) option|not (supported|implemented)|invalid (date|argument)|unknown (argument|predicate)/i.test(r.stderr)) { if (input) stdin.unread(input); return sh.program(st, { kind: 'program', name: t.name, file: t.file, shown: t.file }, [t.name, ...args]); }
  if (r.stderr && t.name === 'ls') { sh.say(st, r.stderr); }
  if (r.stdout) await pour(sh, st, bytesOf(r));
  if (r.stderr && t.name !== 'ls') sh.say(st, r.stderr);
  return r.exitCode;
}
const bytesOf = (r) => (r.stdoutKind === 'bytes' || r.stdoutEncoding === 'binary' ? Buffer.from(r.stdout, 'latin1') : encode(r.stdout));
/** Writes a lot, in pieces, so that a reader that has had enough can say so. */
export async function pour(sh, st, b) { for (let i = 0; i < b.length; i += 65536) { const w = sh.print(st, b.subarray(i, i + 65536)); if (w) await w; } }

function separators(args) { const keep = []; let begin = ''; let done = false; for (let i = 0; i < args.length; i++) { const a = args[i]; if (done) { keep.push(a); continue; } const v = a === '-v' ? args[++i] : /^-v./.test(a) ? a.slice(2) : null; if (v !== null) { if (/^O[FR]S=/.test(v)) begin += `${v.slice(0, 3)}="${v.slice(4).replace(/"/g, '\\"')}";`; else keep.push('-v', v); } else if (a === '-F') keep.push(a, args[++i]); else if (a === '-f') return args; else if (a[0] === '-' && a !== '-') keep.push(a); else { keep.push(`BEGIN{${begin}} ${a}`); done = true; } } return keep; }
/** Everything there is to read. With `impatient`, gives up a second after the first of it, if more is still to come. */
async function gather(stdin, impatient) {
  const parts = []; let until = 0; let size = 0;
  for (;;) {
    if (impatient && size > 1 << 20) return { all: false, bytes: Buffer.concat(parts) };
    if (impatient && until) {
      let timer; const late = await Promise.race([stdin.ready().then(() => false), new Promise((r) => { timer = setTimeout(() => r(true), Math.max(0, until - Date.now())); })]); clearTimeout(timer);
      if (late) return { all: false, bytes: Buffer.concat(parts) };
    }
    const b = await stdin.read();
    if (!b) return { all: true, bytes: Buffer.concat(parts) };
    holdable(size += b.length); parts.push(b); until ||= Date.now() + 1000;
  }
}

/** For find -exec and others that run a command for each thing they find. */
async function execute(sh, st, source, o = {}) {
  const out = new Collector(); const err = new Collector();
  const p = new Parser(source, { extglob: () => !!st.shopt.extglob }); const lists = []; for (let l; (l = p.next());) lists.push(l);
  if (o.args?.length) { let n = lists[0]?.items[0]?.node; while (n && n.k !== 'simple') n = n.first ?? n.cmds?.[0]; n?.words.push(...o.args.map((v) => [{ t: 'q', v }])); }
  const code = await sh.subshell(st, async (s) => { for (const l of lists) await sh.list(s, l); }, (s) => {
    s.cwd = path.resolve(st.cwd, o.cwd ?? '.'); s.fds.set(1, out); s.fds.set(2, err); if (o.stdin !== undefined) s.fds.set(0, new Text(Buffer.from(o.stdin, o.stdinKind === 'bytes' ? 'latin1' : 'utf8')));
    for (const [k, v] of Object.entries(o.env ?? {})) s.vars.set(k, { v, x: true });
  });
  return { stdout: out.bytes().toString('latin1'), stderr: decode(err.bytes()), exitCode: code, stdoutKind: 'bytes', stdoutEncoding: 'binary' };
}
