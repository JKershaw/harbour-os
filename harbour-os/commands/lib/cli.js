// Page: harbour-os/commands.md. What every small command shares: options, errors, output, input.
import { inTab } from "./here.js";
import fs from "node:fs";
import { isUtf8 } from "node:buffer";

export class Fail extends Error {
  constructor(message, code = 1) { super(message); this.code = code; this.fail = true; }
}

export let name = "harbour";
export let status = 0;
export const setName = (n) => { name = n; };
export const setStatus = (n) => { status = n; };

const REASONS = {
  ENOENT: "No such file or directory", ENOTDIR: "Not a directory", EISDIR: "Is a directory",
  EACCES: "Permission denied", EPERM: "Operation not permitted", EEXIST: "File exists",
  ENOTEMPTY: "Directory not empty", ELOOP: "Too many levels of symbolic links",
  ENAMETOOLONG: "File name too long", EROFS: "Read-only file system", EBUSY: "Device or resource busy",
  EXDEV: "Invalid cross-device link", ENOSPC: "No space left on device", EINVAL: "Invalid argument",
  ENOSYS: "Function not implemented",
};
export const reason = (e) => REASONS[e?.code] ?? e?.message ?? String(e);

/** A name as coreutils shows it in messages. */
export const quote = (s) => (s.includes("'") ? `"${s}"` : `'${s}'`);

// ---- output ----
let waiting = null;
function gone(e) {
  if (e.code === "EPIPE") process.exit(141);
  process.exit(status || 1);
}
process.stdout.on("error", gone);
process.stderr.on("error", () => {});

let pending = [], size = 0, scheduled = false, broken = false, unheard = 0;
const direct = () => process.stdout.isTTY;
export function flush() {
  if (!pending.length) return;
  const all = pending.length === 1 ? pending[0] : Buffer.concat(pending);
  pending = []; size = 0; unheard += all.length;
  if (!process.stdout.write(all, (e) => { if (e) broken ||= e.code === "EPIPE"; })) waiting ??= new Promise((ok) => process.stdout.once("drain", () => { waiting = null; ok(); }));
  // A loop that never stops for a moment hears nothing, not even that its reader has gone.
  else if (unheard > 262144) waiting ??= new Promise((ok) => setTimeout(() => { waiting = null; ok(); }, 1));
  else return;
  unheard = 0;
}
/**
 * For a command that may never end. A runtime may take everything that is written, so a writer
 * has to stop for a moment to hear that its reader has gone.
 */
export async function outForEver(block) {
  out(block);
  flush();
  await (waiting ?? new Promise((ok) => setTimeout(ok, 1)));
}

/** Writes to standard output. Await it in loops that can produce a lot. */
export function out(data, encoding = "utf8") {
  const b = typeof data === "string" ? Buffer.from(data, encoding) : data;
  if (!b.length) return waiting;
  pending.push(b); size += b.length;
  if (size > 65536 || direct()) flush();
  else if (!scheduled) { scheduled = true; setImmediate(() => { scheduled = false; flush(); }); }
  return waiting;
}
export function err(text) { flush(); process.stderr.write(text); }
/** Whether messages go without the command's name before them, as some originals write theirs. */
let bare = false;
export function note(message) { err(bare ? `${message}\n` : `${name}: ${message}\n`); }
/** Reports a problem, carries on, and makes the exit code fail. */
export function problem(message, code = 1) { note(message); status = Math.max(status, code); }

// ---- options ----
/**
 * GNU-style options. `spec.short` is like getopt ("ab:c::"), `spec.long` maps a long name
 * to a short letter or a key, with a trailing ":" for a value or "::" for an optional one.
 * @returns {{opts: [string,string|true][], o: Record<string,any>, args: string[]}}
 */
