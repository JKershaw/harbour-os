// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, lineBatches, integer, Fail, quote } from "../lib/cli.js";
run("uniq", async (argv) => {
  const { o, args } = parse(argv, { short: "cduDif:s:w:z", long: { count: "c", repeated: "d", unique: "u", "all-repeated::": "D", "ignore-case": "i", "skip-fields:": "f", "skip-chars:": "s", "check-chars:": "w", "zero-terminated": "z" }, numeric: "f" });
  if (args.length > 2) throw new Fail(`extra operand ${quote(args[2])}`);
  if (o.c && o.D) throw new Fail("printing all duplicated lines and repeat counts is meaningless");
  if (typeof o.D === "string" && o.D !== "none") throw new Fail(`--all-repeated=${o.D} is not supported`);
  const fields = integer(o.f ?? "0", "number of fields to skip"), skip = integer(o.s ?? "0", "number of bytes to skip"), width = o.w === undefined ? Infinity : integer(o.w, "number of bytes to compare");
  const delim = o.z ? 0 : 10, end = o.z ? "\0" : "\n";
  const into = args[1] !== undefined && args[1] !== "-" ? [] : null;
  const emit = (b) => (into ? (into.push(Buffer.from(b)), null) : out(b));
  const key = (line) => {
    let s = line.toString("latin1"), at = 0;
    for (let k = 0; k < fields; k++) { while (s[at] === " " || s[at] === "\t") at++; while (at < s.length && s[at] !== " " && s[at] !== "\t") at++; }
    s = s.slice(at + skip, width === Infinity ? undefined : at + skip + width);
    return o.i ? s.toUpperCase() : s;
  };
  let group = null, groupKey, n = 0;
  const done = () => {
    if (!group) return;
    if ((o.d || o.D) && n < 2) return;
    if (o.u && (n > 1 || o.D)) return;
    if (o.D) return;
    if (o.c) emit(String(n).padStart(7) + " ");
    emit(group); return emit(end);
  };
  for await (const batch of lineBatches(args[0] ?? "-", delim)) {
    for (let line of batch) {
      if (line.at(-1) === delim) line = line.subarray(0, -1);
      const k = key(line);
      if (group && k === groupKey) {
        n++;
        if (o.D && !o.u) { if (n === 2) { emit(group); emit(end); } emit(line); await emit(end); }
        continue;
      }
      await done();
      group = line; groupKey = k; n = 1;
    }
  }
  await done();
  if (into) fs.writeFileSync(args[1], Buffer.concat(into.map((x) => (typeof x === "string" ? Buffer.from(x) : x))));
});
