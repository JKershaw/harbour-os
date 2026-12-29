// Page: harbour-os/commands.md.
import os from "node:os";
import { run, out, parse, Fail, quote } from "../lib/cli.js";
run("uname", async (argv) => {
  const { opts, args } = parse(argv, { short: "asnrvmpio", long: { all: "a", "kernel-name": "s", nodename: "n", "kernel-release": "r", "kernel-version": "v", machine: "m", processor: "p", "hardware-platform": "i", "operating-system": "o" } });
  if (args.length) throw new Fail(`extra operand ${quote(args[0])}`);
  const machine = { x64: "x86_64", arm64: "aarch64", ia32: "i686" }[os.machine?.() ?? os.arch()] ?? os.machine?.() ?? os.arch();
  const all = opts.some(([k]) => k === "a");
  const want = new Set(all ? "snrvmpio" : opts.map(([k]) => k));
  if (!want.size) want.add("s");
  const system = os.type();
  const values = { s: system, n: os.hostname(), r: os.release().split(" ")[0], v: os.version?.().startsWith("#") ? os.version() : "#1", m: machine, p: machine, i: machine, o: system === "Linux" ? "GNU/Linux" : system };
  out([..."snrvmpio"].filter((k) => want.has(k)).map((k) => values[k]).join(" ") + "\n");
});