export function parse(argv, { short = "", long = {}, stopAtOperand = false, code = 1, numeric = null } = {}) {
  const opts = [], args = [];
  const kind = {};
  for (const m of short.matchAll(/([^:])(:{0,2})/g)) kind[m[1]] = m[2].length;
  const bad = (what) => new Fail(`${what}\nTry '${name} --help' for more information.`, code);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { args.push(...argv.slice(i + 1)); break; }
    if (a.length < 2 || a[0] !== "-") {
      if (stopAtOperand) { args.push(...argv.slice(i)); break; }
      args.push(a); continue;
    }
    if (numeric && /^-\d+$/.test(a)) { opts.push([numeric, a.slice(1)]); continue; }
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const given = a.slice(2, eq < 0 ? undefined : eq);
      let key = given;
      const names = Object.keys(long).map((k) => k.replace(/:+$/, ""));
      if (!names.includes(key)) {
        const near = names.filter((n) => n.startsWith(given));
        if (near.length !== 1) throw bad(`unrecognized or unsupported option '${a}'`);
        key = near[0];
      }
      const full = Object.keys(long).find((k) => k.replace(/:+$/, "") === key);
      const takes = full.length - key.length;
      let value = eq < 0 ? true : a.slice(eq + 1);
      if (takes === 1 && eq < 0) {
        if (i + 1 >= argv.length) throw bad(`option '--${key}' requires an argument`);
        value = argv[++i];
      } else if (takes === 0 && eq >= 0) throw bad(`option '--${key}' doesn't allow an argument`);
      opts.push([long[full] || key, value]);
      continue;
    }
    for (let j = 1; j < a.length; j++) {
      const c = a[j];
      if (!(c in kind)) throw bad(`invalid or unsupported option -- '${c}'`);
      if (!kind[c]) { opts.push([c, true]); continue; }
      let value = a.slice(j + 1);
      if (!value && kind[c] === 1) {
        if (i + 1 >= argv.length) throw bad(`option requires an argument -- '${c}'`);
        value = argv[++i];
      }
      opts.push([c, value || (kind[c] === 2 ? true : value)]);
      break;
    }
  }
  const o = {};
  for (const [k, v] of opts) o[k] = v;
  return { opts, o, args };
}

export function integer(text, what, code = 1) {
  if (!/^\s*[+-]?\d+$/.test(text)) throw new Fail(`invalid ${what}: ${quote(String(text))}`, code);
  return Number(text);
}

// ---- input ----
/** The bytes of a file, or of standard input for "-", a piece at a time. */
export async function* chunks(path) {
  // Read from the stream, and not by name: the runtime has no /dev/stdin.
  if (path === "-" || path === "/dev/stdin") {
    for await (const c of process.stdin) yield c;
    return;
  }
  // In a tab a loop that reads a file without an end rests now and then, to hear that its reader has gone.
  const endless = inTab && (path === "/dev/zero" || path === "/dev/urandom");
  const rest = () => new Promise((ok) => setTimeout(ok, 2));
  // Where there is no /dev/zero, the zeros are made here.
  if (path === "/dev/zero" && !fs.existsSync(path)) for (;;) { await rest(); yield Buffer.alloc(65536); }
  const fd = fs.openSync(path, "r");
  try {
    if (fs.fstatSync(fd).isDirectory()) throw Object.assign(new Error("Is a directory"), { code: "EISDIR" });
    for (;;) {
      if (endless) await rest();
      const b = Buffer.allocUnsafe(65536);
      const n = fs.readSync(fd, b, 0, b.length, null);
      if (!n) return;
      yield b.subarray(0, n);
    }
  } finally { fs.closeSync(fd); }
}
export async function readAll(path) {
  const all = [];
  let size = 0;
  for await (const c of chunks(path)) {
    hold(size += c.length);
    all.push(c);
  }
  return Buffer.concat(all);
}
export const indexOf = (b, byte, from) => b.indexOf(byte, from);

