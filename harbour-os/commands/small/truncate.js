// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, parse, problem, reason, Fail, quote, status } from "../lib/cli.js";
run("truncate", (argv) => {
  const { o, args } = parse(argv, { short: "cs:r:", long: { "no-create": "c", "size:": "s", "reference:": "r" } });
  if (o.s === undefined && o.r === undefined) throw new Fail("you must specify either '--size' or '--reference'");
  let how = "", size = null;
  if (o.s !== undefined) {
    const m = /^\s*([<>/%]?)\s*([+-]?)(\d*)\s*([KMGTPE](?:i?B)?|k(?:i?B)?)?$/.exec(o.s);
    if (!m || (!m[3] && !m[4]) || (m[1] && m[2])) throw new Fail(`Invalid number: ${quote(o.s)}`);
    const unit = m[4] ? BigInt(m[4].endsWith("B") && !m[4].endsWith("iB") ? 1000 : 1024) ** BigInt("KMGTPE".indexOf(m[4][0].toUpperCase()) + 1) : 1n;
    how = m[1] || m[2]; size = Number(BigInt(m[3] || 1) * unit);
    if (!Number.isSafeInteger(size)) throw new Fail(`Invalid number: ${quote(o.s)}: Value too large for defined data type`);
    if ((how === "/" || how === "%") && !size) throw new Fail("division by zero");
  }
  if (!args.length) throw new Fail("missing file operand");
  const ref = o.r === undefined ? null : fs.statSync(o.r).size;
  if (ref !== null && size !== null && !how) throw new Fail("you must specify a relative '--size' with '--reference'");
  for (const file of args) {
    let fd;
    try {
      try { fd = fs.openSync(file, o.c ? fs.constants.O_WRONLY : fs.constants.O_WRONLY | fs.constants.O_CREAT, 0o666); }
      catch (e) { if (o.c && e.code === "ENOENT") continue; throw e; }
      const from = ref ?? fs.fstatSync(fd).size;
      const to = size === null ? from : how === "+" ? from + size : how === "-" ? Math.max(0, from - size) : how === "<" ? Math.min(from, size)
        : how === ">" ? Math.max(from, size) : how === "/" ? from - (from % size) : how === "%" ? Math.ceil(from / size) * size : size;
      fs.ftruncateSync(fd, to);
    } catch (e) {
      if (!e.code) throw e;
      problem(`cannot open ${quote(file)} for writing: ${reason(e)}`);
    } finally { if (fd !== undefined) { fs.closeSync(fd); fd = undefined; } }
  }
  return status;
});
