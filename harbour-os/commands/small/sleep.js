// Page: harbour-os/commands.md.
import { run, Fail, parse, quote } from "../lib/cli.js";
run("sleep", async (argv) => {
  const { args } = parse(argv);
  if (!args.length) throw new Fail("missing operand");
  let total = 0;
  for (const a of args) {
    const m = /^\+?(\d+\.?\d*|\.\d+)(?:e(\d+))?([smhd]?)$|^(inf|infinity)$/.exec(a);
    if (!m) throw new Fail(`invalid time interval ${quote(a)}`);
    total += m[4] ? Infinity : Number(m[1]) * 10 ** Number(m[2] ?? 0) * { "": 1, s: 1, m: 60, h: 3600, d: 86400 }[m[3]];
  }
  const end = Date.now() + total * 1000;
  while (Date.now() < end) await new Promise((ok) => setTimeout(ok, Math.min(end - Date.now(), 2 ** 30)));
  return 0;
});
