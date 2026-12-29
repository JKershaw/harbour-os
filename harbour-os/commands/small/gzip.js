// Page: harbour-os/commands.md. gzip and gunzip.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { once } from "node:events";
import { run, out, parse, note, problem, reason, Fail, chunks, setStatus, status } from "../lib/cli.js";
const name = path.basename(process.argv[1]) === "gunzip" ? "gunzip" : "gzip";

function unpack(data) {
  if (data.length < 2 || data[0] !== 0x1f || data[1] !== 0x8b) throw new Fail("not in gzip format");
  try { return zlib.gunzipSync(data); } catch (e) { throw new Fail(e.code === "Z_BUF_ERROR" ? "unexpected end of file" : "invalid compressed data--format violated"); }
}
function pack(data, level, file, st, keepName) {
  const body = zlib.gzipSync(data, { level });
  body[9] = 3; // made on Unix
  if (!keepName) return body;
  const head = Buffer.from(body.subarray(0, 10));
  head[3] = 8;
  head.writeUInt32LE(Math.floor(st.mtimeMs / 1000), 4);
  return Buffer.concat([head, Buffer.from(path.basename(file) + "\0"), body.subarray(10)]);
}
/** Standard input to standard output, as it comes. */
async function stream(decompress, level) {
  const z = decompress ? zlib.createGunzip() : zlib.createGzip({ level });
  const done = (async () => { for await (const c of z) await out(c); })();
  done.catch(() => {});
  let head = Buffer.alloc(0);
  try {
    for await (const c of chunks("-")) {
      if (decompress && head.length < 2) {
        head = Buffer.concat([head, c.subarray(0, 2)]);
        if (head.length >= 2 && (head[0] !== 0x1f || head[1] !== 0x8b)) throw new Fail("not in gzip format");
      }
      if (!z.write(c)) await once(z, "drain");
    }
    if (decompress && head.length < 2) throw new Fail("not in gzip format");
    z.end();
    await done;
  } catch (e) {
    if (String(e.code).startsWith("Z_")) throw new Fail(e.code === "Z_BUF_ERROR" ? "unexpected end of file" : "invalid compressed data--format violated");
    throw e;
  }
}
run(name, async (argv) => {
  const { o, opts, args } = parse(argv, { short: "cdkfnNqtlrv123456789S:h", long: { stdout: "c", "to-stdout": "c", decompress: "d", uncompress: "d", keep: "k", force: "f", "no-name": "n", name: "N", quiet: "q", test: "t", list: "l", recursive: "r", verbose: "v", fast: "1", best: "9", "suffix:": "S" } });
  if (o.l || o.v) throw new Fail(`option -${o.l ? "l" : "v"} is not supported`);
  const decompress = name === "gunzip" || o.d || o.t;
  if (o.N && decompress) throw new Fail("taking the name from inside the file (-N) is not supported");
  const level = Number(opts.map(([k]) => k).filter((k) => /^\d$/.test(k)).pop() ?? 6);
  const suffix = o.S ?? ".gz";
  const files = args.length ? [...args] : ["-"];
  const warn = (m) => { if (!o.q) note(m); if (status === 0) setStatus(2); };
  while (files.length) {
    const f = files.shift();
    try {
      if (f === "-") {
        if (!decompress && process.stdout.isTTY && !o.f) throw new Fail("compressed data not written to a terminal. Use -f to force compression.");
        await stream(decompress, level);
        continue;
      }
      let file = f, st;
      try { st = fs.lstatSync(file); } catch (e) {
        if (!decompress || f.endsWith(suffix)) throw e;
        file = f + suffix; st = fs.lstatSync(file);
      }
      if (st.isDirectory()) {
        if (o.r) files.unshift(...fs.readdirSync(file).sort().map((n) => path.join(file, n)).filter((n) => !decompress || n.endsWith(suffix) || fs.statSync(n).isDirectory()));
        else warn(`${file} is a directory -- ignored`);
        continue;
      }
      if (st.isSymbolicLink() && !o.f && !o.c) { problem(`${file}: Too many levels of symbolic links`); continue; }
      if (st.isSymbolicLink()) st = fs.statSync(file);
      // As the original: a device or a pipe is never replaced by a file.
      if (!st.isFile()) { warn(`${file} is not a directory or a regular file - ignored`); continue; }
      let target = null;
      if (!o.c && !o.t) {
        if (decompress) {
          const m = /(\.gz|-gz|\.z|-z|_z|\.Z|\.tgz|\.taz)$/.exec(file);
          if (file.endsWith(suffix)) target = file.slice(0, -suffix.length);
          else if (m) target = file.slice(0, -m[0].length) + (/^\.t/.test(m[0]) ? ".tar" : "");
          else { warn(`${file}: unknown suffix -- ignored`); continue; }
        } else {
          if (file.endsWith(suffix)) { warn(`${file} already has ${suffix} suffix -- unchanged`); continue; }
          target = file + suffix;
        }
        if (st.nlink > 1 && !o.f && !o.k) { warn(`${file} has ${st.nlink - 1} other links -- unchanged`); continue; }
        if (!o.f && fs.existsSync(target)) { warn(`${target} already exists;\tnot overwritten`); continue; }
      }
      const data = fs.readFileSync(file);
      const made = decompress ? unpack(data) : pack(data, level, file, st, !o.n);
      if (o.t) continue;
      if (o.c) { await out(made); continue; }
      fs.writeFileSync(target, made);
      try { fs.chmodSync(target, st.mode & 0o7777); fs.utimesSync(target, st.atime, st.mtime); } catch { /* not every runtime can */ }
      if (!o.k) fs.unlinkSync(file);
    } catch (e) {
      if (e.fail) problem(`${f === "-" ? "stdin" : f}: ${e.message}`);
      else if (e.code) problem(`${e.path ?? f}: ${reason(e)}`);
      else throw e;
    }
  }
});
