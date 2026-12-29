// Page: harbour-os/commands.md. test, and [.
import { mayRun } from "../lib/spawn.js";
import fs from "node:fs";
import path from "node:path";
import { run, Fail, quote } from "../lib/cli.js";
const name = path.basename(process.argv[1]) === "[" ? "[" : "test";

const stat = (p, follow = true) => { try { return p === "" ? null : follow ? fs.statSync(p) : fs.lstatSync(p); } catch { return null; } };
const access = (p, mode) => { try { fs.accessSync(p, mode); return p !== ""; } catch { return false; } };
const UNARY = {
  "-e": (p) => !!stat(p), "-f": (p) => !!stat(p)?.isFile(), "-d": (p) => !!stat(p)?.isDirectory(), "-h": (p) => !!stat(p, false)?.isSymbolicLink(), "-L": (p) => !!stat(p, false)?.isSymbolicLink(),
  "-r": (p) => access(p, fs.constants.R_OK), "-w": (p) => access(p, fs.constants.W_OK), "-x": (p) => { try { return p !== "" && mayRun(p); } catch { return false; } }, "-s": (p) => (stat(p)?.size ?? 0) > 0,
  "-b": (p) => !!stat(p)?.isBlockDevice(), "-c": (p) => !!stat(p)?.isCharacterDevice(), "-p": (p) => !!stat(p)?.isFIFO(), "-S": (p) => !!stat(p)?.isSocket(),
  "-g": (p) => !!(stat(p)?.mode & 0o2000), "-u": (p) => !!(stat(p)?.mode & 0o4000), "-k": (p) => !!(stat(p)?.mode & 0o1000),
  "-O": (p) => stat(p)?.uid === process.geteuid?.(), "-G": (p) => stat(p)?.gid === process.getegid?.(), "-N": (p) => { const s = stat(p); return !!s && s.mtimeMs > s.atimeMs; },
  "-t": (fd) => /^\d+$/.test(fd) && !!(Number(fd) === 0 ? process.stdin.isTTY : Number(fd) === 1 ? process.stdout.isTTY : Number(fd) === 2 && process.stderr.isTTY),
  "-z": (s) => s === "", "-n": (s) => s !== "",
};
const whole = (s) => {
  if (!/^\s*[+-]?\d+\s*$/.test(s)) throw new Fail(`invalid integer ${quote(s)}`, 2);
  return BigInt(s.trim().replace(/^\+/, ""));
};
const mtime = (p) => stat(p)?.mtimeMs;
const BINARY = {
  "=": (a, b) => a === b, "==": (a, b) => a === b, "!=": (a, b) => a !== b, "<": (a, b) => a < b, ">": (a, b) => a > b,
  "-eq": (a, b) => whole(a) === whole(b), "-ne": (a, b) => whole(a) !== whole(b), "-lt": (a, b) => whole(a) < whole(b), "-le": (a, b) => whole(a) <= whole(b), "-gt": (a, b) => whole(a) > whole(b), "-ge": (a, b) => whole(a) >= whole(b),
  "-nt": (a, b) => mtime(a) !== undefined && (mtime(b) === undefined || mtime(a) > mtime(b)), "-ot": (a, b) => mtime(b) !== undefined && (mtime(a) === undefined || mtime(a) < mtime(b)),
  "-ef": (a, b) => { const x = stat(a), y = stat(b); return !!x && !!y && x.ino === y.ino && x.dev === y.dev; },
};

/** POSIX decides by how many words there are, and only then by precedence. */
function evaluate(w) {
  let at = 0;
  const primary = () => {
    if (at >= w.length) throw new Fail(`missing argument after ${quote(w[at - 1])}`, 2);
    const a = w[at];
    if (at + 2 < w.length && w[at + 1] in BINARY) { at += 3; return BINARY[w[at - 2]](a, w[at - 1]); }
    if (a === "!") { at++; return !primary(); }
    if (a === "(") {
      at++;
      const v = or();
      if (w[at++] !== ")") throw new Fail("')' expected", 2);
      return v;
    }
    if (a in UNARY && at + 1 < w.length) { at += 2; return UNARY[a](w[at - 1]); }
    at++;
    return a !== "";
  };
  const and = () => { let v = primary(); while (w[at] === "-a") { at++; const r = primary(); v = v && r; } return v; };
  const or = () => { let v = and(); while (w[at] === "-o") { at++; const r = and(); v = v || r; } return v; };
  if (w.length === 0) return false;
  if (w.length === 1) return w[0] !== "";
  if (w.length === 2) {
    if (w[0] === "!") return w[1] === "";
    if (w[0] in UNARY) return UNARY[w[0]](w[1]);
    throw new Fail(`missing argument after ${quote(w[1])}`, 2);
  }
  if (w.length === 3) {
    if (w[1] in BINARY) return BINARY[w[1]](w[0], w[2]);
    if (w[1] === "-a") return w[0] !== "" && w[2] !== "";
    if (w[1] === "-o") return w[0] !== "" || w[2] !== "";
    if (w[0] === "!") return !evaluate(w.slice(1));
    if (w[0] === "(" && w[2] === ")") return w[1] !== "";
    throw new Fail(`${w[1]}: binary operator expected`, 2);
  }
  if (w.length === 4 && w[0] === "!") return !evaluate(w.slice(1));
  const v = or();
  if (at < w.length) throw new Fail(`extra argument ${quote(w[at])}`, 2);
  return v;
}
run(name, async (argv) => {
  if (name === "[") {
    if (argv.at(-1) !== "]") throw new Fail("missing ']'", 2);
    argv = argv.slice(0, -1);
  }
  return evaluate(argv) ? 0 : 1;
}, { failure: 2 });
