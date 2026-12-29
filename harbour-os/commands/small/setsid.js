// Page: harbour-os/commands.md. For whoever starts it other than a line of `bash`, which has its own.
import { run, Fail } from "../lib/cli.js";
import { start, stop } from "../lib/spawn.js";
run("setsid", async (argv) => {
  let wait = true, i = 0;
  for (; i < argv.length && argv[i].startsWith("-"); i++) {
    if (argv[i] === "--") { i++; break; }
    if (argv[i] === "-f" || argv[i] === "--fork") wait = false;
    else if (argv[i] === "-w" || argv[i] === "--wait") wait = true;
    else throw new Fail(`invalid or unsupported option '${argv[i]}'`, 1);
  }
  if (i >= argv.length) throw new Fail("no command specified", 1);
  const done = start(argv[i], argv.slice(i + 1), { detached: true, onChild: (child) => {
    if (!wait) child.unref();
    else for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => stop(child, s));
  } });
  if (wait) return done;
  return 0;
});
