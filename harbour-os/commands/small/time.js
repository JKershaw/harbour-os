// Page: harbour-os/commands.md. Prints what bash's own "time" prints.
import { performance } from "node:perf_hooks";
import { run, err, Fail } from "../lib/cli.js";
import { start } from "../lib/spawn.js";
run("time", async (argv) => {
  let posix = false, i = 0;
  for (; i < argv.length && argv[i].startsWith("-"); i++) {
    if (argv[i] === "--") { i++; break; }
    if (argv[i] !== "-p") throw new Fail(`invalid or unsupported option '${argv[i]}'`, 125);
    posix = true;
  }
  const from = performance.now();
  for (const s of ["SIGINT"]) process.on(s, () => {});
  const code = i < argv.length ? await start(argv[i], argv.slice(i + 1)) : 0;
  const real = (performance.now() - from) / 1000;
  // How long the program had the processor isn't something Node can ask.
  const long = (s) => `${Math.floor(s / 60)}m${(s % 60).toFixed(3)}s`;
  err(posix ? `real ${real.toFixed(2)}\nuser 0.00\nsys 0.00\n` : `\nreal\t${long(real)}\nuser\t${long(0)}\nsys\t${long(0)}\n`);
  return code;
});
