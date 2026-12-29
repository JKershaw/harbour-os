// Page: harbour-os/commands.md. tar archives: ustar, with the GNU long names that the original writes.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { once } from "node:events";
import { run, out, err, note, problem, reason, Fail, quote, chunks, integer, status } from "../lib/cli.js";
import { join, list, userName, groupName, modeString } from "../lib/files.js";
import { glob } from "../lib/regex.js";
import { strftime } from "../lib/date.js";

function options(argv) {
  const o = { files: [], exclude: [], strip: 0 };
  const long = { create: "c", extract: "x", get: "x", list: "t", file: "f", gzip: "z", gunzip: "z", verbose: "v", directory: "C", "to-stdout": "O", "keep-old-files": "k", "preserve-permissions": "p", "same-permissions": "p", "files-from": "T", append: "r", update: "u", bzip2: "j", xz: "J", dereference: "h", "auto-compress": "a" };
  const needs = (k) => "fCT".includes(k);
  const set = (k, value) => {
    if ("cxt".includes(k)) { if (o.mode && o.mode !== k) throw new Fail("You may not specify more than one '-Acdtrux' option", 2); o.mode = k; }
    else if (k === "f") o.f = value();
    else if (k === "C") o.files.push({ cd: value() });
    else if (k === "T") for (const l of fs.readFileSync(value(), "utf8").split("\n")) { if (l) o.files.push(l); }
    else if ("zvOkphamo".includes(k)) o[k] = true;
    else if (k === "j" || k === "J") throw new Fail(`only gzip compression is supported, not ${k === "j" ? "bzip2" : "xz"}`, 2);
    else if (k === "r" || k === "u") throw new Fail("adding to an archive (-r, -u) is not supported", 2);
    else throw new Fail(`invalid or unsupported option -- '${k}'`, 64);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const take = () => { if (i + 1 >= argv.length) throw new Fail("option requires an argument", 2); return argv[++i]; };
    if (a.startsWith("--") && a.length > 2) {
      const eq = a.indexOf("="), key = a.slice(2, eq < 0 ? undefined : eq);
      const value = () => (eq < 0 ? take() : a.slice(eq + 1));
      if (key === "exclude") o.exclude.push(value());
      else if (key === "exclude-from") o.exclude.push(...fs.readFileSync(value(), "utf8").split("\n").filter(Boolean));
      else if (key === "strip-components") o.strip = integer(value(), "number of elements", 2);
      else if (key === "no-same-owner" || key === "no-same-permissions" || key === "numeric-owner" || key === "no-xattrs" || key === "force-local") continue;
      else if (key === "wildcards") o.wildcards = true;
      else if (long[key]) set(long[key], value);
      else throw new Fail(`unrecognized or unsupported option '${a}'`, 2);
    } else if (a.startsWith("-") && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        const rest = a.slice(j + 1);
        if (needs(a[j])) { set(a[j], () => rest || take()); break; }
        set(a[j]);
      }
    } else if (i === 0) {
      // The old style: "tar xzf a.tgz".
      for (const k of a) set(k, take);
    } else o.files.push(a);
  }
  if (!o.mode) throw new Fail("You must specify one of the '-Acdtrux', '--delete' or '--test-label' options", 2);
  return o;
}

const octal = (n, width) => n.toString(8).padStart(width - 1, "0") + "\0";
function header({ name, mode, uid, gid, size, mtime, type, link = "", uname, gname }) {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100);
  h.write(octal(mode, 8), 100);
  h.write(octal(uid > 0o7777777 ? 0 : uid, 8), 108);
  h.write(octal(gid > 0o7777777 ? 0 : gid, 8), 116);
  h.write(octal(size, 12), 124);
  h.write(octal(Math.max(0, mtime), 12), 136);
  h.write("        ", 148);
  h.write(type, 156);
  h.write(link, 157, 100);
  h.write("ustar  \0", 257);
  h.write(uname, 265, 31);
  h.write(gname, 297, 31);
  h.write(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}
const listing = (e) => {
  const kind = { 5: "d", 2: "l", 1: "h" }[e.type] ?? "-";
  const st = { mode: e.mode, isDirectory: () => false, isSymbolicLink: () => false, isFIFO: () => false, isSocket: () => false, isCharacterDevice: () => false, isBlockDevice: () => false };
  const who = `${e.uname || e.uid}/${e.gname || e.gid}`;
  const size = String(e.size);
  return `${kind}${modeString(st).slice(1)} ${who} ${size.padStart(Math.max(size.length, 18 - who.length))} ${strftime("%Y-%m-%d %H:%M", new Date(e.mtime * 1000))} ${e.name}${e.type === "2" ? " -> " + e.link : e.type === "1" ? " link to " + e.link : ""}\n`;
};

