// Page: harbour-os/commands.md.
import { run, out, parse, lineBatches, chunks, problem, reason } from "../lib/cli.js";
import { unescape } from "../lib/format.js";
run("paste", async (argv) => {
  const { o, args } = parse(argv, { short: "d:sz", long: { "delimiters:": "d", serial: "s", "zero-terminated": "z" } });
  const d = o.d === undefined ? ["\t"] : [...String(o.d).matchAll(/\\(.)|([^])/g)].map((m) => (m[1] ? ({ 0: "", n: "\n", t: "\t", "\\": "\\", b: "\b", f: "\f", r: "\r", v: "\v" }[m[1]] ?? m[1]) : m[2]));
  if (!d.length) d.push("");
  const delim = o.z ? 0 : 10, end = o.z ? "\0" : "\n";
  async function* singles(f) { for await (const batch of lineBatches(f, delim)) for (const l of batch) yield l.at(-1) === delim ? l.subarray(0, -1) : l; }
  const files = args.length ? args : ["-"];
  let stdin;
  const open = async (f) => {
    const it = f === "-" ? (stdin ??= singles("-")) : singles(f);
    return it;
  };
  if (o.s) {
    for (const f of files) {
      try {
        let k = 0, any = false;
        for await (const l of await open(f)) { if (any) out(d[k++ % d.length]); any = true; await out(l); }
        out(end);
      } catch (e) { if (!e.code) throw e; problem(`${f}: ${reason(e)}`); }
    }
    return;
  }
  const readers = [], first = [];
  for (const f of files) {
    const it = await open(f);
    readers.push(it);
  }
  const done = new Set();
  for (;;) {
    const row = [];
    let any = false;
    for (let i = 0; i < readers.length; i++) {
      const next = done.has(readers[i]) ? { done: true } : await readers[i].next();
      if (next.done) { done.add(readers[i]); row.push(null); } else { row.push(next.value); any = true; }
    }
    if (!any) return;
    for (let i = 0; i < row.length; i++) { if (i) out(d[(i - 1) % d.length]); if (row[i]) out(row[i]); }
    await out(end);
  }
});
