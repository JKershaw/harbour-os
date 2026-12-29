// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse } from "../lib/cli.js";
run("tty", (argv) => {
  const { o } = parse(argv, { short: "s", long: { silent: "s", quiet: "s" }, code: 2 });
  const is = !!process.stdin.isTTY;
  if (!o.s) {
    // Node has no ttyname. Where the system doesn't say which terminal it is, /dev/tty names it too.
    let name = "/dev/tty";
    try { const t = fs.readlinkSync("/proc/self/fd/0"); if (t.startsWith("/dev/")) name = t; } catch { /* not said here */ }
    out(is ? name + "\n" : "not a tty\n");
  }
  return is ? 0 : 1;
}, { failure: 3 });
