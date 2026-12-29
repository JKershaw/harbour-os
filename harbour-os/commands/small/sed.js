// Page: harbour-os/commands.md. GNU sed.
import fs from "node:fs";
import { run, out, flush, parse, Fail, problem, reason, quote, chunks, lineBatches, decode, err } from "../lib/cli.js";
import { translate, Pattern } from "../lib/regex.js";

/** Reads the script into a list of commands. */
function compileScript(src, extended) {
  let at = 0;
  const bad = (m) => new Fail(`-e expression #1, char ${at}: ${m}`);
  const cmds = [], labels = new Map(), blocks = [];
  const space = () => { while (src[at] === " " || src[at] === "\t") at++; };
  const lineRest = () => { let e = src.indexOf("\n", at); if (e < 0) e = src.length; const s = src.slice(at, e); at = e; return s; };
  const delimited = (d, keepEscape) => {
    let s = "", inClass = false;
    for (;;) {
      if (at >= src.length || (src[at] === "\n" && d !== "\n")) throw bad("unterminated `s' command");
      const c = src[at++];
      if (c === d && !inClass) return s;
      if (c === "\\" && at < src.length) {
        const n = src[at++];
        if (n === d) s += keepEscape && /[&^$.*[\]\\]/.test(d) ? "\\" + n : n;
        else if (n === "\n") s += "\n";
        else s += "\\" + n;
        continue;
      }
      // Inside [...] the delimiter is an ordinary character.
      if (keepEscape) {
        if (!inClass && c === "[") { inClass = true; s += c; if (src[at] === "^") s += src[at++]; if (src[at] === "]") s += src[at++]; continue; }
        if (inClass && c === "[" && /[:.=]/.test(src[at])) { const e = src.indexOf(src[at] + "]", at + 1); if (e > 0) { s += src.slice(at - 1, e + 2); at = e + 2; continue; } }
        if (inClass && c === "]") inClass = false;
      }
      s += c;
    }
  };
  const pattern = (body, flags) => (body === "" ? null : new Pattern(translate(body, { extended, escapes: true }), flags));
  const address = () => {
    let m;
    if ((m = /^(\d+)(?:~(\d+))?/.exec(src.slice(at)))) { at += m[0].length; return m[2] !== undefined ? { first: +m[1], step: +m[2] } : { line: +m[1] }; }
    if (src[at] === "$") { at++; return { last: true }; }
    if (src[at] === "/" || (src[at] === "\\" && at + 1 < src.length)) {
      if (src[at] === "\\") at++;
      const d = src[at++];
      const body = delimited(d, true);
      let flags = "";
      while (src[at] === "I" || src[at] === "M") flags += src[at++] === "I" ? "i" : "m";
      return { re: pattern(body, flags) };
    }
    return null;
  };
  const textArg = () => {
    // "a text", "a\" followed by lines, each ending in "\" when more follows.
    space();
    if (src[at] === "\\") { at++; if (src[at] === "\n") { at++; } }
    let s = "";
    while (at < src.length) {
      const c = src[at++];
      if (c === "\n") break;
      if (c === "\\" && at < src.length) { const n = src[at++]; s += { n: "\n", t: "\t", r: "\r" }[n] ?? n; } else s += c;
    }
    return s;
  };
  while (at < src.length) {
    if (/[\s;]/.test(src[at])) { at++; continue; }
    if (src[at] === "#") { lineRest(); continue; }
    const c = { n: cmds.length };
    const a = address();
    if (a) {
      c.a1 = a;
      space();
      if (src[at] === ",") {
        at++; space();
        let m;
        if ((m = /^([+~])(\d+)/.exec(src.slice(at)))) { at += m[0].length; c.a2 = m[1] === "+" ? { plus: +m[2] } : { multiple: +m[2] }; }
        else if (!(c.a2 = address())) throw bad("unexpected `,'");
      }
      if (c.a1.line === 0 && !c.a2?.re) throw bad("invalid usage of line address 0");
    }
    space();
    while (src[at] === "!") { c.not = true; at++; space(); }
    const name = (c.name = src[at++]);
    if (name === undefined) throw bad("missing command");
    if (name === "{") { blocks.push(c); cmds.push(c); continue; }
    if (name === "}") {
      const open = blocks.pop();
      if (!open) throw bad("unexpected `}'");
      if (a) throw bad("`}' doesn't want any addresses");
      cmds.push(c); open.end = cmds.length - 1;
      continue;
    }
    if (name === "s") {
      const d = src[at++];
      if (d === undefined || d === "\n" || d === "\\") throw bad("unterminated `s' command");
      const body = delimited(d, true);
      let rep = "";
      for (;;) {
        if (at >= src.length) throw bad("unterminated `s' command");
        const ch = src[at++];
        if (ch === d) break;
        if (ch === "\n" && d !== "\n") throw bad("unterminated `s' command");
        if (ch === "\\" && at < src.length) { const n = src[at++]; rep += n === d && n !== "&" ? n : "\\" + n; } else rep += ch;
      }
      let flags = "";
      c.nth = 0;
      for (;;) {
        const ch = src[at];
        if (ch === "g") c.global = true;
        else if (ch === "p") c.print = (c.print ?? 0) + 1;
        else if (ch === "i" || ch === "I") flags += "i";
        else if (ch === "m" || ch === "M") flags += "m";
        else if (/\d/.test(ch ?? "")) { const m = /^\d+/.exec(src.slice(at))[0]; at += m.length - 1; c.nth = +m; if (!c.nth) throw bad("number option to `s' command may not be zero"); }
        else if (ch === "w") { at++; space(); c.file = lineRest(); break; }
        else break;
        at++;
      }
      c.re = pattern(body, flags);
      // The replacement as pieces: text, group numbers and case changes.
      const parts = [];
      let lit = "";
      const push = (p) => { if (lit) parts.push(lit); lit = ""; parts.push(p); };
      for (let i = 0; i < rep.length; i++) {
        if (rep[i] === "&") push(0);
        else if (rep[i] === "\\" && i + 1 < rep.length) {
          const n = rep[++i];
          if (/\d/.test(n)) push(+n);
          else if ("LUluE".includes(n)) push({ change: n });
          else lit += { n: "\n", t: "\t", r: "\r", f: "\f", v: "\v" }[n] ?? n;
        } else lit += rep[i];
      }
      if (lit) parts.push(lit);
      if (c.re) {
        const groups = new RegExp(translate(body, { extended, escapes: true }).join("|") + "|", "u").exec("").length - 1;
        const high = Math.max(0, ...parts.filter((p) => typeof p === "number"));
        if (high > groups) throw bad(`invalid reference \\${high} on \`s' command's RHS`);
      }
      c.parts = parts;
      if (!c.file && at < src.length && !/[;\n}# \t]/.test(src[at])) throw bad("unknown option to `s'");
    } else if (name === "y") {
      const d = src[at++];
      const un = (s) => [...s.replace(/\\(n|t|\\)/g, (all, x) => ({ n: "\n", t: "\t", "\\": "\\" })[x])];
      const from = un(delimited(d, false)), to = un(delimited(d, false));
      if (from.length !== to.length) throw bad("strings for `y' command are different lengths");
      c.map = new Map(from.map((x, i) => [x, to[i]]));
    } else if ("aic".includes(name)) {
      c.text = textArg();
    } else if ("btT:".includes(name)) {
      space();
      let m = /^[^;\n}]*/.exec(src.slice(at))[0];
      at += m.length;
      c.label = m.trim();
      if (name === ":") { if (!c.label) throw bad('":" lacks a label'); if (a) throw bad(": doesn't want any addresses"); labels.set(c.label, cmds.length); }
    } else if (name === "R") {
      throw bad("the R command is not supported by Harbour's sed");
    } else if ("rw".includes(name)) {
      space(); c.file = lineRest();
      if (!c.file) throw bad("missing filename in r/R/w/W commands");
    } else if ("qQl".includes(name)) {
      space();
      const m = /^\d+/.exec(src.slice(at));
      if (m) { at += m[0].length; c.code = +m[0]; }
    } else if (!"dDpPnNgGhHxz=F".includes(name)) throw bad(`unknown command: \`${name}'`);
    if (!"aicrwRs".includes(name) && !"btT:".includes(name)) {
      space();
      if (at < src.length && !/[;\n}#]/.test(src[at])) throw bad("extra characters after command");
    }
    cmds.push(c);
  }
  if (blocks.length) throw bad("unmatched `{'");
  for (const c of cmds) if ("btT".includes(c.name) && c.label) { if (!labels.has(c.label)) throw new Fail(`can't find label for jump to \`${c.label}'`, 4); c.to = labels.get(c.label); }
  return cmds;
}

function replace(c, re, s) {
  let result = "", at = 0, n = 0, changed = false;
  for (const m of re.all(s)) {
    n++;
    if (n < (c.nth || 1)) continue;
    let made = "", mode = null, once = null;
    const add = (t) => {
      if (once && t) { t = (once === "u" ? t[0].toUpperCase() : t[0].toLowerCase()) + (mode === "U" ? t.slice(1).toUpperCase() : mode === "L" ? t.slice(1).toLowerCase() : t.slice(1)); once = null; }
      else if (mode === "U") t = t.toUpperCase();
      else if (mode === "L") t = t.toLowerCase();
      made += t;
    };
    for (const p of c.parts) {
      if (typeof p === "string") add(p);
      else if (typeof p === "number") add(m[p] ?? "");
      else if (p.change === "u" || p.change === "l") once = p.change;
      else mode = p.change === "E" ? null : p.change;
    }
    result += s.slice(at, m.index) + made;
    at = m.index + m[0].length;
    changed = true;
    if (!c.global) break;
  }
  return changed ? result + s.slice(at) : null;
}

/** How `l` shows a line. */
function visible(s, enc, width) {
  const names = { "\\": "\\\\", "\x07": "\\a", "\b": "\\b", "\f": "\\f", "\r": "\\r", "\t": "\\t", "\v": "\\v", "\n": "\\n" };
  const units = [];
  for (const b of Buffer.from(s, enc)) {
    const ch = String.fromCharCode(b);
    units.push(names[ch] ?? (b < 32 || b >= 127 ? "\\" + b.toString(8).padStart(3, "0") : ch));
  }
  let text = "", used = 0;
  for (const u of units) {
    if (width > 1 && used + u.length > width - 1) { text += "\\\n"; used = 0; }
    text += u; used += u.length;
  }
  return text + "$";
}

run("sed", async (argv) => {
  // -i takes its suffix only when it is in the same word.
  const { o, opts, args } = parse(argv, { short: "nEre:f:i::szl:u", long: { quiet: "n", silent: "n", "regexp-extended": "E", "expression:": "e", "file:": "f", "in-place::": "i", separate: "s", "null-data": "z", "line-length:": "l", unbuffered: "u", posix: "posix", sandbox: "sandbox", debug: "debug", help: "help" }, code: 1 });
  if (o.help) { out("usage: sed [-nErsz] [-i[SUFFIX]] [-e SCRIPT] [-f FILE] [SCRIPT] [FILE...]\n"); return 0; }
  if (o.debug) throw new Fail("--debug is not supported");
  const scripts = [];
  for (const [k, v] of opts) {
    if (k === "e") scripts.push(v);
    if (k === "f") { try { scripts.push(fs.readFileSync(v === "-" ? 0 : v, "utf8").replace(/\n$/, "")); } catch (e) { throw new Fail(`couldn't open file ${v}: ${reason(e)}`, 4); } }
  }
  if (!scripts.length) {
    if (!args.length) throw new Fail("usage: sed [OPTION]... {script-only-if-no-other-script} [input-file]...", 1);
    scripts.push(args.shift());
  }
  let script = scripts.join("\n");
  const quiet = o.n || script.startsWith("#n\n");
  const cmds = compileScript(script, !!(o.E || o.r));
  const inPlace = o.i !== undefined;
  const separate = !!(o.s || inPlace);
  const delim = o.z ? 0 : 10, eol = o.z ? "\0" : "\n";
  const width = Number(o.l ?? 70);
  if (inPlace && !args.length) throw new Fail("no input files", 4);

  const files = (args.length ? args : ["-"]).map((f) => (f === "/dev/stdin" && !inPlace ? "-" : f));
  let target = null, output = null;
  const written = new Map();
  const emit = (s, enc, nl = true) => {
    const b = Buffer.from(nl ? s + eol : s, enc);
    if (target) target.push(b); else return out(b);
  };
  // Input, one line ahead so that "$" is known.
  async function* open(f) {
    for await (const batch of lineBatches(f, delim)) for (const line of batch) yield line;
  }
  let current = null, fileIndex = 0, currentName = "-";
  const nextFrom = async () => {
    for (;;) {
      if (!current) {
        if (fileIndex >= files.length) return null;
        const f = files[fileIndex++];
        try {
          if (f !== "-") { const st = fs.statSync(f); if (st.isDirectory() || (inPlace && !st.isFile())) { problem(inPlace ? `couldn't edit ${f}: not a regular file` : `read error on ${f}: Is a directory`, 4); continue; } }
          current = { name: f, lines: open(f) };
          const first = await current.lines.next();
          current.first = first.done ? null : first.value;
        } catch (e) { if (!e.code) throw e; problem(`can't read ${f}: ${reason(e)}`, 2); current = null; continue; }
        if (current.first === null) { if (inPlace) rewrite(f, []); current = null; continue; }
        return { bytes: current.first, file: f };
      }
      const n = await current.lines.next();
      if (n.done) { current = null; continue; }
      return { bytes: n.value, file: current.name };
    }
  };
  function rewrite(f, pieces) {
    if (f === "-") return out(Buffer.concat(pieces));
    const st = fs.statSync(f);
    if (o.i !== true && o.i) {
      const slash = f.lastIndexOf("/");
      const dir = f.slice(0, slash + 1), name = f.slice(slash + 1);
      const backup = o.i.includes("*") ? (o.i.includes("/") ? "" : dir) + o.i.replaceAll("*", name) : f + o.i;
      fs.copyFileSync(f, backup);
    }
    const tmp = `${f}.sed${process.pid}`;
    fs.writeFileSync(tmp, Buffer.concat(pieces), { mode: st.mode & 0o7777 });
    try { fs.chmodSync(tmp, st.mode & 0o7777); } catch { /* not every runtime can */ }
    fs.renameSync(tmp, f);
  }

  let pending = await nextFrom(), lineNumber = 0, pattern = "", enc = "utf8", ended = true, hold = "", file = null, isLast = false, substituted = false;
  let queue = [];
  let lastRe = null;
  const ranges = new Map();
  const readLine = async () => {
    if (!pending) return false;
    const item = pending;
    if (item.file !== file) {
      file = item.file;
      if (inPlace) { target = []; }
      if (separate) { lineNumber = 0; ranges.clear(); }
    }
    ended = item.bytes.at(-1) === delim;
    [pattern, enc] = decode(ended ? item.bytes.subarray(0, -1) : item.bytes);
    lineNumber++;
    pending = await nextFrom();
    isLast = !pending || (separate && pending.file !== file);
    return true;
  };
  const regex = (re) => {
    if (re) return (lastRe = re);
    if (!lastRe) throw new Fail("no previous regular expression");
    return lastRe;
  };
  const test = (a) => {
    if (a.line !== undefined) return lineNumber === a.line;
    if (a.last) return isLast;
    if (a.step !== undefined) return a.step ? lineNumber >= a.first && (lineNumber - a.first) % a.step === 0 : lineNumber === a.first;
    return regex(a.re).test(pattern);
  };
  // Returns false, or true; `end` says whether a range ends here.
  const selects = (c) => {
    if (!c.a1) return { yes: true, end: true };
    if (!c.a2) return { yes: test(c.a1), end: true };
    let r = ranges.get(c.n);
    if (!r && c.a1.line === 0) r = { from: 0 };
    if (r?.done) r = undefined;
    const close = () => ranges.delete(c.n);
    if (r) {
      const b = c.a2;
      if (b.line !== undefined) { if (lineNumber >= b.line) { close(); return { yes: lineNumber === b.line, end: true }; } return { yes: true }; }
      if (b.plus !== undefined || b.multiple !== undefined) { if (lineNumber >= r.until) { close(); return { yes: true, end: true }; } return { yes: true }; }
      if (test(b)) { if (c.a1.line === 0) ranges.set(c.n, { done: true, zero: true }); else close(); return { yes: true, end: true }; }
      return { yes: true };
    }
    if (ranges.get(c.n)?.zero) return { yes: false };
    if (!test(c.a1)) return { yes: false };
    const b = c.a2;
    if (b.line !== undefined && b.line <= lineNumber) return { yes: true, end: true };
    const until = b.plus !== undefined ? lineNumber + b.plus : b.multiple !== undefined ? (b.multiple ? Math.ceil(lineNumber / b.multiple) * b.multiple : lineNumber) : null;
    if (until !== null && until <= lineNumber) return { yes: true, end: true };
    ranges.set(c.n, { from: lineNumber, until });
    return { yes: true };
  };
  // A line that had no newline gets none, unless something follows it.
  let owing = false;
  const settle = () => { if (owing) { emit(eol, "utf8", false); owing = false; } };
  const print = (s = pattern, e = enc) => {
    settle();
    const nl = ended || !!pending;
    if (!nl) owing = true;
    return emit(s, e, nl);
  };
  const line = (s, e = "utf8") => { settle(); return emit(s, e); };
  const flushQueue = () => {
    for (const q of queue) {
      if (q.text !== undefined) line(q.text);
      else { let data; try { data = fs.readFileSync(q.file); } catch { continue; } settle(); if (target) target.push(data); else out(data); }
    }
    queue = [];
  };
  const appendHold = (a, b) => a + eol + b;

  let code = null, restart = false;
  while (code === null) {
    if (restart) restart = false;
    else if (!(await readLine())) break;
    substituted = false;
    let deleted = false;
    for (let pc = 0; pc < cmds.length; pc++) {
      const c = cmds[pc];
      if (c.name === "}" || c.name === ":") continue;
      const { yes, end } = selects(c);
      if (yes === !!c.not) { if (c.name === "{") pc = c.end; continue; }
      switch (c.name) {
        case "{": break;
        case "s": {
          const re = regex(c.re);
          const made = replace(c, re, pattern);
          if (made === null) break;
          if (/[^\x00-\xff]/.test(made) && enc === "latin1") { pattern = Buffer.from(made, "utf8").toString("latin1"); } else pattern = made;
          substituted = true;
          for (let k = 0; k < (c.print ?? 0); k++) print();
          if (c.file) writeTo(c.file, pattern, enc);
          break;
        }
        case "p": print(); break;
        case "P": { const k = pattern.indexOf(eol); if (k < 0) print(); else line(pattern.slice(0, k), enc); break; }
        case "d": deleted = true; pc = cmds.length; break;
        case "D": {
          const k = pattern.indexOf(eol);
          deleted = true;
          if (k >= 0) { pattern = pattern.slice(k + 1); if (!quiet) print(); flushQueue(); restart = true; }
          pc = cmds.length; break;
        }
        case "q": case "Q": code = c.code ?? 0; if (c.name === "Q") { deleted = true; } pc = cmds.length; break;
        case "n":
          if (!pending) { code = 0; pc = cmds.length; break; }
          if (!quiet) print();
          flushQueue();
          await readLine();
          break;
        case "N": {
          if (!pending || (separate && pending.file !== file)) { code = 0; pc = cmds.length; break; }
          const held = pattern;
          flushQueue();
          await readLine();
          pattern = held + eol + pattern;
          break;
        }
        case "g": pattern = hold; break;
        case "G": pattern = appendHold(pattern, hold); break;
        case "h": hold = pattern; break;
        case "H": hold = appendHold(hold, pattern); break;
        case "x": [pattern, hold] = [hold, pattern]; break;
        case "z": pattern = ""; break;
        case "=": line(String(lineNumber)); break;
        case "F": line(file); break;
        case "l": line(visible(pattern, enc, c.code ?? width)); break;
        case "a": queue.push({ text: c.text }); break;
        case "i": line(c.text); break;
        case "c": deleted = true; if (!c.a2 || c.not || end) line(c.text); pc = cmds.length; break;
        case "r": queue.push({ file: c.file }); break;
        case "w": writeTo(c.file, pattern, enc); break;
        case "y": pattern = [...pattern].map((ch) => c.map.get(ch) ?? ch).join(""); break;
        case "b": pc = c.to ?? cmds.length; break;
        case "t": if (substituted) { substituted = false; pc = c.to ?? cmds.length; } break;
        case "T": if (!substituted) pc = c.to ?? cmds.length; else substituted = false; break;
      }
    }
    if (!restart) {
      if (!quiet && !deleted) print();
      flushQueue();
    }
    if (inPlace && target && (isLast || code !== null)) {
      rewrite(file, target);
      target = null; owing = false;
    }
    const waiting = out("");
    if (waiting) await waiting;
    if (o.u) flush();
  }
  function writeTo(name, s, e) {
    if (name === "/dev/stdout") return void line(s, e);
    if (name === "/dev/stderr") return void err(s + "\n");
    if (!written.has(name)) written.set(name, fs.openSync(name, "w"));
    fs.writeSync(written.get(name), Buffer.from(s + eol, e));
  }
  return code || undefined;
}, { failure: 4 });
