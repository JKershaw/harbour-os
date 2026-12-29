// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, Fail, problem, reason } from "../lib/cli.js";
import { resolve } from "../lib/resolve.js";
run("readlink", async (argv) => {
  const { o, args } = parse(argv, { short: "femnzqsv", long: { canonicalize: "f", "canonicalize-existing": "e", "canonicalize-missing": "m", "no-newline": "n", zero: "z", verbose: "v", quiet: "q", silent: "s" } });
  if (!args.length) throw new Fail("missing operand");
  const end = o.z ? "\0" : "\n";
  let code = 0;
  args.forEach((a, i) => {
    try {
      const r = o.e ? resolve(a, "all") : o.m ? resolve(a, "none") : o.f ? resolve(a, "parents") : fs.readlinkSync(a);
      out(r + (o.n && args.length === 1 ? "" : end));
    } catch (e) {
      if (!e.code) throw e;
      code = 1;
      if (o.v) problem(`${a}: ${reason(e)}`);
    }
  });
  return code;
});
