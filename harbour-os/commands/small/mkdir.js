// Page: harbour-os/commands.md.
import fs from "node:fs";
import path from "node:path";
import { run, out, parse, Fail, problem, reason, quote } from "../lib/cli.js";
import { newMode, stat } from "../lib/files.js";
run("mkdir", async (argv) => {
  const { o, args } = parse(argv, { short: "pvm:", long: { parents: "p", verbose: "v", "mode:": "m" } });
  if (!args.length) throw new Fail("missing operand");
  const mode = o.m === undefined ? null : newMode(o.m, 0o777, true, 0);
  if (o.m !== undefined && mode === null) throw new Fail(`invalid mode ${quote(o.m)}`);
  const make = (d) => { fs.mkdirSync(d); if (o.v) out(`mkdir: created directory ${quote(d)}\n`); };
  for (const dir of args) {
    try {
      if (o.p) {
        let so = dir.startsWith("/") ? "/" : "";
        for (const part of dir.split("/").filter(Boolean)) {
          so = so ? path.posix.join(so, part) : part;
          if (part === ".." || part === ".") continue;
          try { make(so); } catch (e) { if (!stat(so)?.isDirectory()) throw e; }
        }
      } else make(dir);
      if (mode !== null) fs.chmodSync(dir, mode);
    } catch (e) { problem(`cannot create directory ${quote(dir)}: ${reason(e)}`); }
  }
});
