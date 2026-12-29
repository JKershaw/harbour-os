// Page: harbour-os/commands.md.
import fs from "node:fs";
import path from "node:path";
import { run, out, parse, Fail, problem, reason, quote } from "../lib/cli.js";
run("rmdir", async (argv) => {
  const { o, args } = parse(argv, { short: "pv", long: { parents: "p", verbose: "v", "ignore-fail-on-non-empty": "ignore" } });
  if (!args.length) throw new Fail("missing operand");
  for (let dir of args) {
    try {
      for (;;) {
        fs.rmdirSync(dir);
        if (o.v) out(`rmdir: removing directory, ${quote(dir)}\n`);
        dir = path.posix.dirname(dir.replace(/(?<!^)\/+$/, ""));
        if (!o.p || dir === "." || dir === "/") break;
      }
    } catch (e) {
      if (!(o.ignore && e.code === "ENOTEMPTY")) problem(`failed to remove ${quote(dir)}: ${reason(e)}`);
    }
  }
});
