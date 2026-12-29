// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, parse, Fail, problem, reason, quote } from "../lib/cli.js";
import { parseDate } from "../lib/date.js";
run("touch", async (argv) => {
  const { o, args } = parse(argv, { short: "acmhd:t:r:f", long: { "no-create": "c", "date:": "d", "reference:": "r", "no-dereference": "h" } });
  if (!args.length) throw new Fail("missing file operand");
  let atime = new Date(), mtime = atime;
  if (o.r !== undefined) ({ atime, mtime } = fs.statSync(o.r));
  if (o.d !== undefined) {
    const d = parseDate(o.d, false, mtime);
    if (!d) throw new Fail(`invalid date format ${quote(o.d)}`);
    atime = mtime = d;
  }
  if (o.t !== undefined) {
    const m = /^(\d\d)??(\d\d)?(\d\d)(\d\d)(\d\d)(\d\d)(?:\.(\d\d))?$/.exec(o.t);
    if (!m) throw new Fail(`invalid date format ${quote(o.t)}`);
    const year = m[2] === undefined ? new Date().getFullYear() : Number((m[1] ?? (Number(m[2]) < 69 ? "20" : "19")) + m[2]);
    atime = mtime = new Date(year, m[3] - 1, +m[4], +m[5], +m[6], +(m[7] ?? 0));
  }
  for (const f of args) {
    try {
      if (f === "-") continue;
      const look = o.h ? fs.lstatSync : fs.statSync;
      let st = null;
      try { st = look(f); } catch { /* not there */ }
      if (!st) {
        if (o.c) continue;
        fs.closeSync(fs.openSync(f, "a"));
        st = fs.statSync(f);
      }
      const both = !o.a && !o.m;
      (o.h ? fs.lutimesSync : fs.utimesSync)(f, o.a || both ? atime : st.atime, o.m || both ? mtime : st.mtime);
    } catch (e) { problem(`cannot touch ${quote(f)}: ${reason(e)}`); }
  }
});
