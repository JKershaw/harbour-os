// Page: harbour-os/commands.md. Makes and changes .zip files. What an archive already holds is copied as it is.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { run, out, err, readAll, reason, Fail, quote } from "../lib/cli.js";
import { glob } from "../lib/regex.js";

const table = Int32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = zlib.crc32 ?? ((b) => { let c = -1; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; });
const STORED = /\.(zip|gz|tgz|png|jpe?g|gif|webp|mp3|mp4|webm|zst|xz|bz2|7z|jar|woff2?)$/i;

/** The entries of an archive: their names, their entry in the list at the end, and all that stands before their data. */
function entries(data, file) {
  const bad = () => new Fail(`zip error: Zip file structure invalid (${file})`, 3);
  const at = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (at < 0 || at + 22 > data.length) throw bad();
  const count = data.readUInt16LE(at + 10), size = data.readUInt32LE(at + 12), start = data.readUInt32LE(at + 16);
  if (count === 0xffff || start === 0xffffffff) throw new Fail("zip error: archives of this size (zip64) can't be changed here", 3);
  const shift = at - size - start;
  const list = [];
  for (let i = 0, p = start + shift; i < count; i++) {
    if (p + 46 > data.length || data.readUInt32LE(p) !== 0x02014b50) throw bad();
    const n = data.readUInt16LE(p + 28), extra = data.readUInt16LE(p + 30), note = data.readUInt16LE(p + 32);
    const local = data.readUInt32LE(p + 42) + shift, packed = data.readUInt32LE(p + 20);
    let length = 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28) + packed;
    // Some say their sizes after the data.
    if (data.readUInt16LE(local + 6) & 8) length += data.readUInt32LE(local + length) === 0x08074b50 ? 16 : 12;
    list.push({ name: data.toString("utf8", p + 46, p + 46 + n), central: Buffer.from(data.subarray(p, p + 46 + n + extra + note)), local: data.subarray(local, local + length), time: data.readUInt32LE(p + 12) });
    p += 46 + n + extra + note;
  }
  return list;
}
const dosTime = (d) => (d.getFullYear() < 1980 ? (1 << 21) | (1 << 16) : (((d.getFullYear() - 1980) << 25) | ((d.getMonth() + 1) << 21) | (d.getDate() << 16) | (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) >>> 0);
/** A new entry. */
function make(name, data, mode, when, level) {
  if (data.length >= 0xffffffff) throw new Fail(`zip error: ${name} is too big`, 3);
  const n = Buffer.from(name);
  const packed = level && data.length && !STORED.test(name) ? zlib.deflateRawSync(data, { level }) : null;
  const made = packed && packed.length < data.length ? packed : data;
  const utc = Buffer.alloc(9); utc.writeUInt16LE(0x5455, 0); utc.writeUInt16LE(5, 2); utc[4] = 1; utc.writeInt32LE(Math.floor(when / 1000) | 0, 5);
  const fields = Buffer.alloc(26);
  fields.writeUInt16LE(20, 0); fields.writeUInt16LE(n.length === name.length ? 0 : 0x800, 2); fields.writeUInt16LE(made === data ? 0 : 8, 4);
  fields.writeUInt32LE(dosTime(when), 6); fields.writeUInt32LE(crc32(data) >>> 0, 10); fields.writeUInt32LE(made.length, 14); fields.writeUInt32LE(data.length, 18); fields.writeUInt16LE(n.length, 22); fields.writeUInt16LE(utc.length, 24);
  const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), fields, n, utc, made]);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(0x031e, 4); fields.copy(central, 6, 0, 26);
  central.writeUInt32LE((((mode & 0xffff) << 16) | (name.endsWith("/") ? 0x10 : 0)) >>> 0, 38);
  const smaller = data.length ? Math.round((1 - made.length / data.length) * 100) : 0;
  return { name, local, central: Buffer.concat([central, n, utc]), time: dosTime(when), how: made === data ? "stored 0%" : `deflated ${smaller}%` };
}
function archive(list) {
  const parts = [], centrals = [];
  let at = 0;
  for (const e of list) {
    const c = Buffer.from(e.central); c.writeUInt32LE(at, 42);
    parts.push(e.local); centrals.push(c); at += e.local.length;
  }
  const size = centrals.reduce((a, c) => a + c.length, 0);
  if (list.length >= 0xffff || at + size >= 0xffffffff) throw new Fail("zip error: that is too big for an archive made here (it would need zip64)", 3);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length, 8); end.writeUInt16LE(list.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...centrals, end]);
}

