// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, chunks, problem, reason, readAll, Fail, indexOf } from "../lib/cli.js";
run("wc", async (argv) => {
  const { o, args } = parse(argv, { short: "lwcmL", long: { lines: "l", words: "w", bytes: "c", chars: "m", "max-line-length": "L", "files0-from:": "from", "total:": "total" } });
  let files = args;
  if (o.from !== undefined) {
    if (args.length) throw new Fail("file operands cannot be combined with --files0-from");
    files = (await readAll(o.from)).toString().split("\0").filter(Boolean);
  }
  const none = !(o.l || o.w || o.c || o.m || o.L);
  const want = ["l", "w", "m", "c", "L"].filter((k) => o[k] || (none && "lwc".includes(k)));
  const list = files.length ? files : [null];
  // GNU sets the columns' width from the sizes of the files before reading them.
  let width = 1, regular = 0, other = false;
  if (!(list.length === 1 && want.length === 1)) {
    for (const f of list) {
      try {
        const st = f === null || f === "-" ? fs.fstatSync(0) : fs.statSync(f);
        if (st.isFile()) regular += st.size; else other = true;
      } catch { if (f === null || f === "-") other = true; /* else reported below */ }
    }
    width = Math.max(String(regular).length, other ? 7 : 1);
  }
  const total = { l: 0, w: 0, m: 0, c: 0, L: 0 };
  const row = (v, name) => out(want.map((k) => String(v[k]).padStart(width)).join(" ") + (name === null ? "" : " " + name) + "\n");
  const only = o.total === "only";
  if (only) width = 1;
  for (const f of list) {
    const v = { l: 0, w: 0, m: 0, c: 0, L: 0 };
    let inWord = false, column = 0;
    try {
      for await (const c of chunks(f ?? "-")) {
        v.c += c.length;
        if (!o.w && !o.m && !o.L && !none) {
          if (o.l) for (let at = indexOf(c, 10, 0); at >= 0; at = indexOf(c, 10, at + 1)) v.l++;
          continue;
        }
        for (let i = 0; i < c.length; i++) {
          const b = c[i];
          if ((b & 0xc0) !== 0x80) v.m++;
          if (b === 32 || (b >= 9 && b <= 13)) {
            inWord = false;
            if (b === 10 || b === 13 || b === 12) { if (b === 10) v.l++; v.L = Math.max(v.L, column); column = 0; }
            else if (b === 9) column += 8 - (column % 8);
            else if (b === 32) column++;
          } else {
            if (b >= 32 && b !== 127 && b < 0xf5) {
              if (!inWord) { inWord = true; v.w++; }
              if ((b & 0xc0) !== 0x80) column += b >= 0xe3 && b <= 0xed ? 2 : 1;
            }
          }
        }
      }
      v.L = Math.max(v.L, column);
      if (!only) row(v, f);
    } catch (e) {
      if (!e.code) throw e;
      problem(`${f}: ${reason(e)}`);
      if (e.code === "EISDIR" && !only) row(v, f);
    }
    for (const k of Object.keys(total)) total[k] = k === "L" ? Math.max(total.L, v.L) : total[k] + v[k];
  }
  if (only) row(total, null);
  else if (o.total === "always" || (list.length > 1 && o.total !== "never")) row(total, "total");
});
