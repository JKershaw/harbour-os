// Page: harbour-os/commands.md.
import path from "node:path";
import { run, out, parse, Fail, problem, reason } from "../lib/cli.js";
import { resolve } from "../lib/resolve.js";
run("realpath", async (argv) => {
  const { o, args } = parse(argv, { short: "emsqz", long: { "canonicalize-existing": "e", "canonicalize-missing": "m", strip: "s", "no-symlinks": "s", quiet: "q", zero: "z", "relative-to:": "to", "relative-base:": "base" } });
  if (!args.length) throw new Fail("missing operand");
  const full = (a) => (o.s ? path.resolve(a) : resolve(a, o.e ? "all" : o.m ? "none" : "parents"));
  const to = o.to !== undefined ? full(o.to) : null;
  const under = o.base !== undefined ? full(o.base) : null;
  for (const a of args) {
    try {
      let r = full(a);
      const inside = (d) => r === d || r.startsWith(d.replace(/\/?$/, "/"));
      if (to !== null && (under === null || (inside(under) && (to + "/").startsWith(under + "/")))) r = path.relative(to, r) || ".";
      else if (to === null && under !== null && inside(under)) r = path.relative(under, r) || ".";
      out(r + (o.z ? "\0" : "\n"));
    } catch (e) {
      if (!e.code) throw e;
      if (!o.q) problem(`${a}: ${reason(e)}`); else process.exitCode = 1;
    }
  }
});
