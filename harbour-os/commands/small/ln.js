// Page: harbour-os/commands.md.
import fs from "node:fs";
import path from "node:path";
import { run, out, parse, problem, reason, quote, Fail } from "../lib/cli.js";
import { targets } from "../lib/copy.js";
import { lstat, stat, join, base } from "../lib/files.js";
run("ln", async (argv) => {
  const { o, args } = parse(argv, { short: "sfnvTt:r", long: { symbolic: "s", force: "f", "no-dereference": "n", verbose: "v", "no-target-directory": "T", "target-directory:": "t", relative: "r" } });
  let pairs;
  if (args.length === 1 && o.t === undefined) pairs = [[args[0], base(args[0])]];
  else if (o.n && args.length === 2 && lstat(args[1])?.isSymbolicLink()) pairs = [[args[0], args[1]]];
  else pairs = targets(args, o);
  for (const [from, to] of pairs) {
    try {
      if (!o.s) fs.statSync(from);
      const there = lstat(to);
      if (there) {
        if (!o.f) throw Object.assign(new Error(), { code: "EEXIST" });
        if (there.isDirectory()) throw new Fail(`${quote(to)}: cannot overwrite directory`);
        fs.unlinkSync(to);
      }
      const target = o.s && o.r ? path.relative(path.dirname(path.resolve(to)), path.resolve(from)) : from;
      if (o.s) fs.symlinkSync(target, to); else fs.linkSync(from, to);
      if (o.v) out(`${quote(to)} ${o.s ? "->" : "=>"} ${quote(target)}\n`);
    } catch (e) {
      problem(e.fail ? e.message : `failed to ${lstat(from) || o.s ? "create " + (o.s ? "symbolic" : "hard") + " link" : "access"} ${quote(lstat(from) || o.s ? to : from)}: ${reason(e)}`);
    }
  }
});
