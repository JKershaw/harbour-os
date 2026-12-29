// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, problem, reason, quote, integer, Fail } from "../lib/cli.js";
import { join, list, human, blocks } from "../lib/files.js";
import { glob } from "../lib/regex.js";
run("du", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "shacd:bkmLxB:0lS", long: { summarize: "s", "human-readable": "h", all: "a", total: "c", "max-depth:": "d", bytes: "b", "apparent-size": "apparent", "exclude:": "exclude", si: "si", null: "0", "count-links": "l", "block-size:": "B", "separate-dirs": "S", "one-file-system": "x", dereference: "L" } });
  if (o.s && o.a) throw new Fail("cannot both summarize and show all entries");
  const depth = o.d === undefined ? Infinity : integer(o.d, "maximum depth");
  if (o.s && o.d !== undefined && depth !== 0) throw new Fail("warning: summarizing conflicts with --max-depth");
  const apparent = o.apparent || o.b;
  const units = { K: 1024, KB: 1000, M: 2 ** 20, MB: 1e6, G: 2 ** 30, GB: 1e9 };
  const last = opts.map(([k]) => k).filter((k) => ["k", "m", "b", "h", "si", "B"].includes(k)).pop();
  const unit = last === "B" ? units[o.B] ?? integer(o.B, "block size") : last === "m" ? 2 ** 20 : last === "b" ? 1 : 1024;
  const show = (n) => (last === "h" ? (n ? human(n) : "0") : last === "si" ? (n ? human(n, true) : "0") : String(Math.ceil(n / unit)));
  const excluded = opts.filter(([k]) => k === "exclude").map(([, v]) => glob(v));
  const seen = new Set();
  const line = (n, p) => out(`${show(n)}\t${p}${o["0"] ? "\0" : "\n"}`);
  function walk(p, level, device) {
    let st;
    try { st = o.L ? fs.statSync(p) : fs.lstatSync(p); } catch (e) { problem(`cannot access ${quote(p)}: ${reason(e)}`); return null; }
    if (o.x && device !== undefined && st.dev !== device) return null;
    const id = `${st.dev}:${st.ino}`;
    if (st.ino && !o.l && (st.nlink > 1 || st.isDirectory())) { if (seen.has(id)) return null; seen.add(id); }
    let total = apparent ? (st.isDirectory() ? 0 : st.size) : blocks(st) * 512;
    if (st.isDirectory()) {
      let names = [];
      try { names = list(p); } catch (e) { problem(`cannot read directory ${quote(p)}: ${reason(e)}`); }
      for (const n of names) {
        const q = join(p, n);
        if (excluded.some((r) => r.test(n) || r.test(q))) continue;
        const r = walk(q, level + 1, st.dev);
        if (r && !(o.S && r.folder)) total += r.total;
      }
    }
    if (!o.s && level <= depth && level > 0 && (st.isDirectory() || o.a)) line(total, p);
    return { total, folder: st.isDirectory() };
  }
  let sum = 0;
  for (const a of args.length ? args : ["."]) {
    const r = walk(a, 0);
    if (!r) continue;
    line(r.total, a);
    sum += r.total;
  }
  if (o.c) line(sum, "total");
});
