// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, problem, reason, quote } from "../lib/cli.js";
import { targets, copy } from "../lib/copy.js";
import { ask } from "../lib/ask.js";
import { join } from "../lib/files.js";
run("cp", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "rRafpvnit:TuLPHd", long: { recursive: "r", archive: "a", force: "f", "preserve::": "p", verbose: "v", "no-clobber": "n", interactive: "i", "target-directory:": "t", "no-target-directory": "T", "update::": "u", dereference: "L", "no-dereference": "P" } });
  const recursive = !!(o.r || o.R || o.a);
  const deref = opts.map(([k]) => k).filter((k) => "LPHda".includes(k)).pop();
  const how = {
    recursive, keep: !!(o.a || o.p), force: !!o.f,
    follow: (depth) => (deref === "L" ? true : deref === "H" ? depth === 0 : deref ? false : !recursive),
    skip: async (st, there, to) => o.n || (o.u && there.mtimeMs >= st.mtimeMs) || (o.i && !(await ask(`cp: overwrite ${quote(to)}? `))),
    said: (a, b) => { if (o.v) out(`${quote(a)} -> ${quote(b)}\n`); },
  };
  for (let [from, to] of targets(args, o)) {
    // "cp -r dir/. there" copies what is in dir.
    if (/(^|\/)\.\.?\/?$/.test(from) && /\/\.\.?$/.test(to)) to = to.replace(/\/\.\.?$/, "");
    try { await copy(from, to, how); } catch (e) {
      if (e.fail) problem(e.message);
      else problem(e.code === "ENOENT" && !fs.existsSync(from) ? `cannot stat ${quote(from)}: ${reason(e)}` : `cannot create regular file ${quote(to)}: ${reason(e)}`);
    }
  }
});