async function create(o) {
  if (!o.files.some((f) => typeof f === "string")) throw new Fail("Cowardly refusing to create an empty archive", 2);
  const stdout = !o.f || o.f === "-";
  const gz = o.z || (o.a && /\.(t?gz)$/.test(o.f ?? ""));
  let zip = null, fd = null, failedWrite = null;
  if (!stdout) {
    try { fd = fs.openSync(path.resolve(o.f), "w"); } catch (e) { throw new Fail(`${o.f}: Cannot open: ${reason(e)}\ntar: Error is not recoverable: exiting now`, 2); }
  }
  const sink = async (b) => { if (stdout) await out(b); else fs.writeSync(fd, b); };
  let written = 0;
  if (gz) {
    zip = zlib.createGzip();
    failedWrite = (async () => { for await (const c of zip) await sink(c); })();
  }
  const put = async (b) => {
    written += b.length;
    if (zip) { if (!zip.write(b)) await once(zip, "drain"); } else await sink(b);
  };
  const pad = async (n) => { if (n % 512) await put(Buffer.alloc(512 - (n % 512))); };
  const excluded = o.exclude.map((g) => glob(g.replace(/\/$/, "")));
  // -v goes to standard error when the archive itself is on standard output.
  const say = (e) => { const t = o.v > 1 ? listing(e) : e.name + "\n"; if (o.v) stdout ? err(t) : out(t); };
  const archive = fd === null ? null : fs.fstatSync(fd);
  const links = new Map();
  let warned = false;
  async function add(file, name) {
    const parts = name.split("/");
    if (excluded.some((r) => r.test(name) || parts.some((_, i) => i && r.test(parts.slice(i).join("/"))) || r.test(parts.at(-1)))) return;
    let st;
    try { st = o.h ? fs.statSync(file) : fs.lstatSync(file); } catch (e) { return problem(`${name}: Cannot stat: ${reason(e)}`, 2); }
    if (archive && st.ino === archive.ino && st.dev === archive.dev) return note(`${name}: file is the archive; not dumped`);
    let shown = name;
    if (shown.startsWith("/")) { if (!warned) note("Removing leading `/' from member names"); warned = true; shown = shown.replace(/^\/+/, ""); }
    const e = { name: shown, mode: st.mode & 0o7777, uid: st.uid, gid: st.gid, size: 0, mtime: Math.floor(st.mtimeMs / 1000), type: "0", link: "", uname: userName(st.uid), gname: groupName(st.gid) };
    let data = null;
    if (st.isDirectory()) { e.type = "5"; e.name = shown.replace(/\/?$/, "/"); }
    else if (st.isSymbolicLink()) { e.type = "2"; e.link = fs.readlinkSync(file); }
    else if (st.isFile()) {
      const id = `${st.dev}:${st.ino}`;
      if (st.nlink > 1 && links.has(id)) { e.type = "1"; e.link = links.get(id); }
      else {
        if (st.nlink > 1) links.set(id, shown);
        try { data = fs.readFileSync(file); } catch (x) { return problem(`${name}: Cannot open: ${reason(x)}`, 2); }
        e.size = data.length;
      }
    } else return note(`${name}: unknown file type; file ignored`);
    for (const [kind, text] of [["K", e.link], ["L", e.name]]) {
      if (Buffer.byteLength(text) <= 100) continue;
      const long = Buffer.from(text + "\0");
      await put(header({ name: "././@LongLink", mode: 0o644, uid: 0, gid: 0, size: long.length, mtime: 0, type: kind, uname: "root", gname: "root" }));
      await put(long); await pad(long.length);
    }
    say(e);
    await put(header(e));
    if (data) { await put(data); await pad(data.length); }
    if (e.type === "5") {
      let names;
      try { names = list(file); } catch (x) { return problem(`${name}: Cannot open: ${reason(x)}`, 2); }
      for (const n of names) await add(join(file, n), join(name, n));
    }
  }
  let at = process.cwd();
  for (const f of o.files) {
    if (typeof f === "string") await add(path.resolve(at, f) + (f.endsWith("/") ? "/" : ""), f.replace(/(?<!^)\/+$/, ""));
    else { at = path.resolve(at, f.cd); if (!fs.existsSync(at)) throw new Fail(`${f.cd}: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now`, 2); }
  }
  // Two empty records end it, filled out to the 10 KiB the original writes.
  await put(Buffer.alloc(1024));
  if (written % 10240) await put(Buffer.alloc(10240 - (written % 10240)));
  if (zip) { zip.end(); await failedWrite; }
  if (fd !== null) fs.closeSync(fd);
  if (status) note("Exiting with failure status due to previous errors");
  return status;
}

