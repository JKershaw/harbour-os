// Page: harbour-os/commands.md.
import crypto from "node:crypto";
import { run, out, parse, chunks, readAll, problem, reason, note, Fail } from "../lib/cli.js";
async function sum(f) {
  const h = crypto.createHash("sha256");
  for await (const c of chunks(f)) h.update(c);
  return h.digest("hex");
}
run("sha256sum", async (argv) => {
  const { o, args } = parse(argv, { short: "cbtzw", long: { check: "c", binary: "b", text: "t", quiet: "q", status: "s", "ignore-missing": "m", tag: "tag", zero: "z", warn: "w", strict: "strict" } });
  const files = args.length ? args : ["-"];
  if (!o.c) {
    for (const f of files) {
      try {
        const h = await sum(f);
        const odd = !o.z && /[\n\\]/.test(f);
        const shown = odd ? f.replaceAll("\\", "\\\\").replaceAll("\n", "\\n") : f;
        out((odd ? "\\" : "") + (o.tag ? `SHA256 (${shown}) = ${h}` : `${h} ${o.b ? "*" : " "}${shown}`) + (o.z ? "\0" : "\n"));
      } catch (e) { if (!e.code) throw e; problem(`${f}: ${reason(e)}`); }
    }
    return;
  }
  let code = 0;
  for (const list of files) {
    let lines;
    try { lines = (await readAll(list)).toString().split("\n"); } catch (e) { problem(`${list}: ${reason(e)}`); continue; }
    let good = 0, bad = 0, unread = 0, odd = 0;
    for (const line of lines) {
      if (!line || line[0] === "#") continue;
      const m = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line) ?? /^SHA256 \((.+)\) = ([0-9a-fA-F]{64})$/.exec(line);
      if (!m) { odd++; continue; }
      const [want, file] = line.startsWith("SHA256 (") ? [m[2], m[1]] : [m[1], m[2]];
      try {
        const ok = (await sum(file)) === want.toLowerCase();
        good++;
        if (!ok) bad++;
        if (!o.s && !(ok && o.q)) out(`${file}: ${ok ? "OK" : "FAILED"}\n`);
      } catch (e) {
        if (o.m && e.code === "ENOENT") continue;
        unread++;
        note(`${file}: ${reason(e)}`);
        if (!o.s) out(`${file}: FAILED open or read\n`);
      }
    }
    const from = list === "-" ? "'standard input'" : list;
    if (!good && !unread) { note(`${from}: ${odd ? "no properly formatted checksum lines found" : "no file was verified"}`); code = 1; continue; }
    if (!o.s) {
      if (odd) note(`WARNING: ${odd} line${odd > 1 ? "s are" : " is"} improperly formatted`);
      if (unread) note(`WARNING: ${unread} listed file${unread > 1 ? "s" : ""} could not be read`);
      if (bad) note(`WARNING: ${bad} computed checksum${bad > 1 ? "s" : ""} did NOT match`);
    }
    if (bad || unread || (o.strict && odd)) code = 1;
  }
  return code || undefined;
});
