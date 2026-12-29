// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, problem, reason, quote, Fail } from "../lib/cli.js";
import { userName, groupName, modeString, typeName, blocks } from "../lib/files.js";
import { convert, unescape } from "../lib/format.js";
import { strftime } from "../lib/date.js";
run("stat", async (argv) => {
  const { o, args } = parse(argv, { short: "Lc:tf", long: { dereference: "L", "format:": "c", "printf:": "printf", terse: "t", "file-system": "f" } });
  if (o.f) throw new Fail("-f (file systems) is not supported by Harbour's stat; use df");
  if (!args.length) throw new Fail("missing operand");
  const time = (ms) => (ms ? strftime("%Y-%m-%d %H:%M:%S.%N %z", new Date(ms), false, Math.floor((((ms % 1000) + 1000) % 1000) * 1e6)) : "-");
  for (const f of args) {
    let st;
    try { st = f === "-" ? fs.fstatSync(0) : o.L ? fs.statSync(f) : fs.lstatSync(f); } catch (e) { problem(`cannot statx ${quote(f)}: ${reason(e)}`); continue; }
    const link = st.isSymbolicLink() ? fs.readlinkSync(f) : null;
    const birth = st.birthtimeMs > 0 ? st.birthtimeMs : 0;
    const value = (c) => ({
      n: f, N: link === null ? quote(f) : `${quote(f)} -> ${quote(link)}`, s: st.size, b: blocks(st), B: 512, o: st.blksize ?? 4096, f: st.mode.toString(16), F: typeName(st),
      a: (st.mode & 0o7777).toString(8), A: modeString(st), u: st.uid, g: st.gid, U: userName(st.uid), G: groupName(st.gid), h: st.nlink, i: st.ino, d: st.dev, D: st.dev.toString(16),
      x: time(st.atimeMs), y: time(st.mtimeMs), z: time(st.ctimeMs), w: time(birth), X: Math.floor(st.atimeMs / 1000), Y: Math.floor(st.mtimeMs / 1000), Z: Math.floor(st.ctimeMs / 1000), W: Math.floor(birth / 1000),
      t: (st.rdev >> 8).toString(16), T: (st.rdev & 255).toString(16), m: "?",
    })[c];
    const fill = (format) => format.replace(/%([-+ #0']*)(\d*)(?:\.(\d+))?([a-zA-Z%])/g, (all, flags, width, precision, c) => {
      if (c === "%") return "%";
      const v = value(c);
      return convert(flags, Number(width), precision === undefined ? undefined : Number(precision), "s", v ?? "?");
    });
    if (o.printf !== undefined) out(unescape(fill(o.printf))[0]);
    else if (o.c !== undefined) out(fill(o.c) + "\n");
    else if (o.t) out(fill("%n %s %b %f %u %g %D %i %h %t %T %X %Y %Z %W %o\n"));
    else {
      const device = `${st.dev >> 8},${st.dev & 255}`;
      out(`  File: ${f}${link === null ? "" : ` -> ${link}`}\n  Size: ${String(st.size).padEnd(10)}\tBlocks: ${String(blocks(st)).padEnd(10)} IO Block: ${String(st.blksize ?? 4096).padEnd(6)} ${typeName(st)}\nDevice: ${device}\tInode: ${String(st.ino).padEnd(11)} Links: ${st.nlink}\n` +
        fill(`Access: (${(st.mode & 0o7777).toString(8).padStart(4, "0")}/%A)  Uid: (%5u/%8U)   Gid: (%5g/%8G)\nAccess: %x\nModify: %y\nChange: %z\n Birth: %w\n`));
    }
  }
});
