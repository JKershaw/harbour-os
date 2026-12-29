// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, flush, parse, eachFile, chunks, lineBatches, Fail, quote, reason, problem, indexOf } from "../lib/cli.js";
function count(text, what) {
  const m = /^([+-]?)(\d+)(b|kB|K|MB|M|G)?$/.exec(text);
  if (!m) throw new Fail(`invalid number of ${what}: ${quote(text)}`);
  const unit = { b: 512, kB: 1000, K: 1024, MB: 1e6, M: 2 ** 20, G: 2 ** 30 }[m[3]] ?? 1;
  return { sign: m[1], n: Number(m[2]) * unit };
}
run("tail", async (argv) => {
  if (/^\+\d+$/.test(argv[0] ?? "")) argv = ["-n", argv[0], ...argv.slice(1)];
  const { o, opts, args } = parse(argv, { short: "n:c:qvzfFs:", long: { "lines:": "n", "bytes:": "c", quiet: "q", silent: "q", verbose: "v", "zero-terminated": "z", "follow::": "f", retry: "r", "sleep-interval:": "s", "pid:": "pid" }, numeric: "n" });
  const bytes = opts.map(([k]) => k).filter((k) => k === "n" || k === "c").pop() === "c";
  const { sign, n } = count((bytes ? o.c : o.n) ?? "10", bytes ? "bytes" : "lines");
  const delim = o.z ? 0 : 10;
  const follow = o.f || o.F;
  const files = args.length ? args : ["-"];
  const headings = o.v || (files.length > 1 && !o.q);
  let shown = null, first = true;
  const heading = (f) => { if (headings && shown !== f) { out(`${first ? "" : "\n"}==> ${f === "-" ? "standard input" : f} <==\n`); shown = f; first = false; } };
  const ends = new Map();
  await eachFile(files, async (f) => {
    const src = chunks(f);
    let piece = await src.next(), length = 0;
    heading(f);
    const all = (async function* () { while (!piece.done) { length += piece.value.length; yield piece.value; piece = await src.next(); } })();
    if (sign === "+") {
      let skip = Math.max(0, n - 1);
      for await (let c of all) {
        if (bytes) { const cut = Math.min(skip, c.length); skip -= cut; c = c.subarray(cut); }
        else { while (skip) { const at = indexOf(c, delim, 0); if (at < 0) { c = c.subarray(c.length); break; } c = c.subarray(at + 1); skip--; } }
        await out(c);
      }
    } else if (bytes) {
      let held = Buffer.alloc(0);
      for await (const c of all) { held = Buffer.concat([held, c]); held = held.subarray(Math.max(0, held.length - n)); }
      out(held);
    } else {
      let held = [];
      for await (const batch of lineBatches(all, delim)) { for (const l of batch) held.push(l); if (held.length > n + 4096) held = held.slice(held.length - n); }
      if (n) await out(Buffer.concat(held.slice(-n)));
    }
    ends.set(f, length);
  }, (f, e) => (e.code === "EISDIR" ? `error reading ${quote(f)}: ${reason(e)}` : `cannot open ${quote(f)} for reading: ${reason(e)}`));
  if (o.F) for (const f of files) if (f !== "-" && !ends.has(f)) ends.set(f, 0);
  ends.delete("-");
  if (!follow || !ends.size) return;
  flush();
  const every = Math.min(Number(o.s ?? 0.2) || 0.2, 3600) * 1000;
  const inodes = new Map();
  for (const f of ends.keys()) { try { inodes.set(f, fs.statSync(f).ino); } catch { inodes.set(f, null); } }
  for (;;) {
    await new Promise((ok) => setTimeout(ok, every));
    for (const [f, at] of ends) {
      let st;
      try { st = fs.statSync(f); } catch { continue; }
      let from = at;
      if (o.F && st.ino !== inodes.get(f)) { from = 0; inodes.set(f, st.ino); }
      if (st.size < from) { problem(`${f}: file truncated`, 0); from = 0; }
      if (st.size > from) {
        const b = Buffer.alloc(st.size - from);
        const fd = fs.openSync(f, "r");
        const got = fs.readSync(fd, b, 0, b.length, from);
        fs.closeSync(fd);
        heading(f); out(b.subarray(0, got)); flush();
        from += got;
      }
      ends.set(f, from);
    }
    if (o.pid) { try { process.kill(Number(o.pid), 0); } catch { return; } }
  }
});
