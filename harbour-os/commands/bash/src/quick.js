// Commands that have to work while their input is still coming, or that start other commands.
// The library's versions only begin when everything has been read. Built from canon/packs/shell-commands.md (bash).
import fs from 'node:fs';
import path from 'node:path';
import { constants } from 'node:os';
import { FileStream, moment, Nothing } from './streams.js';
import { decode, encode } from './text.js';
import { interrupt, pause } from './interrupt.js';
import { problem } from './shell.js';
import { runLibrary, pour } from './library.js';
import { start, stopOne, onPath } from './programs.js';
import { grep } from './own/grep.js';
import { sed } from './own/sed.js';
import { sort, uniq, wc, base64 } from './own/lines.js';
import { ls, cp, stat } from './own/files.js';
import { cut, expr, dirname, basename, md5sum, sha1sum, sha256sum, sha512sum, paste, od, fold } from './own/small.js';
import { inventedPath } from './builtins.js';

const library = (sh, st, t, args) => runLibrary(sh, st, t, args);
const open = (st, f) => { if (f === '-' || f === '/dev/stdin') return st.fds.get(0)?.keep() ?? new Nothing(); const file = path.resolve(st.cwd, f); const s = new FileStream(file, 'r'); if (s.fd !== undefined && fs.fstatSync(s.fd).isDirectory()) { s.drop(); throw Object.assign(new Error(), { code: 'EISDIR' }); } return s; };
const say = (sh, st, s) => { sh.say(st, `${s}\n`); };
const write = async (sh, st, b) => { const w = sh.print(st, b); if (w) await w; };
/** Runs what follows, as `env` and `nohup` do: not functions or builtins. */
const run = (sh, st, argv) => sh.call(st, sh.find(st, argv[0], { functions: false, builtin: false }), argv);
export const duration = (s) => { const m = /^(\d+\.?\d*|\.\d+)([smhd]?)$/.exec(s); return s === 'infinity' ? Infinity : m ? Number(m[1]) * { '': 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2]] * 1000 : NaN; };