run("zip", async (argv) => {
  const o = { level: 6 }, names = [], excluded = [], included = [];
  let into = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-x" || a === "-i") {
      // Patterns go on until the next option.
      into = a === "-x" ? excluded : included;
      continue;
    }
    if (a[0] === "-" && a.length > 1) {
      into = null;
      const long = { "--recurse-paths": "r", "--quiet": "q", "--junk-paths": "j", "--delete": "d", "--update": "u", "--freshen": "f", "--no-dir-entries": "D", "--symlinks": "y" }[a];
      for (const c of long ?? a.slice(1)) {
        if (/\d/.test(c)) o.level = Number(c);
        else if ("rqjdufDyXo9".includes(c)) o[c] = true;
        else throw new Fail(`zip error: Invalid command arguments (option -${c} is not supported)`, 16);
      }
      continue;
    }
    (into ?? names).push(a);
  }
  let [file, ...wanted] = names;
  if (!file) throw new Fail("zip error: no archive is named. usage: zip [-rqj] file.zip files...", 16);
  const stream = file === "-";
  if (!stream && !path.basename(file).includes(".")) file += ".zip";
  const say = (t) => (o.q ? undefined : stream ? err(t) : out(t));
  const old = !stream && fs.existsSync(file) ? entries(await readAll(file), file) : [];
  const list = new Map(old.map((e) => [e.name, e]));
  const match = (patterns, name) => patterns.some((p) => glob(p).test(name));
  let changed = 0, code = 0;

  if (o.d) {
    if (!fs.existsSync(file)) { out(`\nzip error: Nothing to do! (${file})\n`); return 12; }
    for (const name of [...list.keys()]) if (match(wanted, name) && !match(excluded, name)) { list.delete(name); changed++; say(`deleting: ${name}\n`); }
    for (const w of wanted) if (!old.some((e) => glob(w).test(e.name))) say(`\tzip warning: name not matched: ${w}\n`);
  } else {
    const found = [], seen = new Set();
    const self = stream ? null : path.resolve(file);
    const add = (at, stat) => {
      if (self && path.resolve(at) === self) return;
      let name = path.posix.normalize(at).replace(/^(\.\.\/|\/)+/, "").replace(/^\.$/, "");
      if (stat.isDirectory()) name = name && name.replace(/\/?$/, "/");
      if (o.j) name = stat.isDirectory() ? "" : path.posix.basename(name);
      if (!name || (stat.isDirectory() && o.D)) return;
      if (match(excluded, name) || (included.length && !match(included, name))) return;
      if (seen.has(name)) { if (o.j) throw new Fail(`zip error: Invalid command arguments (cannot repeat names in zip file: ${name})`, 16); return; }
      seen.add(name); found.push({ at, name, stat });
    };
    const walk = (at) => {
      let stat;
      try { stat = o.y ? fs.lstatSync(at) : fs.statSync(at); } catch (e) { say(`\tzip warning: ${e.code === "ENOENT" ? "name not matched" : reason(e)}: ${at}\n`); return; }
      add(at, stat);
      if (stat.isDirectory() && o.r) for (const n of fs.readdirSync(at).sort()) walk(at === "." ? n : `${at.replace(/\/$/, "")}/${n}`);
    };
    // With no names, -u and -f look at what the archive already holds.
    if (!wanted.length && (o.u || o.f)) wanted = [...list.keys()].filter((n) => fs.existsSync(n));
    for (const w of wanted) {
      if (w !== "-") { walk(w); continue; }
      found.push({ name: "-", data: await readAll("-"), stat: { mode: 0o100600, mtime: new Date(), isDirectory: () => false, isSymbolicLink: () => false } });
    }
    for (const f of found) {
      const before = list.get(f.name);
      if (o.f && !before) continue;
      if ((o.u || o.f) && before && dosTime(f.stat.mtime) <= before.time) continue;
      let data;
      try { data = f.data ?? (f.stat.isDirectory() ? Buffer.alloc(0) : f.stat.isSymbolicLink() ? Buffer.from(fs.readlinkSync(f.at)) : fs.readFileSync(f.at)); }
      catch (e) { err(`\tzip warning: could not open for reading: ${f.at}: ${reason(e)}\n`); code = 18; continue; }
      const made = make(f.name, data, f.stat.mode, f.stat.mtime, f.stat.isSymbolicLink() ? 0 : o.level);
      list.set(f.name, made); changed++;
      say(`${before ? "updating" : "  adding"}: ${f.name} (${made.how})\n`);
    }
  }
  if (!changed) {
    if ((o.u || o.f) && fs.existsSync(file)) return 12;
    (stream ? err : out)(`\nzip error: Nothing to do! (${file})\n`);
    return 12;
  }
  const bytes = archive([...list.values()]);
  if (stream) { await out(bytes); return code; }
  if (!list.size) err("\tzip warning: zip file empty\n");
  const part = `${file}.${process.pid}.tmp`;
  try { fs.writeFileSync(part, bytes); fs.renameSync(part, file); }
  catch (e) { fs.rmSync(part, { force: true }); throw new Fail(`zip I/O error: ${reason(e)}: ${quote(file)}`, 15); }
  return code;
}, { failure: 15 });
