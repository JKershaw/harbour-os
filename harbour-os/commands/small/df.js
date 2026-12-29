// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, problem, reason, Fail, quote } from "../lib/cli.js";
import { human } from "../lib/files.js";
function mounts() {
  try {
    return fs.readFileSync("/proc/mounts", "utf8").split("\n").filter(Boolean).map((l) => l.split(" ")).map(([source, target]) => ({ source, target: target.replace(/\\040/g, " ") }));
  } catch { return []; }
}
run("df", async (argv) => {
  const { o, args } = parse(argv, { short: "hHkPTa", long: { "human-readable": "h", si: "H", portability: "P", "print-type": "T", all: "a" } });
  if (o.T) throw new Fail("-T is not supported: there is no way to ask what kind of file system it is");
  const table = mounts();
  const under = (p, m) => p === m || p.startsWith(m.replace(/\/?$/, "/"));
  const wanted = [];
  if (args.length) {
    for (const a of args) {
      try {
        const full = fs.realpathSync(a);
        const m = table.filter((t) => under(full, t.target)).sort((x, y) => y.target.length - x.target.length)[0];
        wanted.push({ path: full, source: m?.source ?? "harbour", target: m?.target ?? "/" });
      } catch (e) { problem(`${a}: ${reason(e)}`); }
    }
  } else if (table.length) wanted.push(...table.map((m) => ({ path: m.target, ...m, listed: true })));
  else wanted.push({ path: process.env.HOME || "/", source: "harbour", target: process.env.HOME || "/", listed: true });
  const rows = [];
  const seen = new Set();
  for (const w of wanted) {
    let s;
    try { s = fs.statfsSync(w.path); } catch (e) {
      if (w.listed) continue;
      throw new Fail(`${w.path}: this computer doesn't say how much room there is (${e.code ?? e.message})`);
    }
    if (w.listed && !o.a && (!s.blocks || seen.has(w.source))) continue;
    seen.add(w.source);
    const size = s.blocks * s.bsize, used = (s.blocks - s.bfree) * s.bsize, free = s.bavail * s.bsize;
    const n = (b) => (o.h ? (b ? human(b) : "0") : o.H ? (b ? human(b, true) : "0") : String(Math.ceil(b / 1024)));
    const percent = used + free ? Math.ceil((used * 100) / (used + free)) + "%" : "-";
    rows.push([w.source, n(size), n(used), n(free), percent, w.target]);
  }
  if (!rows.length) { if (args.length) return 1; throw new Fail("this computer doesn't say how much room there is"); }
  const heads = o.h || o.H ? ["Filesystem", "Size", "Used", "Avail", "Use%", "Mounted on"] : ["Filesystem", o.P ? "1024-blocks" : "1K-blocks", "Used", "Available", o.P ? "Capacity" : "Use%", "Mounted on"];
  rows.unshift(heads);
  const widths = heads.map((_, i) => Math.max(i === 0 ? 14 : i < 4 ? 5 : 4, ...rows.map((r) => r[i].length)));
  for (const r of rows) out(r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : i === 5 ? c : c.padStart(widths[i]))).join(" ") + "\n");
});