async function cat(sh, st, args, t) {
  if (args.some((a) => /^-./.test(a) && a !== '-u' && a !== '--')) return library(sh, st, t, args);
  let files = args.filter((a) => a !== '-u' && a !== '--'); if (!files.length) files = ['-']; let code = 0;
  for (const f of files) { let s; try { s = open(st, f); } catch (e) { say(sh, st, `cat: ${f}: ${problem(e)}`); code = 1; continue; } try { for (let b; (b = await s.read());) await write(sh, st, b); } finally { s.drop(); } }
  return code;
}
/** -n 5, -n5, -5, -c 10, --lines=5 for head and tail. Null when there is something here for the library to judge. */
function counts(args, name) {
  const o = { n: '10', files: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]; let m;
    if (a === '--') { o.files.push(...args.slice(i + 1)); break; } if (a === '-' || a[0] !== '-') { if (name === 'tail' && /^\+\d+$/.test(a) && !i) { o.n = a; continue; } o.files.push(a); continue; }
    if ((m = /^-(\d+)([qvfF]*)$/.exec(a))) { o.n = m[1]; o.bytes = false; for (const c of m[2]) o[c] = true; } else if ((m = /^-([qvfFz]*)([nc])(.*)$/.exec(a))) { for (const c of m[1]) o[c] = true; o.n = m[3] || args[++i]; o.bytes = m[2] === 'c'; } else if ((m = /^--(lines|bytes)=(.*)$/.exec(a))) { o.n = m[2]; o.bytes = m[1] === 'bytes'; } else if (/^-[qvfF]+$/.test(a)) for (const c of a.slice(1)) o[c] = true; else if (a === '--quiet' || a === '--silent') o.q = true; else if (a === '--verbose') o.v = true; else if (a === '--follow') o.f = true; else return { bad: a };
  }
  const m = /^([-+]?)(\d+)([kKMG]?)B?$/.exec(o.n ?? ''); if (!m || o.z) return { bad: o.z ? '-z' : null, value: o.n, bytes: o.bytes };
  o.sign = m[1]; o.count = Number(m[2]) * { '': 1, k: 1024, K: 1024, M: 1048576, G: 1073741824 }[m[3]]; return o;
}
function badCounts(sh, st, name, o) { say(sh, st, o.bad ? `${name}: ${o.bad.startsWith('--') ? `unrecognized option '${o.bad}'` : `invalid option -- '${o.bad[1]}'`}\nTry '${name} --help' for more information.` : o.value === undefined ? `${name}: option requires an argument -- '${o.bytes ? 'c' : 'n'}'\nTry '${name} --help' for more information.` : `${name}: invalid number of ${o.bytes ? 'bytes' : 'lines'}: ‘${o.value}’`); return 1; }
async function headOrTail(sh, st, args, name, one) {
  const o = counts(args, name); if (o.count === undefined) return badCounts(sh, st, name, o);
  const files = o.files.length ? o.files : ['-']; const titles = o.v || (files.length > 1 && !o.q); let code = 0; let first = true;
  for (const f of files) {
    let s; try { s = open(st, f); } catch (e) { say(sh, st, e.code === 'EISDIR' ? `${name}: error reading '${f}': Is a directory` : `${name}: cannot open '${f}' for reading: ${problem(e)}`); code = 1; continue; }
    if (titles) { await write(sh, st, `${first ? '' : '\n'}==> ${f === '-' ? 'standard input' : f} <==\n`); first = false; }
    try { if (await one(sh, st, s, o, f)) return 130; } finally { s.drop(); }
  }
  return code;
}
const place = (b, n) => { let i = -1; while (n-- > 0) { i = b.indexOf(10, i + 1); if (i < 0) return -1; } return i + 1; };
const tailFrom = (b, n) => { if (n === 0) return b.length; let i = b.length - (b[b.length - 1] === 10 ? 1 : 0); while (n-- > 0) { i = b.lastIndexOf(10, i - 1); if (i < 0) return 0; if (i === 0 && n > 0) return 0; } return i + 1; };
const head = (sh, st, args) => headOrTail(sh, st, args, 'head', async (_s, _t, s, o) => {
  if (o.sign === '-') { const b = await s.all(); await pour(sh, st, b.subarray(0, o.bytes ? Math.max(0, b.length - o.count) : tailFrom(b, o.count))); return; }
  let left = o.count;
  while (left > 0) {
    const b = await s.read(); if (!b) return;
    if (o.bytes) { if (b.length > left) { s.unread(b.subarray(left)); await write(sh, st, b.subarray(0, left)); return; } left -= b.length; await write(sh, st, b); continue; }
    let i = 0; while (left > 0) { const e = b.indexOf(10, i); if (e < 0) { i = b.length; break; } i = e + 1; left--; }
    if (left === 0 && i < b.length) s.unread(b.subarray(i)); await write(sh, st, b.subarray(0, i));
  }
});
const tail = (sh, st, args) => headOrTail(sh, st, args, 'tail', async (_s, _t, s, o, f) => {
  if (o.sign === '+') { let skip = Math.max(0, o.count - 1); for (let b; (b = await s.read());) { if (skip) { if (o.bytes) { const n = Math.min(skip, b.length); skip -= n; b = b.subarray(n); } else { let i = 0; while (skip) { const e = b.indexOf(10, i); if (e < 0) { i = b.length; break; } i = e + 1; skip--; } b = b.subarray(i); } } if (b.length) await write(sh, st, b); } } else {
    let kept = Buffer.alloc(0); const parts = []; let size = 0; const squash = () => { const all = Buffer.concat([kept, ...parts.splice(0)]); kept = all.subarray(o.bytes ? Math.max(0, all.length - o.count) : tailFrom(all, o.count)); size = 0; };
    for (let b; (b = await s.read());) { parts.push(b); size += b.length; if (size > 4 << 20) squash(); } squash(); await pour(sh, st, kept);
  }
  if (!(o.f || o.F) || f === '-') return;
  let at = s.at; for (;;) { if (await pause(100)) return true; let size; try { size = fs.statSync(path.resolve(st.cwd, f)).size; } catch { continue; } if (size < at) { say(sh, st, `tail: ${f}: file truncated`); at = 0; } if (size > at) { const b = Buffer.alloc(size - at); const fd = fs.openSync(path.resolve(st.cwd, f), 'r'); const n = fs.readSync(fd, b, 0, b.length, at); fs.closeSync(fd); at += n; await write(sh, st, b.subarray(0, n)); } }
});
async function tee(sh, st, args) {
  let append = false; const files = []; let code = 0;
  for (const a of args) { if (a === '-a' || a === '--append') append = true; else if (a === '-i' || a === '-p' || a === '--') continue; else if (/^-./.test(a)) { say(sh, st, `tee: invalid option -- '${a[1]}'\nTry 'tee --help' for more information.`); return 1; } else files.push(a); }
  const outs = []; for (const f of files) { try { outs.push(f === '/dev/null' ? new Nothing() : f === '/dev/stderr' ? st.fds.get(2).keep() : new FileStream(path.resolve(st.cwd, f), append ? 'a' : 'w')); } catch (e) { say(sh, st, `tee: ${f}: ${problem(e)}`); code = 1; } }
  const s = st.fds.get(0);
  try { for (let b; s && (b = await s.read());) { for (const o of outs) { const w = o.write(b); if (w) await w; } await write(sh, st, b); } } finally { for (const o of outs) o.drop(); }
  return code;
}
async function yes(sh, st, args) { const b = encode(`${args.length ? args.join(' ') : 'y'}\n`); const many = Buffer.concat(Array(Math.ceil(32768 / b.length)).fill(b)); const at = interrupt.hits; while (interrupt.hits === at) { await write(sh, st, many); await moment(); } return 130; }

