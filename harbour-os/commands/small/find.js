// Page: harbour-os/commands.md. Unlike the original it goes through a folder in order of name.
import { mayRun } from "../lib/spawn.js";
import fs from "node:fs";
import path from "node:path";
import { run, out, flush, problem, reason, Fail, quote, note } from "../lib/cli.js";
import { join, list, userName, groupName, modeString, blocks, newMode } from "../lib/files.js";
import { glob } from "../lib/regex.js";
import { unescape, convert } from "../lib/format.js";
import { strftime, parseDate } from "../lib/date.js";
import { start } from "../lib/spawn.js";

const KIND = (st) => (st.isDirectory() ? "d" : st.isSymbolicLink() ? "l" : st.isFIFO() ? "p" : st.isSocket() ? "s" : st.isCharacterDevice() ? "c" : st.isBlockDevice() ? "b" : "f");

run("find", async (argv) => {
  let follow = "P", i = 0;
  for (; i < argv.length && /^-[HLP]$/.test(argv[i]); i++) follow = argv[i][1];
  const starts = [];
  for (; i < argv.length && !/^[-!(),]/.test(argv[i]); i++) starts.push(argv[i]);
  if (!starts.length) starts.push(".");
  const words = argv.slice(i);
  let maxdepth = Infinity, mindepth = 0, depthFirst = false, hasAction = false, failed = false, quit = false, xdev = false;
  const batches = [];
  let at = 0;
  const arg = (of) => { if (at >= words.length) throw new Fail(`missing argument to \`${of}'`); return words[at++]; };
  const number = (of) => {
    const t = arg(of), m = /^([+-]?)(\d+)$/.exec(t);
    if (!m) throw new Fail(`invalid argument \`${t}' to \`${of}'`);
    return (v) => (m[1] === "+" ? v > +m[2] : m[1] === "-" ? v < +m[2] : v === +m[2]);
  };
  const now = Date.now();
  const stamp = { a: "atimeMs", c: "ctimeMs", m: "mtimeMs", t: "mtimeMs" };

  function format(f, e) {
    const [bytes] = [Buffer.from(f)];
    const s = bytes.toString("utf8");
    const re = /\\(?:[0-7]{1,3}|.)|%([-+ #0]*)(\d*)(?:\.(\d+))?(?:([ACT])(.)|(.))/g;
    let result = [], from = 0;
    for (const m of s.matchAll(re)) {
      result.push(Buffer.from(s.slice(from, m.index)));
      from = m.index + m[0].length;
      if (m[0][0] === "\\") {
        const [b, stop] = unescape(m[0], "b");
        if (stop) return Buffer.concat(result);
        result.push(b);
        continue;
      }
      const [, flags, width, precision, time, unit, c] = m;
      let v;
      if (time) {
        const d = new Date(e.st[stamp[time.toLowerCase()]]);
        const ns = Math.round((e.st[stamp[time.toLowerCase()]] % 1000) * 1e6);
        const frac = String(ns).padStart(9, "0") + "0";
        v = unit === "@" ? `${Math.floor(d / 1000)}.${frac}` : unit === "+" ? strftime("%Y-%m-%d+%H:%M:%S", d) + "." + frac : unit === "T" ? strftime("%H:%M:%S", d) + "." + frac : unit === "S" ? strftime("%S", d) + "." + frac : strftime("%" + unit, d);
      } else if (c === "p") v = e.path;
      else if (c === "f") v = e.name;
      else if (c === "P") v = e.depth ? e.path.slice(e.start.replace(/\/?$/, "/").length) : "";
      else if (c === "H") v = e.start;
      else if (c === "h") { const k = e.path.replace(/\/+$/, "").lastIndexOf("/"); v = k < 0 ? "." : e.path.slice(0, k); }
      else if (c === "d") v = e.depth;
      else if (c === "s") v = e.st.size;
      else if (c === "m") v = (e.st.mode & 0o7777).toString(8);
      else if (c === "M") v = modeString(e.st);
      else if (c === "y") v = KIND(e.st);
      else if (c === "Y") { try { v = KIND(fs.statSync(e.path)); } catch { v = "N"; } }
      else if (c === "l") v = e.st.isSymbolicLink() ? fs.readlinkSync(e.path) : "";
      else if (c === "u") v = userName(e.st.uid);
      else if (c === "g") v = groupName(e.st.gid);
      else if (c === "U") v = e.st.uid;
      else if (c === "G") v = e.st.gid;
      else if (c === "i") v = e.st.ino;
      else if (c === "n") v = e.st.nlink;
      else if (c === "k") v = Math.ceil(blocks(e.st) / 2);
      else if (c === "b") v = blocks(e.st);
      else if (c === "t") v = strftime("%a %b %e %H:%M:%S.", new Date(e.st.mtimeMs)) + "0000000000" + strftime(" %Y", new Date(e.st.mtimeMs));
      else if (c === "%") v = "%";
      else throw new Fail(`-printf: unsupported format directive %${c}`);
      result.push(Buffer.from(convert(flags, Number(width), precision === undefined ? undefined : Number(precision), "s", v)));
    }
    result.push(Buffer.from(s.slice(from)));
    return Buffer.concat(result);
  }

  const exec = async (cmd) => {
    const code = await start(cmd[0], cmd.slice(1));
    return code === 0;
  };
  function action(word) {
    if (word === "-print") return (e) => (out(e.path + "\n"), true);
    if (word === "-print0") return (e) => (out(e.path + "\0"), true);
    if (word === "-ls") return (e) => {
      const d = new Date(e.st.mtimeMs);
      const when = strftime(now - d > 15778476e3 || d > now ? "%b %e  %Y" : "%b %e %H:%M", d);
      out(`${String(e.st.ino).padStart(9)} ${String(Math.ceil(blocks(e.st) / 2)).padStart(6)} ${modeString(e.st)} ${String(e.st.nlink).padStart(3)} ${userName(e.st.uid).padEnd(8)} ${groupName(e.st.gid).padEnd(8)} ${String(e.st.size).padStart(8)} ${when} ${e.path}${e.st.isSymbolicLink() ? " -> " + fs.readlinkSync(e.path) : ""}\n`);
      return true;
    };
    if (word === "-printf") { const f = arg(word); return (e) => (out(format(f, e)), true); }
    if (word === "-delete") {
      depthFirst = true;
      return (e) => {
        if (e.path === ".") return true;
        try { e.st.isDirectory() ? fs.rmdirSync(e.path) : fs.unlinkSync(e.path); return true; } catch (x) { problem(`cannot delete ${quote(e.path)}: ${reason(x)}`); failed = true; return false; }
      };
    }
    const inDir = word.endsWith("dir");
    const ok = word === "-ok" || word === "-okdir";
    if (ok) throw new Fail(`${word} is not supported; use -exec`);
    const cmd = [];
    let many = false;
    for (;;) {
      const t = arg(word);
      if (t === ";") break;
      if (t === "+" && cmd.at(-1) === "{}") { many = true; cmd.pop(); break; }
      cmd.push(t);
    }
    if (!cmd.length) throw new Fail(`missing argument to \`${word}'`);
    if (many) {
      const batch = { cmd, found: [] };
      batches.push(batch);
      return async (e) => {
        batch.found.push(inDir ? "./" + e.name : e.path);
        if (batch.found.length >= 2000 || inDir) await runBatch(batch, inDir ? path.dirname(e.path) : undefined);
        return true;
      };
    }
    return async (e) => {
      const name = inDir ? "./" + e.name : e.path;
      const line = cmd.map((c) => c.split("{}").join(name));
      const code = await start(line[0], line.slice(1), inDir ? { cwd: path.dirname(e.path) } : {});
      return code === 0;
    };
  }
  async function runBatch(b, cwd) {
    if (!b.found.length) return;
    const found = b.found.splice(0);
    if ((await start(b.cmd[0], [...b.cmd.slice(1), ...found], { cwd })) !== 0) failed = true;
  }

  function primary() {
    const word = words[at++];
    if (word === undefined) throw new Fail("invalid expression; an expression is missing");
    if (word === "(") {
      const inner = expression();
      if (words[at++] !== ")") throw new Fail("invalid expression; I was expecting to find a ')' somewhere but did not see one.");
      return inner;
    }
    if (word === "!" || word === "-not") {
      if (at >= words.length) throw new Fail(`expected an expression after '${word}'`);
      const inner = primary();
      return async (e) => !(await inner(e));
    }
    if (["-print", "-print0", "-printf", "-delete", "-exec", "-execdir", "-ok", "-okdir", "-ls"].includes(word)) { hasAction = true; return action(word); }
    switch (word) {
      case "-name": case "-iname": { const re = glob(arg(word), { ignoreCase: word === "-iname" }); return (e) => re.test(e.name); }
      case "-path": case "-wholename": case "-ipath": case "-iwholename": { const re = glob(arg(word), { ignoreCase: word.startsWith("-i") }); return (e) => re.test(e.path); }
      case "-lname": case "-ilname": { const re = glob(arg(word), { ignoreCase: word === "-ilname" }); return (e) => e.st.isSymbolicLink() && re.test(fs.readlinkSync(e.path)); }
      case "-regex": case "-iregex": { const t = arg(word); let re; try { re = new RegExp(`^(?:${t.replace(/\\\|/g, "|").replace(/\\([()])/g, "$1")})$`, word === "-iregex" ? "i" : ""); } catch { throw new Fail(`invalid regular expression ${quote(t)}`); } return (e) => re.test(e.path); }
      case "-regextype": arg(word); return () => true;
      case "-type": case "-xtype": {
        const kinds = arg(word).split(",");
        for (const k of kinds) if (!/^[bcdpfls]$/.test(k)) throw new Fail(`Unknown argument to -type: ${k}`);
        if (word === "-type") return (e) => kinds.includes(KIND(e.st));
        return (e) => { let st = e.st; if (st.isSymbolicLink()) { try { st = fs.statSync(e.path); } catch { /* broken */ } } return kinds.includes(KIND(st)); };
      }
      case "-size": {
        const t = arg(word), m = /^([+-]?)(\d+)([bcwkMG]?)$/.exec(t);
        if (!m) throw new Fail(`invalid -size type \`${t}'`);
        const unit = { "": 512, b: 512, c: 1, w: 2, k: 1024, M: 1 << 20, G: 1 << 30 }[m[3]];
        return (e) => { const n = Math.ceil(e.st.size / unit); return m[1] === "+" ? n > +m[2] : m[1] === "-" ? n < +m[2] : n === +m[2]; };
      }
      case "-empty": return (e) => (e.st.isDirectory() ? list(e.path).length === 0 : e.st.isFile() && e.st.size === 0);
      case "-mtime": case "-atime": case "-ctime": case "-mmin": case "-amin": case "-cmin": {
        const test = number(word), key = stamp[word[1]], unit = word.endsWith("min") ? 6e4 : 864e5;
        return (e) => test((word.endsWith("min") ? Math.ceil : Math.floor)((now - e.st[key]) / unit));
      }
      case "-newer": case "-anewer": case "-cnewer": { const f = arg(word); let than; try { than = fs.statSync(f).mtimeMs; } catch (x) { throw new Fail(`${quote(f)}: ${reason(x)}`); } return (e) => e.st.mtimeMs > than; }
      case "-newermt": case "-newerct": case "-newerat": { const t = arg(word), d = parseDate(t); if (!d) throw new Fail(`I cannot figure out how to interpret ${quote(t)} as a date or time`); const key = stamp[word[6]]; return (e) => e.st[key] > d.getTime(); }
      case "-perm": {
        const t = arg(word), m = /^([-/]?)(.+)$/.exec(t);
        const want = m && newMode(m[2], 0, false, 0);
        if (want === null) throw new Fail(`invalid mode ${quote(t)}`);
        return (e) => { const have = e.st.mode & 0o7777; return m[1] === "-" ? (have & want) === want : m[1] === "/" ? !want || (have & want) !== 0 : have === want; };
      }
      case "-user": { const u = arg(word); return (e) => userName(e.st.uid) === u || String(e.st.uid) === u; }
      case "-group": { const u = arg(word); return (e) => groupName(e.st.gid) === u || String(e.st.gid) === u; }
      case "-links": { const test = number(word); return (e) => test(e.st.nlink); }
      case "-inum": { const test = number(word); return (e) => test(e.st.ino); }
      case "-samefile": { const s = fs.statSync(arg(word)); return (e) => e.st.ino === s.ino && e.st.dev === s.dev; }
      case "-readable": case "-writable": case "-executable": {
        const bit = { "-readable": fs.constants.R_OK, "-writable": fs.constants.W_OK, "-executable": fs.constants.X_OK }[word];
        return (e) => { try { if (word === "-executable") return mayRun(e.path); fs.accessSync(e.path, bit); return true; } catch { return false; } };
      }
      case "-true": return () => true;
      case "-false": return () => false;
      case "-prune": return (e) => ((e.pruned = true), true);
      case "-quit": return () => ((quit = true), true);
      case "-maxdepth": case "-mindepth": {
        const t = arg(word);
        if (!/^\d+$/.test(t)) throw new Fail(`Expected a positive decimal integer argument to ${word}, but got ${quote(t)}`);
        if (word === "-maxdepth") maxdepth = +t; else mindepth = +t;
        return () => true;
      }
      case "-depth": case "-d": depthFirst = true; return () => true;
      case "-xdev": case "-mount": xdev = true; return () => true;
      case "-noleaf": case "-ignore_readdir_race": return () => true;
      case "-follow": follow = "L"; return () => true;
      default: throw new Fail(word.startsWith("-") ? `unknown or unsupported predicate \`${word}'` : `paths must precede expression: \`${word}'`);
    }
  }
  // and binds tighter than or, which binds tighter than the comma.
  function conjunction() {
    let left = primary();
    while (at < words.length && !["-o", "-or", ")", ","].includes(words[at])) {
      if (words[at] === "-a" || words[at] === "-and") at++;
      if (at >= words.length) throw new Fail("expected an expression after '-a'");
      const l = left, r = primary();
      left = async (e) => (await l(e)) && !quit && (await r(e));
    }
    return left;
  }
  function disjunction() {
    let left = conjunction();
    while (words[at] === "-o" || words[at] === "-or") {
      at++;
      if (at >= words.length) throw new Fail("expected an expression after '-o'");
      const l = left, r = conjunction();
      left = async (e) => (await l(e)) || (await r(e));
    }
    return left;
  }
  function expression() {
    let left = disjunction();
    while (words[at] === ",") { at++; const l = left, r = disjunction(); left = async (e) => (await l(e), r(e)); }
    return left;
  }
  let test = words.length ? expression() : null;
  if (at < words.length) throw new Fail("invalid expression; you have too many ')'");
  if (!test) test = () => true;

  async function visit(e, seen) {
    if (quit) return;
    try {
      e.st = follow === "L" || (follow === "H" && !e.depth) ? fs.statSync(e.path) : fs.lstatSync(e.path);
    } catch (x) {
      try { if (x.code !== "ENOENT" && x.code !== "ELOOP") throw x; e.st = fs.lstatSync(e.path); } catch (y) { problem(`${quote(e.path)}: ${reason(y)}`); failed = true; return; }
    }
    const act = async () => {
      if (e.depth < mindepth) return;
      const yes = await test(e);
      if (yes && !hasAction && !quit) await out(e.path + "\n");
    };
    if (!depthFirst) await act();
    if (e.depth === 0) e.dev = e.st.dev;
    if (e.st.isDirectory() && e.depth < maxdepth && !e.pruned && !quit && !(xdev && e.st.dev !== e.dev)) {
      const id = `${e.st.dev}:${e.st.ino}`;
      if (seen.has(id) && e.st.ino) { problem(`File system loop detected; ${quote(e.path)} is part of the same loop.`); failed = true; }
      else {
        seen.add(id);
        let names = [];
        try { names = list(e.path); } catch (x) { problem(`${quote(e.path)}: ${reason(x)}`); failed = true; }
        for (const n of names) await visit({ path: join(e.path, n), name: n, depth: e.depth + 1, start: e.start, dev: e.dev }, seen);
        seen.delete(id);
      }
    }
    if (depthFirst && !quit) await act();
  }
  for (const s of starts) {
    const name = s === "/" ? "/" : s.replace(/\/+$/, "").split("/").pop();
    try { fs.lstatSync(s); } catch (x) { problem(`${quote(s)}: ${reason(x)}`); failed = true; continue; }
    await visit({ path: s, name, depth: 0, start: s }, new Set());
  }
  for (const b of batches) await runBatch(b);
  return failed ? 1 : 0;
});