const broken = (why) => new Fail(`${why}\ntar: Error is not recoverable: exiting now`, 2);
async function read(o) {
  let source = chunks(!o.f || o.f === "-" ? "-" : o.f);
  let buffer = Buffer.alloc(0);
  let first;
  try { first = await source.next(); } catch (e) { if (!e.code) throw e; throw broken(`${o.f}: Cannot open: ${reason(e)}`); }
  // Compressed archives are recognised without -z.
  const rest = (async function* () { while (!first.done) { yield first.value; first = await source.next(); } })();
  let stream = rest;
  if (!first.done && first.value[0] === 0x1f && first.value[1] === 0x8b) {
    const gunzip = zlib.createGunzip();
    (async () => { for await (const c of rest) if (!gunzip.write(c)) await once(gunzip, "drain"); gunzip.end(); })().catch((e) => gunzip.destroy(e));
    stream = gunzip;
  } else if (o.z && !first.done) throw broken("gzip: stdin: not in gzip format");
  const iterator = stream[Symbol.asyncIterator]();
  const take = async (n) => {
    const parts = [buffer];
    let have = buffer.length;
    while (have < n) {
      let next;
      try { next = await iterator.next(); } catch (e) { throw broken(`gzip: ${e.message}`); }
      if (next.done) break;
      parts.push(next.value); have += next.value.length;
    }
    const all = parts.length > 1 ? Buffer.concat(parts) : buffer;
    buffer = all.subarray(n);
    return all.subarray(0, n);
  };
  const wanted = o.files.filter((f) => typeof f === "string").map((f) => ({ name: f.replace(/\/+$/, ""), re: o.wildcards ? glob(f) : null, found: false }));
  const excluded = o.exclude.map((g) => glob(g));
  let into = process.cwd();
  for (const f of o.files) if (typeof f !== "string") into = path.resolve(into, f.cd);
  if (o.mode === "x" && !fs.existsSync(into)) throw broken(`${into}: Cannot open: No such file or directory`);
  const later = [];
  let longName = null, longLink = null, pax = {}, seen = false, warnedDots = false;
  const text = (h, from, length) => { const s = h.subarray(from, from + length); const z = s.indexOf(0); return s.subarray(0, z < 0 ? length : z).toString(); };
  const number = (h, from, length) => {
    if (h[from] & 0x80) return Number(BigInt("0x" + h.subarray(from + 1, from + length).toString("hex")));
    return parseInt(text(h, from, length).trim() || "0", 8);
  };
  for (;;) {
    const h = await take(512);
    if (h.length < 512) {
      if (!seen) throw broken("This does not look like a tar archive");
      if (h.length) throw broken("Unexpected EOF in archive");
      break;
    }
    if (h.every((b) => !b)) break;
    const sum = h.reduce((a, b, i) => a + (i >= 148 && i < 156 ? 32 : b), 0);
    if (sum !== number(h, 148, 8)) throw broken(seen ? "Skipping to next header failed" : "This does not look like a tar archive");
    seen = true;
    const type = String.fromCharCode(h[156] || 48);
    const size = pax.size !== undefined ? Number(pax.size) : number(h, 124, 12);
    const padded = Math.ceil(size / 512) * 512;
    if ("LKxg".includes(type)) {
      const data = (await take(padded)).subarray(0, size);
      if (type === "L") longName = data.toString().replace(/\0+$/, "");
      if (type === "K") longLink = data.toString().replace(/\0+$/, "");
      if (type === "x") for (let p = 0; p < data.length; ) {
        const space = data.indexOf(32, p), length = Number(data.subarray(p, space));
        if (!length) break;
        const record = data.subarray(space + 1, p + length - 1).toString(), eq = record.indexOf("=");
        pax[record.slice(0, eq)] = record.slice(eq + 1);
        p += length;
      }
      continue;
    }
    const prefix = h.subarray(257, 263).toString() === "ustar\0" ? text(h, 345, 155) : "";
    const e = {
      name: pax.path ?? longName ?? (prefix ? prefix + "/" : "") + text(h, 0, 100),
      link: pax.linkpath ?? longLink ?? text(h, 157, 100),
      mode: number(h, 100, 8) & 0o7777, uid: number(h, 108, 8), gid: number(h, 116, 8), size: type === "0" || type === "7" ? size : 0,
      mtime: pax.mtime !== undefined ? Math.floor(Number(pax.mtime)) : number(h, 136, 12), type: type === "7" ? "0" : type, uname: text(h, 265, 32), gname: text(h, 297, 32),
    };
    longName = longLink = null; pax = {};
    if (e.type === "0" && e.name.endsWith("/")) e.type = "5";
    const bare = e.name.replace(/\/+$/, "");
    let chosen = !wanted.length;
    for (const w of wanted) if (w.re ? w.re.test(bare) : bare === w.name || bare.startsWith(w.name + "/")) { chosen = true; w.found = true; }
    if (chosen && excluded.some((r) => { const p = bare.split("/"); return p.some((_, i) => r.test(p.slice(i).join("/"))) || p.some((x) => r.test(x)); })) chosen = false;
    let name = e.name;
    if (o.strip) {
      const parts = e.name.split("/").filter(Boolean);
      if (parts.length <= o.strip) chosen = false;
      name = parts.slice(o.strip).join("/") + (e.type === "5" ? "/" : "");
    }
    const skip = async () => { let left = padded; while (left) { const b = await take(Math.min(left, 1 << 20)); if (!b.length) throw broken("Unexpected EOF in archive"); left -= b.length; } };
    if (!chosen) { await skip(); continue; }
    if (o.mode === "t") {
      out(o.v ? listing(e) : e.name + "\n");
      await skip();
      continue;
    }
    if (o.v) o.O ? err(e.name + "\n") : out(name + "\n");
    if (o.O) {
      let left = size;
      while (left) { const b = await take(Math.min(left, 1 << 20)); if (!b.length) throw broken("Unexpected EOF in archive"); left -= b.length; await out(b); }
      await take(padded - size);
      continue;
    }
    // Nothing is ever written outside the folder being unpacked into.
    let rel = name.replace(/^\/+/, "");
    if (rel.split("/").includes("..")) { problem(`${name}: Member name contains '..'`, 2); await skip(); continue; }
    const target = path.join(into, rel);
    // `./` is that folder itself, and what is above it isn't asked.
    let parent = path.relative(into, target) ? path.dirname(target) : into;
    while (!fs.existsSync(parent) && parent !== path.dirname(parent)) parent = path.dirname(parent);
    const real = fs.realpathSync(parent), root = fs.realpathSync(into);
    if (real !== root && !real.startsWith(root.replace(/\/?$/, "/"))) { problem(`${name}: Cannot open: it goes through a link to outside the folder`, 2); await skip(); continue; }
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      let there = null;
      try { there = fs.lstatSync(target); } catch { /* new */ }
      if (e.type === "5") {
        if (!there) fs.mkdirSync(target);
        later.push([target, e]);
      } else {
        if (there) {
          if (o.k) { problem(`${name}: Cannot open: File exists`, 2); await skip(); continue; }
          if (there.isDirectory()) fs.rmdirSync(target); else fs.unlinkSync(target);
        }
        if (e.type === "2") fs.symlinkSync(e.link, target);
        else if (e.type === "1") fs.linkSync(path.join(into, e.link.split("/").filter(Boolean).slice(o.strip).join("/")), target);
        else if (e.type === "0") {
          const fd = fs.openSync(target, "wx", 0o600);
          let left = size;
          while (left) { const b = await take(Math.min(left, 1 << 20)); if (!b.length) throw broken("Unexpected EOF in archive"); fs.writeSync(fd, b); left -= b.length; }
          fs.closeSync(fd);
          await take(padded - size);
          fs.chmodSync(target, o.p ? e.mode : e.mode & 0o777 & ~process.umask());
          if (!o.m) try { fs.utimesSync(target, e.mtime, e.mtime); } catch { /* not every runtime can */ }
        } else { note(`${name}: Unknown file type '${e.type}', extracted as normal file`); await skip(); }
      }
    } catch (x) {
      if (x.fail) throw x;
      problem(`${name}: Cannot open: ${reason(x)}`, 2);
      await skip();
    }
  }
  for (const [dir, e] of later.reverse()) {
    try {
      fs.chmodSync(dir, o.p ? e.mode : e.mode & 0o777 & ~process.umask());
      if (!o.m) fs.utimesSync(dir, e.mtime, e.mtime);
    } catch { /* not every runtime can */ }
  }
  for (const w of wanted) if (!w.found) problem(`${w.name}: Not found in archive`, 2);
  if (status) note("Exiting with failure status due to previous errors");
  return status;
}
run("tar", async (argv) => {
  const o = options(argv);
  o.v = argv.reduce((n, a, i) => n + (a === "--verbose" ? 1 : (i === 0 || a[0] === "-") && a[1] !== "-" ? (a.split("f")[0].match(/v/g)?.length ?? 0) : 0), 0) || (o.v ? 1 : 0);
  return o.mode === "c" ? create(o) : read(o);
}, { failure: 2 });