/** xargs */
async function xargs(sh, st, args) {
  const o = { P: 1 }; let i = 0; const wrong = (m) => { say(sh, st, `xargs: ${m}`); return 1; };
  for (; i < args.length; i++) {
    let a = args[i]; if (a === '--') { i++; break; } if (a[0] !== '-' || a === '-') break;
    const long = { '--null': '-0', '--no-run-if-empty': '-r', '--verbose': '-t', '--max-args': '-n', '--max-procs': '-P', '--replace': '-I', '--delimiter': '-d', '--max-lines': '-L', '--arg-file': '-a', '--exit': '-x' }; const m = /^(--[a-z-]+)(?:=(.*))?$/s.exec(a); if (m) { if (!long[m[1]]) return wrong(`unrecognized option '${a}'\nTry 'xargs --help' for more information.`); a = long[m[1]] + (m[2] ?? (m[1] === '--replace' ? '{}' : '')); }
    for (let j = 1; j < a.length; j++) { const c = a[j]; if ('0rtx'.includes(c)) o[c] = true; else if ('nPILdsEa'.includes(c)) { o[c] = a.slice(j + 1) || args[++i]; if (o[c] === undefined) return wrong(`option requires an argument -- '${c}'\nTry 'xargs --help' for more information.`); break; } else if (c === 'i') { o.I = a.slice(j + 1) || '{}'; break; } else return wrong(`invalid option -- '${c}'\nTry 'xargs --help' for more information.`); }
  }
  for (const c of ['n', 'P', 'L', 's']) if (o[c] !== undefined) { if (!/^\d+$/.test(o[c])) return wrong(`invalid number "${o[c]}" for -${c} option`); o[c] = Number(o[c]); } if (o.n === 0) return wrong('value 0 for -n option should be >= 1');
  const command = args.slice(i); if (!command.length) command.push('echo');
  const input = o.a ? open(st, o.a) : st.fds.get(0); const text = input ? decode(await input.all()) : '';
  let items = []; // each { v, end } where end closes a line
  if (o[0] || o.d !== undefined) { const d = o[0] ? '\0' : o.d.replace(/^\\n$/, '\n').replace(/^\\t$/, '\t').replace(/^\\0$/, '\0'); const l = text.split(d); if (l.at(-1) === '') l.pop(); items = l.map((v) => ({ v, end: true })); } else if (o.I !== undefined) items = text.split('\n').map((l) => l.replace(/^[ \t]+/, '')).filter((l) => l !== '').map((l) => ({ v: l.replace(/\\(.)|'([^']*)'|"([^"]*)"/g, (_, a, b, c) => a ?? b ?? c ?? ''), end: true })); else {
    let cur = null; for (let k = 0; k < text.length; k++) { const c = text[k]; if (c === '\\' && k + 1 < text.length) cur = (cur ?? '') + text[++k]; else if (c === "'" || c === '"') { const e = text.indexOf(c, k + 1); if (e < 0 || text.slice(k, e).includes('\n')) return wrong(`unmatched ${c === "'" ? 'single' : 'double'} quote; by default quotes are special to xargs unless you use the -0 option`); cur = (cur ?? '') + text.slice(k + 1, e); k = e; } else if (/\s/.test(c)) { if (cur !== null) items.push({ v: cur, end: c === '\n' }); else if (c === '\n' && items.length) items.at(-1).end = true; cur = null; } else cur = (cur ?? '') + c; }
    if (cur !== null) items.push({ v: cur, end: true });
  }
  if (o.E !== undefined) { const e = items.findIndex((x) => x.v === o.E); if (e >= 0) items = items.slice(0, e); }
  const batches = [];
  if (o.I !== undefined) for (const x of items) batches.push(command.map((a) => a.replaceAll(o.I, () => x.v))); else {
    let b = []; let size = 0; let lines = 0; const flush = () => { if (b.length) batches.push([...command, ...b]); b = []; size = 0; lines = 0; };
    for (const x of items) { b.push(x.v); size += x.v.length + 1; if (x.end) lines++; if (b.length === o.n || (o.L && lines === o.L) || size > (o.s ?? 100000)) flush(); } flush();
    if (!batches.length && !o.r && !items.length) batches.push(command);
  }
  if (sh.find(st, command[0], { functions: false, builtin: false }).kind === 'missing' && batches.length) { wrong(`${command[0]}: No such file or directory`); return 127; }
  let code = 0; let stop = false; let next = 0; const width = o.P === 0 ? batches.length : o.P;
  const work = async () => { while (next < batches.length && !stop && !interrupt.aborted) { const b = batches[next++]; if (o.t) say(sh, st, b.join(' ')); const c = await sh.subshell(st, async (s) => { s.fds.set(0, new Nothing()); s.status = await run(sh, s, b); }); if (c === 255) { say(sh, st, `xargs: ${b[0]}: exited with status 255; aborting`); code = 124; stop = true; } else if (c === 126 || c === 127) { code = c; stop = true; } else if (c > 128 && c < 160 && c !== 141) { code = 125; stop = true; } else if (c && !stop) code = 123; } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(width, batches.length)) }, work));
  sh.heed(st);
  return code;
}
async function env(sh, st, args) {
  let i = 0; const s = st.fork(); s.level = st.level; let zero = false;
  for (; i < args.length; i++) {
    const a = args[i]; if (a === '--') { i++; break; }
    if (a === '-i' || a === '-' || a === '--ignore-environment') { for (const [k, v] of s.vars) if (v.x) s.vars.set(k, { ...v, x: false }); } else if (a === '-0' || a === '--null') zero = true; else if (/^(-u|--unset)/.test(a)) { const n = a === '-u' || a === '--unset' ? args[++i] : a.replace(/^(-u|--unset=)/, ''); s.vars.delete(n); } else if (a === '-C' || a.startsWith('--chdir=')) { s.cwd = path.resolve(s.cwd, a === '-C' ? args[++i] : a.slice(8)); } else if (a === '-S' || a.startsWith('-S') || a.startsWith('--split-string=')) { const t = a === '-S' ? args[++i] : a.replace(/^(-S|--split-string=)/, ''); args = [...args.slice(0, i + 1), ...t.trim().split(/\s+/), ...args.slice(i + 1)]; } else if (/^-./.test(a)) { say(sh, st, `env: ${a.startsWith('--') ? `unrecognized option '${a}'` : `invalid option -- '${a[1]}'`}\nTry 'env --help' for more information.`); return 125; } else { const m = /^([^=]+)=([\s\S]*)$/.exec(a); if (!m) break; s.vars.set(m[1], { v: m[2], x: true }); }
  }
  if (i < args.length) { const t = sh.find(s, args[i], { functions: false, builtin: false }); if (t.kind === 'missing') { say(sh, st, `env: ‘${args[i]}’: No such file or directory`); return 127; } return run(sh, s, args.slice(i)); }
  const e = s.environment(); if (!s.vars.get('PATH')?.x) delete e._; else e._ = inventedPath('env'); const end = zero ? '\0' : '\n';
  await write(sh, st, Object.entries(e).map(([k, v]) => `${k}=${v}${end}`).join('')); return 0;
}
async function timeout(sh, st, args) {
  let sig = 'SIGTERM'; let after = 0; let keep = false; let i = 0; let m;
  for (; i < args.length && /^-./.test(args[i]); i++) { const a = args[i]; if (a === '-s' || a === '-k') { const v = args[++i]; if (a === '-s') sig = v; else after = duration(v ?? ''); } else if ((m = /^(?:-s|--signal=)(.+)$/.exec(a))) sig = m[1]; else if ((m = /^(?:-k|--kill-after=)(.+)$/.exec(a))) after = duration(m[1]); else if (a === '--preserve-status') keep = true; else if (a === '--foreground' || a === '-v' || a === '--verbose') continue; else { say(sh, st, `timeout: ${a.startsWith('--') ? `unrecognized option '${a}'` : `invalid option -- '${a[1]}'`}\nTry 'timeout --help' for more information.`); return 125; } }
  sig = /^\d+$/.test(sig) ? Object.keys(constants.signals).find((k) => constants.signals[k] === Number(sig)) : sig.startsWith('SIG') ? sig : `SIG${sig}`; if (!(sig in constants.signals)) { say(sh, st, `timeout: ${sig.slice(3)}: invalid signal`); return 125; }
  if (args.length < i + 2) { say(sh, st, `timeout: missing operand\nTry 'timeout --help' for more information.`); return 125; }
  const ms = duration(args[i]); if (Number.isNaN(ms)) { say(sh, st, `timeout: invalid time interval ‘${args[i]}’\nTry 'timeout --help' for more information.`); return 125; }
  const argv = args.slice(i + 1); let t = sh.find(st, argv[0], { functions: false, builtin: false });
  if (t.kind === 'missing') { say(sh, st, `timeout: failed to run command ‘${argv[0]}’: No such file or directory`); return 127; }
  let pid; let work; const onStart = (p) => { pid = p; };
  if (t.kind === 'shell') work = start(process.execPath, ['node', process.argv[1], ...(argv[0].endsWith('sh') && !argv[0].endsWith('bash') ? ['--harbour-sh'] : []), ...argv.slice(1)], { cwd: st.cwd, env: st.environment(), fds: st.fds, onStart }).then((r) => { sh.died(st, r); return r.code; });
  else if (t.kind === 'program') work = sh.program(st, t, argv, { onStart }); else work = sh.subshell(st, async (s) => { s.status = await run(sh, s, argv); });
  if (!ms || ms === Infinity) return work;
  const timers = []; const late = new Promise((r) => { timers.push(setTimeout(() => { if (pid) { stopOne(pid, sig); if (after) timers.push(setTimeout(() => stopOne(pid, 'SIGKILL'), after)); work.then((c) => r(keep ? c : c === 137 && sig !== 'SIGKILL' ? 137 : sig === 'SIGKILL' ? 137 : 124)); } else r(keep ? 128 + constants.signals[sig] : sig === 'SIGKILL' ? 137 : 124); }, ms)); });
  let hit = false; late.then(() => { hit = true; }); timers.push(setTimeout(() => { hit = true; }, ms));
  const code = await Promise.race([work.then((c) => (hit ? late : c)), late]); timers.forEach(clearTimeout); return code;
}
async function which(sh, st, args) {
  let code = 0; const all = args.includes('-a'); for (const a of args.filter((x) => x !== '-a' && x !== '-s')) { const f = a.includes('/') ? (fs.existsSync(path.resolve(st.cwd, a)) ? [a] : []) : [...onPath(a, st.get('PATH'), st.cwd)]; if (!f.length && inventedPath(a)) f.push(inventedPath(a)); if (!f.length) code = 1; else if (!args.includes('-s')) await write(sh, st, `${(all ? f : f.slice(0, 1)).join('\n')}\n`); } return code;
}
/** Runs the rest after `n` options with a value: nice -n 5 cmd, stdbuf -oL cmd. */
const rest = (valued) => (sh, st, args) => { let i = 0; while (i < args.length && args[i][0] === '-') i += valued.includes(args[i]) ? 2 : 1; return i < args.length ? run(sh, st, args.slice(i)) : 0; };

