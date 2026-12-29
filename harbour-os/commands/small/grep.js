// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, note, reason, integer, Fail, readAll, quote } from "../lib/cli.js";
import { translate, Pattern, glob } from "../lib/regex.js";
import { join, list } from "../lib/files.js";
import { searchFile } from "../lib/search.js";

const literal = (s) => s.replace(/[\^$\\.*+?()[\]{}|\/]/g, "\\$&");

// Perl patterns are close to JavaScript's. What isn't is refused.
function perl(p) {
  if (/(?<!\\)(?:[*+?}]\+|\(\?[>|(R&0-9])|\\[GXRC]|\(\*/.test(p)) throw new Fail("that Perl pattern uses something Harbour's grep doesn't have", 2);
  let flags = p;
  const k = flags.indexOf("\\K");
  if (k >= 0) flags = `(?<=${flags.slice(0, k)})${flags.slice(k + 2)}`;
  return flags.replace(/\(\?P</g, "(?<").replace(/\\([^\^$\\.*+?()[\]{}|\/\-a-zA-Z0-9])/g, "$1");
}

run("grep", async (argv) => {
  const { o, opts, args } = parse(argv, {
    short: "EFGivnclLoqshHrRwxe:f:A:B:C:m:bZzIaP", numeric: "C", code: 2,
    long: {
      "extended-regexp": "E", "fixed-strings": "F", "basic-regexp": "G", "ignore-case": "i", "invert-match": "v", "line-number": "n", count: "c",
      "files-with-matches": "l", "files-without-match": "L", "only-matching": "o", quiet: "q", silent: "q", "no-messages": "s", "no-filename": "h", "with-filename": "H",
      recursive: "r", "dereference-recursive": "R", "word-regexp": "w", "line-regexp": "x", "regexp:": "e", "file:": "f", "after-context:": "A", "before-context:": "B", "context:": "C",
      "max-count:": "m", "byte-offset": "b", null: "Z", "null-data": "z", text: "a", "include:": "include", "exclude:": "exclude", "exclude-dir:": "exclude-dir",
      "color::": "color", "colour::": "color", "line-buffered": "buffered", "label:": "label", "binary-files:": "binary", "no-ignore-case": "keepcase", "group-separator:": "sep", "no-group-separator": "nosep", help: "help",
    },
  });
  if (o.help) { out("usage: grep [-EFivnclLoqshHrRwxbZzIa] [-A N] [-B N] [-C N] [-m N] [-e PATTERN] [-f FILE] [--include=GLOB] [--exclude=GLOB] [--exclude-dir=GLOB] PATTERN [FILE...]\n"); return 0; }
  if (o.L && o.l) delete o.l;
  let patterns = opts.filter(([k]) => k === "e").map(([, v]) => v);
  for (const [k, v] of opts) {
    if (k !== "f") continue;
    let body;
    try { body = (await readAll(v)).toString(); } catch (e) { throw new Fail(`${v}: ${reason(e)}`, 2); }
    if (body) patterns.push(...body.replace(/\n$/, "").split("\n"));
  }
  const given = opts.some(([k]) => k === "e" || k === "f");
  if (!given) {
    if (!args.length) throw new Fail("usage: grep [OPTION]... PATTERNS [FILE]...", 2);
    patterns = [args.shift()];
  }
  patterns = patterns.flatMap((p) => String(p).split("\n"));

  let sources = [];
  for (const p of patterns) sources.push(...(o.F ? [literal(p)] : o.P ? [perl(p)] : translate(p, { extended: !!o.E })));
  if (o.w) sources = sources.map((s) => `(?<![\\p{L}\\p{N}_])(?:${s})(?![\\p{L}\\p{N}_])`);
  if (o.x) sources = sources.map((s) => `^(?:${s})$`);
  if (!patterns.length) sources = ["(?!)"];
  const matcher = new Pattern(sources, o.i && !o.keepcase ? "i" : "");

  const colour = o.color === "always" || ((o.color === true || o.color === "auto") && process.stdout.isTTY);
  const recursive = !!(o.r || o.R);
  const context = integer(String(o.C ?? 0), "context length argument", 2);
  const how = {
    matcher, invert: o.v, max: o.m === undefined ? Infinity : integer(o.m, "max count", 2),
    before: o.B === undefined ? context : integer(o.B, "context length argument", 2),
    after: o.A === undefined ? context : integer(o.A, "context length argument", 2),
    numbers: o.n, only: o.o, offsets: o.b, nul: o.Z, delim: o.z ? 0 : 10, text: o.a || o.binary === "text", skipBinary: o.I || o.binary === "without-match",
    colour, paint: colour ? (c, s) => `\x1b[${c}m\x1b[K${s}\x1b[m\x1b[K` : (c, s) => s,
    quiet: o.q || o.c || o.l || o.L, stopAtFirst: o.q || o.l || o.L, separator: o.nosep ? null : o.sep, lineBuffered: o.buffered || process.stdout.isTTY,
  };
  if (how.only || how.quiet) { if (how.only) how.before = how.after = 0; }

  const want = { include: [], exclude: [], "exclude-dir": [] };
  for (const [k, v] of opts) if (k in want) want[k].push(glob(v.replace(/\/$/, "")));
  const wanted = (name) => {
    let ok = !want.include.length;
    for (const [k, v] of opts) if ((k === "include" || k === "exclude") && glob(v).test(name)) ok = k === "include";
    return ok;
  };

  let files = args;
  const implicit = !files.length;
  if (implicit) files = recursive ? ["."] : ["-"];
  const names = o.h ? false : o.H || files.length > 1 || recursive;
  let found = false, broken = false;
  const shown = { any: false };
  const complain = (file, e) => { broken = true; if (!o.s) note(`${file}: ${reason(e)}`); };

  async function one(file, display) {
    const label = file === "-" ? o.label ?? "(standard input)" : display;
    let result;
    try { result = await searchFile(file, { ...how, label: names ? label : null }, shown); } catch (e) {
      if (!e.code || e.fail) throw e;
      return complain(display, e);
    }
    const { count, binary } = result;
    if (o.L ? !count : count) found = true;
    if (o.q) { if (found) throw new Fail("", 0); return; }
    if (o.l || o.L) { if (o.l ? count : !count) out(how.paint(35, label) + (o.Z ? "\0" : "\n")); }
    else if (o.c) out((names ? how.paint(35, label) + (o.Z ? "\0" : how.paint(36, ":")) : "") + count + "\n");
    else if (binary) note(`${label}: binary file matches`);
  }
  async function visit(path, display, top) {
    let st;
    try { st = top || o.R ? fs.statSync(path) : fs.lstatSync(path); } catch (e) { return complain(display, e); }
    const name = path.replace(/\/+$/, "").split("/").pop();
    if (st.isDirectory()) {
      if (!recursive) { if (!o.s) note(`${display}: Is a directory`); broken = true; if (o.c && !o.q) out((names ? display + ":" : "") + "0\n"); return; }
      if (!(top && (name === "." || name === "..")) && want["exclude-dir"].some((r) => r.test(name))) return;
      let entries;
      try { entries = list(path); } catch (e) { return complain(display, e); }
      for (const n of entries) await visit(join(path, n), display === "" ? n : join(display, n), false);
    } else if (top ? (!opts.some(([k]) => k === "include" || k === "exclude") || wanted(name)) : st.isFile() && wanted(name)) await one(path, display);
  }
  for (const f of files) {
    if (f === "-" || f === "/dev/stdin") await one("-", "-");
    else await visit(f, implicit && recursive ? "" : f, true);
  }
  return broken && !(o.q && found) ? 2 : found ? 0 : 1;
}, { failure: 2 });
