// Page: harbour-os/commands.md.
import fs from "node:fs";
import path from "node:path";
import { run, out, parse, problem, reason, quote } from "../lib/cli.js";
import { targets, copy } from "../lib/copy.js";
import { lstat } from "../lib/files.js";
import { ask } from "../lib/ask.js";
run("mv", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "fnivt:Tu", long: { force: "f", "no-clobber": "n", interactive: "i", verbose: "v", "target-directory:": "t", "no-target-directory": "T", "update::": "u" } });
  const last = opts.map(([k]) => k).filter((k) => "fni".includes(k)).pop();
  for (const [from, to] of targets(args, o)) {
    try {
      const st = fs.lstatSync(from);
      const there = lstat(to);
      if (there) {
        if (there.ino === st.ino && there.dev === st.dev) { problem(`${quote(from)} and ${quote(to)} are the same file`); continue; }
        if (last === "n" || (o.u && there.mtimeMs >= st.mtimeMs)) continue;
        if (last === "i" && !(await ask(`mv: overwrite ${quote(to)}? `))) continue;
        if (st.isDirectory() && !there.isDirectory()) { problem(`cannot overwrite non-directory ${quote(to)} with directory ${quote(from)}`); continue; }
        if (!st.isDirectory() && there.isDirectory()) { problem(`cannot overwrite directory ${quote(to)} with non-directory`); continue; }
      }
      if ((path.resolve(to) + "/").startsWith(path.resolve(from) + "/")) { problem(`cannot move ${quote(from)} to a subdirectory of itself, ${quote(to)}`); continue; }
      try { fs.renameSync(from, to); } catch (e) {
        if (e.code !== "EXDEV") throw e;
        await copy(from, to, { recursive: true, keep: true, force: "always", follow: () => false, skip: () => false, said: () => {} });
        fs.rmSync(from, { recursive: true });
      }
      if (o.v) out(`renamed ${quote(from)} -> ${quote(to)}\n`);
    } catch (e) {
      problem(e.code === "ENOENT" && !lstat(from) ? `cannot stat ${quote(from)}: ${reason(e)}` : `cannot move ${quote(from)} to ${quote(to)}: ${reason(e)}`);
    }
  }
});