export const quick = {
  grep, egrep: grep, fgrep: grep, sed, sort, uniq, wc, base64, ls, cp, stat, cut, expr, dirname, basename, md5sum, sha1sum, sha256sum, sha512sum, paste, od, fold,
  cat, head, tail, tee, yes, xargs, env, timeout, which,
  sleep: async (sh, st, args) => { let ms = 0; if (!args.length) { say(sh, st, "sleep: missing operand\nTry 'sleep --help' for more information."); return 1; } for (const a of args) { const d = duration(a); if (Number.isNaN(d)) { say(sh, st, `sleep: invalid time interval ‘${a}’\nTry 'sleep --help' for more information.`); return 1; } ms += d; } return (await pause(ms)) ? 130 : 0; },
  nohup: async (sh, st, args) => { if (!args.length) { say(sh, st, "nohup: missing operand\nTry 'nohup --help' for more information."); return 125; } const s = st.fork(); s.level = st.level; const out = st.fds.get(1); if (out?.isTTY()) { const f = new FileStream(path.resolve(st.cwd, 'nohup.out'), 'a'); s.fds.set(1, f); if (st.fds.get(2)?.isTTY()) s.fds.set(2, f); say(sh, st, "nohup: ignoring input and appending output to 'nohup.out'"); } if (st.fds.get(0)?.isTTY()) s.fds.set(0, new Nothing()); return run(sh, s, args); },
  nice: rest(['-n', '--adjustment']), stdbuf: rest(['-i', '-o', '-e']), setsid: rest([]), ionice: rest(['-c', '-n']),
};
Object.setPrototypeOf(quick, null);
