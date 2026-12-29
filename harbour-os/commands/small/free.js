// Page: harbour-os/commands.md. Linux says in /proc/meminfo. Where nothing does, this fails.
import fs from "node:fs";
import { run, out, parse, Fail } from "../lib/cli.js";
run("free", (argv) => {
  const { o, args } = parse(argv, { short: "bkmghtwv", long: { bytes: "b", kibi: "k", mebi: "m", gibi: "g", human: "h", total: "t", wide: "w", si: "si", kilo: "kilo", mega: "mega", giga: "giga" } });
  if (args.length || o.v) throw new Fail("usage: free [-b|-k|-m|-g|-h] [--si] [-t] [-w]");
  const info = {};
  try {
    for (const m of fs.readFileSync("/proc/meminfo", "utf8").matchAll(/^(\w+):\s+(\d+)/gm)) info[m[1]] = Number(m[2]) * 1024;
  } catch { /* said below */ }
  if (!info.MemTotal) throw new Fail("this computer doesn't say how much memory there is");
  const cache = info.Cached + (info.SReclaimable ?? 0);
  const available = info.MemAvailable ?? info.MemFree;
  const human = (b) => {
    const base = o.si ? 1000 : 1024, units = ["B", "K", "M", "G", "T", "P"].map((u, i) => (i && !o.si ? u + "i" : u));
    let v = b, i = 0;
    // At most three digits are shown.
    while (i < units.length - 1 && (v >= 1000 || (i === 0 && v >= 1000))) { v /= base; i++; }
    return (i && v < 9.95 ? v.toFixed(1) : String(Math.round(v))) + units[i];
  };
  const unit = o.b ? 1 : o.kilo ? 1000 : o.mega ? 1e6 : o.giga ? 1e9 : o.m ? (o.si ? 1e6 : 2 ** 20) : o.g ? (o.si ? 1e9 : 2 ** 30) : o.si ? 1000 : 1024;
  const n = (b) => (o.h ? human(b) : String(Math.floor(b / unit)));
  const row = (label, values) => out(label.padEnd(9) + values.map((v) => n(v).padStart(11)).join(" ") + "\n");
  const heads = ["total", "used", "free", "shared", ...(o.w ? ["buffers", "cache"] : ["buff/cache"]), "available"];
  out(" ".repeat(9) + heads.map((h) => h.padStart(11)).join(" ") + "\n");
  const used = info.MemTotal - available;
  row("Mem:", [info.MemTotal, used, info.MemFree, info.Shmem ?? 0, ...(o.w ? [info.Buffers, cache] : [info.Buffers + cache]), available]);
  row("Swap:", [info.SwapTotal, info.SwapTotal - info.SwapFree, info.SwapFree]);
  if (o.t) row("Total:", [info.MemTotal + info.SwapTotal, used + info.SwapTotal - info.SwapFree, info.MemFree + info.SwapFree]);
  return 0;
});
