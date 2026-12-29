// Page: harbour-os/commands.md. Bytes as hex, and back.
import fs from "node:fs";
import { run, out, chunks, decode, Fail } from "../lib/cli.js";

const number = (t) => {
  const m = /^\+?(-?)(0x[0-9a-fA-F]+|0[0-7]*|[1-9]\d*)$/.exec(t ?? "");
  if (!m) throw new Fail(`invalid number '${t}'`);
  return (m[1] ? -1 : 1) * (m[2].startsWith("0x") ? parseInt(m[2], 16) : m[2].length > 1 && m[2][0] === "0" ? parseInt(m[2], 8) : Number(m[2]));
};
run("xxd", async (argv) => {
  const o = { seek: 0, offset: 0 }, files = [];
  const valued = { l: "len", len: "len", s: "seek", seek: "seek", c: "cols", cols: "cols", g: "group", groupsize: "group", o: "offset", n: "name", name: "name" };
  const flags = { p: "plain", ps: "plain", postscript: "plain", plain: "plain", r: "reverse", revert: "reverse", i: "include", include: "include", u: "upper", uppercase: "upper", b: "bits", bits: "bits", d: "decimal" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { files.push(...argv.slice(i + 1)); break; }
    if (a[0] !== "-" || a.length < 2) { files.push(a); continue; }
    const t = a.replace(/^--?/, "");
    if (Object.hasOwn(flags, t)) { o[flags[t]] = true; continue; }
    const key = Object.hasOwn(valued, t) ? t : Object.hasOwn(valued, t[0]) ? t[0] : null;
    if (!key) throw new Fail(`option ${a} is not supported`);
    const value = key === t ? argv[++i] : t.slice(1);
    o[valued[key]] = valued[key] === "name" ? value : number(value);
  }
  const [input = "-", output, extra] = files;
  if (extra !== undefined) throw new Fail("usage: xxd [options] [infile [outfile]]");
  if (o.reverse) return back(o, input, output);
  const cols = o.cols || (o.plain ? 30 : o.include ? 12 : o.bits ? 6 : 16);
  if (cols < 0 || (cols > 256 && !o.plain && !o.include)) throw new Fail("invalid number of columns (max. 256).");
  const group = o.group ?? (o.bits ? 1 : 2);
  const fd = output === undefined || output === "-" ? null : fs.openSync(output, "w");
  const put = (s, encoding) => (fd === null ? out(s, encoding) : void fs.writeSync(fd, Buffer.from(s, encoding)));
  const hex = (b) => (o.upper ? b.toString(16).toUpperCase() : b.toString(16)).padStart(2, "0");
  let size = null;
  if (input !== "-") try { const s = fs.statSync(input); if (s.isFile()) size = s.size; } catch { /* said when it is opened */ }
  let skip = o.seek;
  if (skip < 0) { if (size === null) throw new Fail("Sorry, cannot seek."); skip = Math.max(0, size + skip); }
  const variable = input === "-" ? o.name : (o.name ?? input).replace(/^(\d)/, "__$1").replace(/[^A-Za-z0-9]/g, "_");
  if (o.include && variable !== undefined) await put(`unsigned char ${variable}[] = {\n`);
  let at = 0, left = o.len ?? Infinity, held = Buffer.alloc(0), count = 0;
  const line = (b) => {
    if (o.plain) return put(Array.from(b, hex).join("") + "\n");
    if (o.include) {
      const s = (count ? ",\n" : "") + "  " + Array.from(b, (x) => (o.upper ? "0X" : "0x") + hex(x)).join(", ");
      count += b.length;
      return put(s);
    }
    let text = "";
    for (let i = 0; i < cols; i++) {
      if (i && group && i % group === 0) text += " ";
      text += i < b.length ? (o.bits ? b[i].toString(2).padStart(8, "0") : hex(b[i])) : " ".repeat(o.bits ? 8 : 2);
    }
    const address = (skip + at + o.offset).toString(o.decimal ? 10 : 16).padStart(8, "0");
    return put(`${address}: ${text}  ${Array.from(b, (x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : ".")).join("")}\n`);
  };
  let toSkip = skip;
  if (left > 0) for await (let c of chunks(input)) {
    if (toSkip >= c.length) { toSkip -= c.length; continue; }
    if (toSkip) { c = c.subarray(toSkip); toSkip = 0; }
    if (c.length > left) c = c.subarray(0, left);
    left -= c.length;
    held = held.length ? Buffer.concat([held, c]) : c;
    let from = 0;
    for (; held.length - from >= cols; from += cols) { await line(held.subarray(from, from + cols)); at += cols; }
    held = Buffer.from(held.subarray(from));
    if (!left) break;
  }
  if (held.length) { await line(held); at += held.length; }
  if (o.include) {
    if (count) await put("\n");
    if (variable !== undefined) await put(`};\nunsigned int ${variable}_len = ${count};\n`);
  }
  if (fd !== null) fs.closeSync(fd);
  return 0;
});

/** A dump back into bytes. Into a file it writes at the places the dump names, and leaves the rest. */
async function back(o, input, output) {
  if (o.include || o.bits) throw new Fail("sorry, cannot revert this type of hexdump");
  const all = [];
  for await (const c of chunks(input)) all.push(c);
  const [text] = decode(Buffer.concat(all));
  const pieces = [];
  if (o.plain) pieces.push([0, Buffer.from(text.replace(/[^0-9a-fA-F]/g, ""), "hex")]);
  else for (const line of text.split("\n")) {
    const m = /^\s*([0-9a-fA-F]+):\s?(.*)$/.exec(line);
    if (!m) continue;
    // Two spaces end the hex.
    const digits = m[2].split("  ")[0].replace(/\s/g, "");
    pieces.push([parseInt(m[1], 16) + o.seek, Buffer.from(/^[0-9a-fA-F]*/.exec(digits)[0], "hex")]);
  }
  if (output === undefined || output === "-") {
    let at = 0;
    for (const [where, b] of pieces) {
      const to = o.plain ? at : where;
      if (to < at) throw new Fail("sorry, cannot seek backwards.");
      if (to > at) await out(Buffer.alloc(to - at));
      await out(b); at = to + b.length;
    }
  } else {
    const fd = fs.openSync(output, fs.constants.O_WRONLY | fs.constants.O_CREAT, 0o666);
    let at = 0;
    for (const [where, b] of pieces) { const to = o.plain ? at : where; fs.writeSync(fd, b, 0, b.length, to); at = to + b.length; }
    fs.closeSync(fd);
  }
  return 0;
}
