// Page: harbour-os/commands.md.
import { run, out, parse, eachFile, chunks, readAll, lineBatches, Fail, quote, reason, indexOf } from "../lib/cli.js";
export function count(text, what) {
  const m = /^([+-]?)(\d+)(b|kB|K|KiB|MB|M|MiB|GB|G)?$/.exec(text);
  if (!m) throw new Fail(`invalid number of ${what}: ${quote(text)}`);
  const unit = { b: 512, kB: 1000, K: 1024, KiB: 1024, MB: 1e6, M: 2 ** 20, MiB: 2 ** 20, GB: 1e9, G: 2 ** 30 }[m[3]] ?? 1;
  return { sign: m[1], n: Number(m[2]) * unit };
}
run("head", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "n:c:qvz", long: { "lines:": "n", "bytes:": "c", quiet: "q", silent: "q", verbose: "v", "zero-terminated": "z" }, numeric: "n" });
  const bytes = opts.map(([k]) => k).filter((k) => k === "n" || k === "c").pop() === "c";
  const { sign, n } = count((bytes ? o.c : o.n) ?? "10", bytes ? "bytes" : "lines");
  const delim = o.z ? 0 : 10;
  let first = true;
  await eachFile(args, async (f) => {
    const src = chunks(f);
    // Open before the heading, so a missing file gets none.
    let piece = await src.next();
    if (o.v || (args.length > 1 && !o.q)) out(`${first ? "" : "\n"}==> ${f === "-" ? "standard input" : f} <==\n`);
    first = false;
    const all = (async function* () { while (!piece.done) { yield piece.value; piece = await src.next(); } })();
    if (sign === "-") {
      if (bytes) { const b = Buffer.concat(await Array.fromAsync(all)); out(b.subarray(0, Math.max(0, b.length - n))); return; }
      const held = [];
      for await (const batch of lineBatches(all, delim)) for (const l of batch) { held.push(l); if (held.length > n) await out(held.shift()); }
      return;
    }
    let left = n;
    if (!left) return;
    for await (const c of all) {
      if (bytes) { await out(c.subarray(0, left)); left -= Math.min(left, c.length); }
      else {
        let at = 0;
        while (left && (at = indexOf(c, delim, at) + 1)) left--;
        await out(left ? c : c.subarray(0, at));
      }
      if (!left) break;
    }
  }, (f, e) => (e.code === "EISDIR" ? `error reading ${quote(f)}: ${reason(e)}` : `cannot open ${quote(f)} for reading: ${reason(e)}`));
});
