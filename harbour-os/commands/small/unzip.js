// Page: harbour-os/commands.md.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { run, out, note, reason, Fail, quote } from "../lib/cli.js";
import { glob } from "../lib/regex.js";
import { ask } from "../lib/ask.js";
import { strftime } from "../lib/date.js";

const table = Int32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = zlib.crc32 ?? ((b) => { let c = -1; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; });

function entries(data) {
  let at = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (at < 0 || at + 22 > data.length) return null;
  let count = data.readUInt16LE(at + 10), start = data.readUInt32LE(at + 16), size = data.readUInt32LE(at + 12);
  let shift = at - size - start;
  if (start === 0xffffffff || count === 0xffff || size === 0xffffffff) {
    const z = data.lastIndexOf(Buffer.from([0x50, 0x4b, 6, 6]));
    if (z < 0) return null;
    count = Number(data.readBigUInt64LE(z + 32)); size = Number(data.readBigUInt64LE(z + 40)); start = Number(data.readBigUInt64LE(z + 48));
    shift = z - size - start;
  }
  const list = [];
  let p = start + shift;
  for (let i = 0; i < count; i++) {
    if (data.readUInt32LE(p) !== 0x02014b50) return null;
    const nameLength = data.readUInt16LE(p + 28), extra = data.readUInt16LE(p + 30), comment = data.readUInt16LE(p + 32);
    const e = {
      made: data[p + 5], flags: data.readUInt16LE(p + 8), method: data.readUInt16LE(p + 10), time: data.readUInt32LE(p + 12), crc: data.readUInt32LE(p + 16),
      packed: data.readUInt32LE(p + 20), size: data.readUInt32LE(p + 24), attrs: data.readUInt32LE(p + 38), local: data.readUInt32LE(p + 42),
      name: data.subarray(p + 46, p + 46 + nameLength).toString(),
    };
    for (let x = p + 46 + nameLength; x + 4 <= p + 46 + nameLength + extra; x += 4 + data.readUInt16LE(x + 2)) {
      if (data.readUInt16LE(x) !== 1) continue;
      let q = x + 4;
      for (const k of ["size", "packed", "local"]) if (e[k] === 0xffffffff) { e[k] = Number(data.readBigUInt64LE(q)); q += 8; }
    }
    e.local += shift;
    e.date = new Date(1980 + (e.time >>> 25), ((e.time >>> 21) & 15) - 1, (e.time >>> 16) & 31, (e.time >>> 11) & 31, (e.time >>> 5) & 63, (e.time & 31) * 2);
    list.push(e);
    p += 46 + nameLength + extra + comment;
  }
  return list;
}
function content(data, e) {
  if (e.flags & 1) throw new Fail("encrypted files are not supported", 81);
  const from = e.local + 30 + data.readUInt16LE(e.local + 26) + data.readUInt16LE(e.local + 28);
  const packed = data.subarray(from, from + e.packed);
  if (e.method !== 0 && e.method !== 8) throw new Fail(`unsupported compression method ${e.method}`, 81);
  let made;
  try { made = e.method ? zlib.inflateRawSync(packed) : packed; } catch { throw new Fail("invalid compressed data", 2); }
  if (crc32(made) >>> 0 !== e.crc) throw new Fail("bad CRC", 2);
  return made;
}
run("unzip", async (argv) => {
  const o = {}, names = [], excluded = [];
  let archive, folder, excluding = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a[0] === "-" && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        const c = a[j];
        if (c === "d") { folder = a.slice(j + 1) || argv[++i]; if (!folder) throw new Fail("must specify directory to extract to with -d", 10); excluding = false; break; }
        if (c === "x") { excluding = true; continue; }
        if (!"lonqptjZ1".includes(c) || c === "Z") { if (!(c === "Z" && a === "-Z1")) throw new Fail(`option -${c} is not supported`, 10); o.names = true; break; }
        o[c] = (o[c] ?? 0) + 1;
      }
    } else if (archive === undefined) archive = a;
    else (excluding ? excluded : names).push(a);
  }
  if (archive === undefined) throw new Fail("usage: unzip [-lnoqptj] FILE.zip [NAME...] [-x NAME...] [-d FOLDER]", 10);
  let data, file = archive;
  for (const f of [archive, archive + ".zip", archive + ".ZIP"]) { try { data = fs.readFileSync(f); file = f; break; } catch { /* try the next */ } }
  if (!data) throw new Fail(`cannot find or open ${archive}, ${archive}.zip or ${archive}.ZIP.`, 9);
  let all;
  try { all = entries(data); } catch { all = null; }
  if (!all) out(`Archive:  ${file}\n`);
  if (!all) throw new Fail(`${file}: End-of-central-directory signature not found. This is not a zip file, or it is cut short.`, 9);
  const found = names.map(() => false);
  const wanted = all.filter((e) => {
    if (excluded.some((g) => glob(g).test(e.name))) return false;
    let yes = !names.length;
    names.forEach((n, i) => { if (glob(n).test(e.name)) yes = found[i] = true; });
    return yes;
  });
  const missing = () => { let code = 0; names.forEach((n, i) => { if (!found[i]) { note(`caution: filename not matched:  ${n}`); code = 11; } }); return code; };
  if (o.names) { for (const e of wanted) out(e.name + "\n"); return missing(); }
  if (o.l) {
    if (!(o.q > 0)) out(`Archive:  ${file}\n`);
    out("  Length      Date    Time    Name\n---------  ---------- -----   ----\n");
    let total = 0;
    for (const e of wanted) { total += e.size; out(`${String(e.size).padStart(9)}  ${strftime("%Y-%m-%d %H:%M", e.date)}   ${e.name}\n`); }
    out(`---------                     -------\n${String(total).padStart(9)}                     ${wanted.length} file${wanted.length === 1 ? "" : "s"}\n`);
    return missing();
  }
  if (!o.q && !o.p) out(`Archive:  ${file}\n`);
  let code = 0, always = !!o.o, never = !!o.n;
  const root = path.resolve(folder ?? ".");
  if (!o.p && !o.t && folder) {
    try { fs.mkdirSync(root); } catch (e) { if (e.code !== "EEXIST") throw new Fail(`checkdir: cannot create extraction directory: ${folder}: ${reason(e)}`, 2); }
  }
  for (const e of wanted) {
    try {
      if (o.p) { if (!e.name.endsWith("/")) await out(content(data, e)); continue; }
      if (o.t) { content(data, e); if (!o.q) out(`    testing: ${e.name.padEnd(22)}   OK\n`); continue; }
      let name = o.j ? e.name.slice(e.name.lastIndexOf("/") + 1) : e.name;
      if (!name) continue;
      const parts = name.split("/").filter((p) => p !== "" && p !== ".");
      if (parts.includes("..")) { note(`warning:  skipped "../" path component(s) in ${e.name}`); code = Math.max(code, 1); }
      const safe = parts.filter((p) => p !== "..").join("/");
      if (!safe) continue;
      const target = path.join(root, safe);
      const shown = (folder ? folder.replace(/\/?$/, "/") : "") + safe;
      // Nothing is written through a link to outside the folder.
      let parent = path.dirname(target);
      while (!fs.existsSync(parent)) parent = path.dirname(parent);
      const real = fs.realpathSync(parent), base = fs.existsSync(root) ? fs.realpathSync(root) : root;
      if (real !== base && !real.startsWith(base.replace(/\/?$/, "/"))) { note(`${shown}: skipped, as it goes through a link to outside the folder`); code = 2; continue; }
      const unix = e.made === 3 ? e.attrs >>> 16 : 0;
      if (e.name.endsWith("/")) {
        if (!fs.existsSync(target)) { fs.mkdirSync(target, { recursive: true }); if (!o.q) out(`   creating: ${shown}/\n`); }
        continue;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      let there = null;
      try { there = fs.lstatSync(target); } catch { /* new */ }
      if (there && never) continue;
      if (there && !always) {
        if (!process.stdin.isTTY) { note(`${shown} already exists; use -o to replace it or -n to leave it`); code = 1; continue; }
        if (!(await ask(`replace ${shown}? [y/N] `))) continue;
      }
      if (there) fs.unlinkSync(target);
      const made = content(data, e);
      const link = (unix & 0o170000) === 0o120000;
      if (link) fs.symlinkSync(made.toString(), target);
      else {
        fs.writeFileSync(target, made);
        if (unix & 0o777) fs.chmodSync(target, unix & 0o777);
        try { fs.utimesSync(target, e.date, e.date); } catch { /* not every runtime can */ }
      }
      if (!o.q) out(`${link ? "    linking" : e.method ? "  inflating" : " extracting"}: ${shown.padEnd(22)}  ${link ? "-> " + made : ""}\n`);
    } catch (x) {
      if (x.fail) { note(`${e.name}: ${x.message}`); code = Math.max(code, x.code); }
      else if (x.code) { note(`error:  cannot create ${e.name}: ${reason(x)}`); code = Math.max(code, 50); }
      else throw x;
    }
  }
  return Math.max(code, missing());
}, { failure: 2 });
