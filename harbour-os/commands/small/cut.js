// Page: harbour-os/commands.md.
import { run, out, parse, eachFile, lineBatches, Fail } from "../lib/cli.js";
run("cut", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "b:c:f:d:snz", long: { "bytes:": "b", "characters:": "c", "fields:": "f", "delimiter:": "d", "only-delimited": "s", "output-delimiter:": "od", complement: "complement", "zero-terminated": "z" } });
  const modes = opts.filter(([k]) => "bcf".includes(k) && k.length === 1);
  if (modes.length !== 1) throw new Fail(modes.length ? "only one list may be specified" : "you must specify a list of bytes, characters, or fields");
  const [mode, spec] = modes[0];
  const byField = mode === "f";
  if (!byField && o.d !== undefined) throw new Fail("an input delimiter may be specified only when operating on fields");
  if (!byField && o.s) throw new Fail("suppressing non-delimited lines makes sense\n\tonly when operating on fields");
  if (o.d !== undefined && o.d !== true && Buffer.byteLength(o.d) > 1) throw new Fail("the delimiter must be a single character");
  const ranges = String(spec).split(/[, \t]/).map((r) => {
    const m = /^(\d*)(-?)(\d*)$/.exec(r);
    if (!m || (!m[1] && !m[3])) throw new Fail(m && m[2] ? "invalid range with no endpoint: -" : `invalid ${byField ? "field" : "byte or character"} list`);
    const lo = m[1] ? Number(m[1]) : 1, hi = m[2] ? (m[3] ? Number(m[3]) : Infinity) : lo;
    if (lo === 0 || hi === 0) throw new Fail(byField ? "fields are numbered from 1" : "byte/character positions are numbered from 1");
    if (hi < lo) throw new Fail("invalid decreasing range");
    return [lo, hi];
  }).sort((a, b) => a[0] - b[0]);
  let merged = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]);
  }
  if (o.complement) {
    const rest = [];
    let next = 1;
    for (const [lo, hi] of merged) { if (lo > next) rest.push([next, lo - 1]); next = hi + 1; }
    if (next !== Infinity) rest.push([next, Infinity]);
    merged = rest;
  }
  const delim = o.z ? 0 : 10, end = o.z ? "\0" : "\n";
  const d = o.d === undefined || o.d === true ? (o.d === true ? "\0" : "\t") : Buffer.from(o.d).toString("latin1");
  const od = o.od !== undefined ? Buffer.from(o.od).toString("latin1") : byField ? d : "";
  await eachFile(args, async (f) => {
    for await (const batch of lineBatches(f, delim)) {
      let result = "";
      for (let line of batch) {
        if (line.at(-1) === delim) line = line.subarray(0, -1);
        const s = line.toString("latin1");
        if (byField) {
          const parts = s.split(d);
          if (parts.length === 1) { if (!o.s) result += s + end; continue; }
          const kept = [];
          for (const [lo, hi] of merged) for (let i = lo; i <= hi && i <= parts.length; i++) kept.push(parts[i - 1]);
          result += kept.join(od) + end;
        } else {
          const kept = [];
          for (const [lo, hi] of merged) if (lo <= s.length) kept.push(s.slice(lo - 1, hi));
          result += kept.join(od) + end;
        }
      }
      await out(result, "latin1");
    }
  });
});
