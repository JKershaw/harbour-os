// Page: harbour-os/programs.md, "Stopping" and "When everything dies". The runtime's list of processes, looked at while
// programs run, for two things that nothing else tells: that a program's process has gone although its end was never
// said, and which processes a program started. That is remembered, because once a process in between has ended, nobody
// can tell any more whose the ones below it are.
import { HOME } from './environment.js';

/** Ends with 0 if something answers on one of these ports, or doesn't say, and with 3 if nothing does. */
const ANSWERS = 'const net = require("net"); let left = process.argv.length - 1; for (const port of process.argv.slice(1)) net.connect(Number(port), "localhost").on("connect", () => process.exit(0)).on("error", () => { if (!--left) process.exit(3); }); setTimeout(() => process.exit(0), 1000)';
const KILL = 'for (const pid of process.argv.slice(1)) try { process.kill(Number(pid), "SIGKILL"); } catch {}';

/**
 * @param {object} os
 * @param {object} about
 * @param {() => object[]} about.runs those whose program the present runtime has, ended or not
 * @param {(run: object) => void} about.died its process has gone, and nobody said so
 * @param {number} about.tick milliseconds
 */
export function createProcesses(os, { runs, died, tick }) {
  const every = 1.5 * tick;
  let looking = null;
  let timer = null;

  const node = (script, args) => os.runtime.run({ command: 'node', args: ['-e', script, ...args.map(String)], folder: HOME, env: {}, size: { cols: 80, rows: 24 } });

  /** Puts into `run.family` what is listed now of all that it started, as pid to since. */
  function sort(all, programs) {
    const listed = new Map(programs.map((one) => [one.pid, one]));
    const same = (run, pid) => run.family.has(pid) && run.family.get(pid) === listed.get(pid)?.since;
    const roots = new Map(all.map((run) => [run.program.pid, run]));
    const owner = (pid) => {
      for (let at = pid, seen = new Set(); at !== undefined && at !== null && !seen.has(at); at = listed.get(at)?.parent) {
        const run = roots.get(at) ?? all.find((one) => same(one, at));
        if (run) return run;
        seen.add(at);
      }
      return undefined;
    };
    const found = new Map(all.map((run) => [run, new Map()]));
    for (const { pid, since } of programs) if (!roots.has(pid)) found.get(owner(pid))?.set(pid, since);
    for (const run of all) {
      run.family = found.get(run);
      run.listed = listed.has(run.program.pid);
    }
  }

  /** One look at a time. Gives the runs that it says something about: none if the runtime can't tell. */
  function look() {
    looking ??= (async () => {
      // One that was started after the question was asked isn't in the answer.
      const all = runs().filter((run) => run.program.pid !== undefined);
      const { programs } = await os.runtime.figures();
      sort(all, programs);
      return all;
    })().catch(() => []).finally(() => { looking = null; });
    return looking;
  }

  /** Whether something that it started still serves. */
  async function answers(run) {
    if (!run.ports.size) return false;
    let late;
    const code = Promise.resolve().then(() => node(ANSWERS, [...run.ports])).then((program) => program.ended).then((result) => result?.code);
    const slow = new Promise((done) => { late = setTimeout(done, every, 0); });
    const found = await Promise.race([code, slow]).catch(() => 0);
    clearTimeout(late);
    return found !== 3;
  }

  /** A program that was only the way to start a server goes on as that server. */
  async function there(run) {
    if (run.listed) return true;
    if ((run.asked || run.launcher) && run.family.size) return true;
    const serves = await answers(run);
    if (serves) run.launcher = true;
    return serves;
  }

  let busy = false;
  async function round() {
    if (busy) return;
    busy = true;
    try {
      for (const run of await look()) {
        if (run.ended || run.dying) continue;
        if (await there(run)) run.misses = 0;
        // Once may be the moment between its end and the news of it.
        else if ((run.misses = (run.misses ?? 0) + 1) >= 2 && !run.ended && !run.dying) died(run);
      }
    } finally {
      busy = false;
      if (!runs().some((run) => !run.ended)) { clearInterval(timer); timer = null; }
    }
  }

  return {
    /** A program is alive: look from now on, until none is. */
    watch() {
      if (!os.runtime.figures) return;
      timer ??= setInterval(round, every);
    },
    /** Looks now, but doesn't wait long for it. */
    async look() {
      if (!os.runtime.figures) return;
      let late;
      await Promise.race([look(), new Promise((done) => { late = setTimeout(done, tick); })]);
      clearTimeout(late);
    },
    /** Ends what is left of all that it started. Gives whether something is left even then. */
    async reap(run) {
      await this.look();
      if (!run.family?.size) return false;
      const program = await Promise.race([node(KILL, [...run.family.keys()]), new Promise((done) => { setTimeout(done, tick); })]).catch(() => {});
      await Promise.race([program?.ended, new Promise((done) => { setTimeout(done, tick); })]);
      await this.look();
      return Boolean(run.family?.size);
    },
  };
}
