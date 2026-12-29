// Page: harbour-os/commands.md.
import os from "node:os";
import { run, Fail, quote, note } from "../lib/cli.js";
import { start, stop } from "../lib/spawn.js";
const seconds = (t) => {
  const m = /^(\d+\.?\d*|\.\d+)([smhd]?)$/.exec(t);
  if (!m) throw new Fail(`invalid time interval ${quote(t)}`, 125);
  return Number(m[1]) * { "": 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2]];
};
const signal = (s) => {
  const n = /^\d+$/.test(s) ? Object.entries(os.constants.signals).find(([, v]) => v === Number(s))?.[0] : "SIG" + s.toUpperCase().replace(/^SIG/, "");
  if (!n || !(n in os.constants.signals)) throw new Fail(`${quote(s)}: invalid signal`, 125);
  return n;
};
run("timeout", async (argv) => {
  let name = "SIGTERM", after = 0, preserve = false, verbose = false, i = 0;
  for (; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { i++; break; }
    if (a === "--preserve-status") preserve = true;
    else if (a === "--foreground") continue;
    else if (a === "-v" || a === "--verbose") verbose = true;
    else if (a.startsWith("--signal=")) name = signal(a.slice(9));
    else if (a.startsWith("--kill-after=")) after = seconds(a.slice(13));
    else if (a.startsWith("-s")) name = signal(a.slice(2) || argv[++i]);
    else if (a.startsWith("-k")) after = seconds(a.slice(2) || argv[++i]);
    else if (a.startsWith("-") && a.length > 1) throw new Fail(`invalid or unsupported option '${a}'`, 125);
    else break;
  }
  if (argv.length - i < 2) throw new Fail("missing operand", 125);
  const limit = seconds(argv[i]);
  let out = false, killed = false;
  const timers = [];
  let child;
  const kill = (s) => stop(child, s);
  const done = start(argv[i + 1], argv.slice(i + 2), {
    detached: !process.stdin.isTTY,
    onChild: (c) => {
      child = c;
      if (limit) timers.push(setTimeout(() => {
        out = true;
        if (verbose) note(`sending signal ${name.slice(3)} to command ${quote(argv[i + 1])}`);
        kill(name);
        if (after) timers.push(setTimeout(() => { killed = true; kill("SIGKILL"); }, after * 1000));
      }, Math.min(limit * 1000, 2 ** 31 - 1)));
      for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => kill(s));
    },
  });
  const code = await done;
  timers.forEach(clearTimeout);
  if (killed || (out && name === "SIGKILL")) return 137;
  return out && !preserve ? 124 : code;
}, { failure: 125 });
