// Page: harbour-os/commands.md. For whoever starts it other than a line of `bash`, which has its own.
import fs from "node:fs";
import path from "node:path";
import { run, note, Fail } from "../lib/cli.js";
import { start, stop } from "../lib/spawn.js";
run("nohup", async (argv) => {
  if (argv[0] === "--") argv = argv.slice(1);
  else if (argv[0]?.startsWith("-") && argv[0] !== "-") throw new Fail(`invalid or unsupported option '${argv[0]}'`, 125);
  if (!argv.length) throw new Fail("missing operand", 125);
  const stdio = ["inherit", "inherit", "inherit"];
  let file = null;
  if (process.stdin.isTTY) stdio[0] = "ignore";
  if (process.stdout.isTTY) {
    let name = "nohup.out";
    try { file = fs.openSync(name, "a", 0o600); } catch { name = path.join(process.env.HOME ?? ".", name); file = fs.openSync(name, "a", 0o600); }
    stdio[1] = file;
    note(`${stdio[0] === "ignore" ? "ignoring input and " : ""}appending output to '${name}'`);
  }
  if (process.stderr.isTTY) stdio[2] = file ?? 1;
  process.on("SIGHUP", () => {});
  // Off the terminal, so that it isn't ended with it.
  return start(argv[0], argv.slice(1), { stdio, detached: true, onChild: (child) => { for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => stop(child, s)); } });
}, { failure: 125 });