/** The most that a command holds at once. Much more takes the tab down, or all of a computer's memory. */
export const MOST = 256 << 20;
export function hold(size) { if (size > MOST) throw new Fail("too much to hold in memory", 2); }
/**
 * For what keeps a value of its own for every line, which costs far more than the line's bytes. Takes what this gave
 * last time and the piece that came.
 */
export function holdLines(weight, piece, delim = 10) {
  let lines = 0;
  for (let at = 0; (at = piece.indexOf(delim, at) + 1);) lines++;
  hold((weight += piece.length + 100 * lines) / 2);
  return weight;
}

/** Arrays of lines as they arrive. Each line is a Buffer that keeps its delimiter. */
export async function* lineBatches(source, delim = 10) {
  let rest = [];
  let held = 0;
  for await (const c of typeof source === "string" ? chunks(source) : source) {
    const batch = [];
    let from = 0, at;
    while ((at = indexOf(c, delim, from)) >= 0) {
      const piece = c.subarray(from, at + 1);
      batch.push(rest.length ? Buffer.concat([...rest, piece]) : piece);
      rest = []; from = at + 1;
    }
    // A line that doesn't end is held until it does.
    if (batch.length) held = 0;
    if (from < c.length) { rest.push(c.subarray(from)); hold(held += c.length - from); }
    if (batch.length) yield batch;
  }
  if (rest.length) yield [Buffer.concat(rest)];
}
/**
 * Text that goes back to the same bytes: UTF-8 when the bytes are UTF-8, else one
 * character for each byte. Returns [text, encoding].
 */
export function decode(b) {
  const s = b.toString("utf8");
  // isUtf8 is asked only when the decoding looks wrong.
  if (!s.includes("\ufffd") || isUtf8(b)) return [s, "utf8"];
  return [b.toString("latin1"), "latin1"];
}
/** A line without its delimiter, decoded. */
export function text(line, delim = 10) {
  const n = line.length;
  return decode(n && line[n - 1] === delim ? line.subarray(0, n - 1) : line);
}
/** Runs fn for each file given (or standard input), reporting the bad ones and carrying on. */
export async function eachFile(files, fn, say = (f, e) => `${f}: ${reason(e)}`, code = 1) {
  for (const f of files.length ? files : ["-"]) {
    try { await fn(f); } catch (e) {
      if (!e.code || e.fail) throw e;
      problem(say(f, e), code);
    }
  }
}

// ---- starting ----
export async function run(commandName, main, { failure = 1, bare: unnamed = false } = {}) {
  name = commandName;
  bare = unnamed;
  const argv = process.argv.slice(2);
  let code;
  try {
    if (argv[0] === "--version" && !["echo", "printf", "test", "[", "true", "false"].includes(name)) {
      out(`${name} (Harbour OS)\n`); code = 0;
    } else if (argv.length === 1 && argv[0] === "--help" && !["echo", "printf", "test", "[", "true", "false", "grep", "rg", "sed"].includes(name)) {
      out(`${name}: Harbour OS's own version of this command. It takes the usual options that are in common use, and says so when it can't do one.\n`); code = 0;
    } else code = await main(argv);
  } catch (e) {
    if (e?.fail) { if (e.message) note(e.message); code = e.code; }
    else if (e?.code && REASONS[e.code]) { note(e.path ? `${e.path}: ${reason(e)}` : reason(e)); code = failure; }
    else if (e instanceof RangeError) { note(e.message); code = failure; }
    else { note(`internal error: ${e?.stack ?? e}`); code = failure || 2; }
  }
  // A command that says 0 after reporting a bad file has still failed.
  exit(code || status);
}
export function exit(code) {
  flush();
  process.exitCode = code;
  // Leave only when what was written has gone, and don't wait for unread input.
  // A reader that left is found out by the last write, sometimes only just now.
  const leave = () => process.exit(broken || process.stdout.errored?.code === "EPIPE" ? 141 : code);
  process.stdout.write("", () => process.stderr.write("", leave));
}
