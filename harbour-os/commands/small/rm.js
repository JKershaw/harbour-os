// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, Fail, problem, reason, quote, err } from "../lib/cli.js";
import { join, lstat, list } from "../lib/files.js";
import { ask } from "../lib/ask.js";
run("rm", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "rRfidvI", long: { recursive: "r", force: "f", dir: "d", verbose: "v", "interactive": "i", "one-file-system": "x", "preserve-root": "x", "no-preserve-root": "x" } });
  // The last of -f and -i wins.
  const last = opts.map(([k]) => k).filter((k) => k === "f" || k === "i").pop();
  const force = last === "f", interactive = last === "i", deep = o.r || o.R;
  if (!args.length) { if (o.f) return 0; throw new Fail("missing operand"); }
  async function remove(p) {
    const st = fs.lstatSync(p);
    if (st.isDirectory()) {
      if (!deep && !o.d) throw Object.assign(new Error(), { code: "EISDIR" });
      if (interactive && deep && list(p).length && !(await ask(`rm: descend into directory ${quote(p)}? `))) return;
      if (deep) for (const n of list(p)) await one(join(p, n));
      if (interactive && !(await ask(`rm: remove directory ${quote(p)}? `))) return;
      fs.rmdirSync(p);
      if (o.v) out(`removed directory ${quote(p)}\n`);
    } else {
      if (interactive && !(await ask(`rm: remove ${st.isSymbolicLink() ? "symbolic link" : st.size ? "regular file" : "regular empty file"} ${quote(p)}? `))) return;
      fs.unlinkSync(p);
      if (o.v) out(`removed ${quote(p)}\n`);
    }
  }
  async function one(p) {
    try { await remove(p); } catch (e) {
      // As the original, -f also says nothing about a name that turns out not to be a folder.
      if ((e.code === "ENOENT" || e.code === "ENOTDIR") && force) return;
      // A folder left behind because something in it stayed has been reported already.
      if (e.code === "ENOTEMPTY" && deep) { process.exitCode = 1; if (interactive) return; }
      problem(`cannot remove ${quote(p)}: ${reason(e)}`);
    }
  }
  for (const a of args) {
    if (/(^|\/)\.\.?\/*$/.test(a) && deep) { problem(`refusing to remove '.' or '..' directory: skipping ${quote(a)}`); continue; }
    if (deep && /^\/+$/.test(a)) { problem("it is dangerous to operate recursively on '/'"); continue; }
    // A link to a folder, named with a `/` after it: the original empties the folder and leaves it and the link. The
    // runtime would remove the folder as well.
    const bare = a.replace(/\/+$/, "");
    if (deep && bare !== a && bare && (() => { try { return fs.lstatSync(bare).isSymbolicLink() && fs.statSync(bare).isDirectory(); } catch { return false; } })()) {
      for (const n of list(bare)) await one(join(a, n));
      if (!force) problem(`cannot remove ${quote(a)}: Not a directory`);
      continue;
    }
    await one(a);
  }
});
