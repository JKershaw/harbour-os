// Finding and starting real programs, and stopping them. Built from canon/packs/shell-commands.md.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { constants } from 'node:os';
import { copies, moment, PipeClosed } from './streams.js';


/** Programs that are running because of us: pid to child. */
export const running = new Map();
/** Set while bash is being stopped: nothing more is started, and what waits for a program goes on waiting. */
export const halt = { on: false };
export const never = () => new Promise(() => {});
/** Whether a program runs that bash is waiting for in front: it says what a Ctrl+C means. */
export const inFront = () => [...running.values()].some((c) => !c.stays);
export const signalNumber = (s) => constants.signals[s] ?? 0;

export function isRunnable(file) {
  try { const s = fs.statSync(file); return s.isFile() && ((s.mode & 0o111) !== 0); } catch { return false; }
}
/** Every place on PATH that has this command. */
export function* onPath(name, PATH, cwd) {
  for (const d of (PATH ?? '').split(':')) { const f = path.resolve(cwd, d || '.', name); if (isRunnable(f)) yield d ? path.join(d, name) : `./${name}`; }
}
/** The program a script names in its first line: { how: 'shell' | 'program' | 'none' }. */
export function firstLine(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r'); const b = Buffer.alloc(256); const n = fs.readSync(fd, b, 0, 256, 0); const t = b.toString('latin1', 0, n);
    if (t.startsWith('#!')) {
      const l = t.slice(2).split('\n')[0].trim();
      const words = l.split(/\s+/);
      let i = 0;
      if (/(^|\/)env$/.test(words[0])) { i = 1; if (words[1] === '-S') i = 2; }
      const name = path.basename(words[i] ?? '');
      return { how: ['sh', 'bash', 'dash', 'zsh'].includes(name) ? 'shell' : 'program', name, args: words.slice(i + 1), line: words };
    }
    // Without #! it is a script only if it reads like text. A runtime's own `node` and the like may be a few odd bytes
    return { how: n && /[^\t\n\r\x20-\x7e\x80-\xff]|^[^\n]{0,8}[\x80-\xff]{2}/.test(t.slice(0, 120)) ? 'program' : 'none', empty: n === 0 };
  } catch { return { how: 'program' }; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

/** @param {string} file @param {string[]} argv the name it is called by, then its arguments
 * @param {{cwd: string, env: object, fds: Map<number, object>, detached?: boolean, onStart?: (pid: number) => void}} o
 * @returns {Promise<{code: number, signal: string|null, error?: Error}>} */
export function start(file, argv, { cwd, env, fds, detached, onStart, stays }) {
  const pumps = [];
  const plan = (n) => {
    const s = fds.get(n);
    if (!s || s.nothing) return 'ignore';
    if (n === 0) {
      if (s.fd === 0 && !s.touched && !s.back) return 'inherit';
      if (s.loop) return 'ignore'; // the loop's own list; see NOTES.md
      // The script that bash is reading, from here on. A shell that was asked for by way of a program still gets it
      if (s.script && !argv.some((a) => /(^|\/)(ba)?sh$/.test(a))) return 'ignore';
      pumps.push([0, s]); return 'pipe';
    }
    if (s.fd !== undefined) {
      if (s.fd <= 2 && s.touched !== undefined) {
        return s.fd === n ? 'inherit' : s.fd;
      }
      if (!copies && !s.both) return s.fd;
    }
    pumps.push([n, s]); return 'pipe';
  };
  const stdio = [plan(0), plan(1), plan(2)];
  if (!copies) { const extra = [...fds.keys()].filter((n) => n > 2 && n < 20 && fds.get(n).fd !== undefined); if (extra.length) for (let n = 3; n <= Math.max(...extra); n++) stdio[n] = extra.includes(n) ? fds.get(n).fd : 'ignore'; }
  return new Promise((done) => {
    let child; let over = false;
    const finish = (r) => { if (over) return; over = true; if (child?.pid) running.delete(child.pid); done(r); };
    try { child = spawn(file, argv.slice(1), { cwd, env, stdio, argv0: argv[0], detached: !!detached }); } catch (error) { finish({ code: 126, signal: null, error }); return; }
    // `stays` marks a job, which nobody waits for in front. `apart`: it has a group of its own, which a terminal's Ctrl+C
    // doesn't reach
    if (child.pid) { child.stays = stays; child.apart = !!detached; running.set(child.pid, child); onStart?.(child.pid); }
    let open = 0; let ended = null; let unread = false;
    // In a tab a program may not hear that nobody reads it, and nor does what it started. So they are
    // stopped. One that was about to end anyway is given a moment to do that, and keeps its own exit code.
    // Its output is read until then: closed under a program that goes on writing, it keeps our own timers from running.
    const abandon = (from) => { if (!copies) return from.destroy(); setTimeout(() => {  if (running.has(child.pid)) { unread = true; kill(family([child.pid]), 'SIGKILL'); } from.destroy(); }, 100); };
    const settle = () => { if (ended && open === 0) finish(ended); };
    child.on('error', (error) => finish({ code: 127, signal: null, error }));
    for (const [n, s] of pumps) {
      if (n === 0) { feed(child, s); continue; }
      const from = child.stdio[n]; open++; s.keep();
      let last = Promise.resolve(); let closed = false;
      const end = () => { if (!closed) { closed = true; last.then(() => { open--; s.drop(); settle(); }); } };
      from.on('data', (b) => {
        if (closed) return;
        try { const w = s.write(b); if (w) { from.pause(); last = w.then(() => { from.resume(); }); } } catch (e) {
          if (!(e instanceof PipeClosed)) process.stderr.write(`bash: write error: ${e.message}\n`);
          if (e instanceof PipeClosed) abandon(from); else from.destroy();
          end();
        }
      });
      from.on('end', end); from.on('close', end); from.on('error', end);
    }
    child.on('exit', (code, signal) => { if (unread) signal = 'SIGPIPE'; ended = { code: signal ? 128 + signalNumber(signal) : code ?? 1, signal }; running.delete(child.pid); settle(); });
  });
}
async function feed(child, s) {
  const to = child.stdin; let gone = false; let wake = null;
  const stop = () => { gone = true; wake?.(); };
  to.on('error', () => { gone = true; }); child.on('exit', stop);
  /** Waits for it, or for the program to end. One thing waits at a time, so that nothing piles up however long this is. */
  const unless = (promise) => new Promise((ok, no) => { if (gone) ok(); else { wake = ok; promise.then(ok, no); } });
  const drained = () => new Promise((ok) => { const done = () => { to.off('drain', done); to.off('close', done); ok(); }; to.on('drain', done); to.on('close', done); wake = done; });
  let taken = 0;
  try {
    while (!gone) {
      await unless(s.ready());
      if (gone) break; // it ended first: what is left is for others
      const b = await s.read();
      if (!b) break;
      // A runtime may take everything at once, however slow the program is, so this has to stop now and then
      if (copies && (taken += b.length + 1024) > 262144) { taken = 0; await moment(); }
      if (!to.write(b) && !gone) await drained();
    }
  } catch { /* nothing to read */ }
  to.end();
}

/** Every program below the ones we started, found before stopping them, because afterwards nobody knows whose they were.
 * With `front`, what a Ctrl+C reaches: not the ones that have a group of their own, nor what is below those. */
function family(pids, front) {
  const kids = new Map(); const leads = new Set();
  const add = (pid, parent, group) => { if (!kids.has(parent)) kids.set(parent, []); kids.get(parent).push(pid); if (group === pid) leads.add(pid); };
  try {
    for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) { try { const t = fs.readFileSync(`/proc/${d}/stat`, 'latin1'); const w = t.slice(t.lastIndexOf(')') + 2).split(' '); add(Number(d), Number(w[1]), Number(w[2])); } catch { /* it ended */ } }
  } catch { // no /proc here
    const ps = (args) => String(spawnSync('ps', args, { timeout: 2000 }).stdout ?? '').split('\n');
    const short = ps(['-A', '-o', 'pid=,ppid=,pgid=']).map((l) => l.trim().split(/\s+/).map(Number)).filter((w) => w.length === 3 && w.every(Number.isInteger));
    if (short.length) for (const w of short) add(...w);
    else for (const l of ps(['-ef']).slice(1)) { const w = l.trim().split(/\s+/); if (w[2] && w[2] !== '?') add(Number(w[1]), Number(w[2])); }
  }
  const all = []; const go = (p) => { if (all.includes(p)) return; all.push(p); for (const k of kids.get(p) ?? []) if (!front || !leads.has(k)) go(k); };
  pids.forEach(go);
  return all;
}
const kill = (pids, signal) => { for (const p of pids) { try { process.kill(p, signal); } catch { /* it ended */ } } };
/** For `timeout`. */
export const stopOne = (pid, signal) => { running.get(pid)?.kill(signal); };
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** Stops everything we started: asks, and after a while insists. A Ctrl+C is for what runs in front, never for a job. */
export async function stopAll(signal, patience = 6000) {
  const front = signal === 'SIGINT';
  const roots = [...running].filter(([, c]) => !front || !c.apart).map(([pid]) => pid);
  if (!roots.length) return;
  const all = family(roots, front).filter((p) => p !== process.pid);
  kill(all, signal);
  const until = Date.now() + patience;
  while (all.some(alive) && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
  kill(all.filter(alive), 'SIGKILL');
}
