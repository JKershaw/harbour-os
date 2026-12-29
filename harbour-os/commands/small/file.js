// Page: harbour-os/commands.md. Knows the kinds of file a project is likely to hold.
import fs from "node:fs";
import { isUtf8 } from "node:buffer";
import { run, out, parse, Fail, reason } from "../lib/cli.js";

function image(b) {
  if (b.subarray(0, 8).equals(Buffer.from("\x89PNG\r\n\x1a\n", "latin1")) && b.length > 24) return [`PNG image data, ${b.readUInt32BE(16)} x ${b.readUInt32BE(20)}, ${b[24]}-bit${["/color grayscale", "", "/color RGB", " colormap", " gray+alpha", "", "/color RGBA"][b[25]] ?? ""}, ${b[28] ? "" : "non-"}interlaced`, "image/png"];
  const head = b.subarray(0, 12).toString("latin1");
  if (/^GIF8[79]a/.test(head)) return [`GIF image data, version ${head.slice(3, 6)}, ${b.readUInt16LE(6)} x ${b.readUInt16LE(8)}`, "image/gif"];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["JPEG image data", "image/jpeg"];
  if (head.startsWith("RIFF") && head.slice(8) === "WEBP") return ["RIFF (little-endian) data, Web/P image", "image/webp"];
  if (head.startsWith("RIFF") && head.slice(8) === "WAVE") return ["RIFF (little-endian) data, WAVE audio", "audio/x-wav"];
  return null;
}
function identify(b) {
  if (!b.length) return ["empty", "inode/x-empty"];
  const found = image(b);
  if (found) return found;
  const head = b.subarray(0, 300).toString("latin1");
  const magic = [
    [/^%PDF-(\d\.\d)/, (m) => [`PDF document, version ${m[1]}`, "application/pdf"]],
    [/^PK\x03\x04/, () => ["Zip archive data", "application/zip"]],
    [/^\x1f\x8b/, () => ["gzip compressed data", "application/gzip"]],
    [/^BZh/, () => ["bzip2 compressed data", "application/x-bzip2"]],
    [/^\xfd7zXZ\x00/, () => ["XZ compressed data", "application/x-xz"]],
    [/^\x00asm/, () => [`WebAssembly (wasm) binary module version 0x${b[4]?.toString(16)} (MVP)`, "application/wasm"]],
    [/^\x7fELF/, () => [`ELF ${b[4] === 2 ? "64" : "32"}-bit ${b[5] === 2 ? "MSB" : "LSB"} executable`, "application/x-executable"]],
    [/^\x00\x01\x00\x00\x00/, () => ["TrueType Font data", "font/sfnt"]],
    [/^wOF2/, () => ["Web Open Font Format (Version 2)", "font/woff2"]],
    [/^wOFF/, () => ["Web Open Font Format", "font/woff"]],
    [/^\x00\x00\x01\x00/, () => ["MS Windows icon resource", "image/vnd.microsoft.icon"]],
    [/^SQLite format 3\x00/, () => ["SQLite 3.x database", "application/vnd.sqlite3"]],
    [/^ID3/, () => ["Audio file with ID3", "audio/mpeg"]],
    [/^.{4}ftyp/s, () => ["ISO Media", "video/mp4"]],
    [/^.{257}ustar/s, () => ["POSIX tar archive", "application/x-tar"]],
  ];
  for (const [re, make] of magic) { const m = re.exec(head); if (m) return make(m); }
  let end = b.length;
  // A piece cut from a longer file may end part way through a character.
  if (b.length === 65536) while (end && (b[end - 1] & 0xc0) === 0x80) end--;
  if (b.length === 65536 && b[end - 1] >= 0xc0) end--;
  const piece = b.subarray(0, end);
  if (piece.some((c) => c < 7 || (c > 13 && c < 27) || (c > 27 && c < 32))) return ["data", "application/octet-stream"];
  const ascii = piece.every((c) => c < 128);
  const charset = ascii ? "ASCII" : isUtf8(piece) ? "Unicode text, UTF-8" : "ISO-8859";
  const kind = `${charset} text`;
  const s = piece.toString("utf8");
  const extra = (s.includes("\r\n") ? ", with CRLF line terminators" : !s.includes("\n") ? ", with no line terminators" : "") + (s.includes("\x1b") ? ", with escape sequences" : "");
  const shebang = /^#! ?(\S+)(?: +(\S+))?/.exec(s);
  if (shebang) {
    const prog = /env$/.test(shebang[1]) ? shebang[2] : shebang[1].split("/").pop();
    const script = { sh: ["POSIX shell script", "text/x-shellscript"], bash: ["Bourne-Again shell script", "text/x-shellscript"], node: ["Node.js script executable", "application/javascript"], python3: ["Python script", "text/x-script.python"], python: ["Python script", "text/x-script.python"] }[prog] ?? [`a ${shebang[1]}${shebang[2] ? " " + shebang[2] : ""} script`, "text/plain"];
    return [`${script[0]}, ${kind} executable${extra}`, script[1]];
  }
  if (/^\s*[[{]/.test(s) && b.length < 65536) { try { JSON.parse(s); return ["JSON text data", "application/json"]; } catch { /* not JSON */ } }
  if (/^\s*(<!doctype html|<html)/i.test(s)) return [`HTML document, ${kind}${extra}`, "text/html"];
  if (/^<\?xml[^>]*>\s*<svg|^<svg[\s>]/.test(s)) return ["SVG Scalable Vector Graphics image", "image/svg+xml"];
  if (/^<\?xml /.test(s)) return [`XML 1.0 document, ${kind}${extra}`, "text/xml"];
  return [kind + extra, "text/plain"];
}
run("file", async (argv) => {
  const { o, args } = parse(argv, { short: "biLh", long: { brief: "b", mime: "i", "mime-type": "mime", "mime-encoding": "enc", dereference: "L", "no-dereference": "h" } });
  if (!args.length) throw new Fail("Usage: file [-biL] [--mime-type] FILE...");
  const width = Math.max(...args.map((a) => [...a].length));
  for (const f of args) {
    let text, mime, charset = "binary";
    try {
      const st = f === "-" ? null : o.L ? fs.statSync(f) : fs.lstatSync(f);
      if (st?.isSymbolicLink()) {
        const to = fs.readlinkSync(f);
        [text, mime] = [`${fs.existsSync(f) ? "" : "broken "}symbolic link to ${to}`, "inode/symlink"];
      } else if (st?.isDirectory()) [text, mime] = ["directory", "inode/directory"];
      else if (st?.isFIFO()) [text, mime] = ["fifo (named pipe)", "inode/fifo"];
      else {
        const fd = f === "-" ? 0 : fs.openSync(f, "r");
        const b = Buffer.alloc(65536);
        let n = 0, got;
        while (n < b.length && (got = fs.readSync(fd, b, n, b.length - n, null)) > 0) n += got;
        if (fd) fs.closeSync(fd);
        const data = b.subarray(0, n);
        [text, mime] = identify(data);
        if (mime.startsWith("text/") || mime === "application/json" || mime === "application/javascript") charset = data.every((c) => c < 128) ? "us-ascii" : isUtf8(data) ? "utf-8" : "iso-8859-1";
      }
    } catch (e) { if (!e.code) throw e; [text, mime] = [`cannot open \`${f}' (${reason(e)})`, "cannot open"]; }
    const value = o.mime ? mime : o.enc ? charset : o.i ? `${mime}; charset=${charset}` : text;
    out((o.b ? "" : `${f === "-" ? "/dev/stdin" : f}:${" ".repeat(width - [...f].length + 1)}`) + value + "\n");
  }
});
