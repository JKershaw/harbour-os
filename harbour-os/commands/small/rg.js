// Page: harbour-os/commands.md. The common part of ripgrep, over the same search as grep.
import fs from "node:fs";
import path from "node:path";
import { run, out, parse, note, reason, integer, Fail, readAll } from "../lib/cli.js";
import { Pattern, glob } from "../lib/regex.js";
import { join, list } from "../lib/files.js";
import { rulesOf } from "../lib/ignore.js";
import { searchFile, searchWhole } from "../lib/search.js";
import { rust, escape, wholeWord, START, END } from "../lib/rust.js";
import TYPES from "../lib/types.js";

/** The files that say what to leave out, the strongest first, and whether they count only in a git project. */
const IGNORES = [{ name: ".rgignore" }, { name: ".ignore" }, { name: ".gitignore", git: true }, { name: ".git/info/exclude", git: true }];

/** Waits until there is something to read, or nothing will come. */
const comes = () => new Promise((done) => {
  const { stdin } = process;
  const look = () => { if (stdin.readableLength || stdin.readableEnded || stdin.destroyed) { stdin.off("readable", look); done(stdin.readableLength > 0); } };
  stdin.on("readable", look).on("end", () => done(false)).on("close", () => done(false)).on("error", () => done(false));
  look();
});

run("rg", async (argv) => {
  const { o, opts, args } = parse(argv, {
    short: "niSsFwxvlcoqHIN.uLapPU0e:f:g:t:T:A:B:C:m:d:M:j:", code: 2,
    long: {
      "line-number": "n", "no-line-number": "N", "ignore-case": "i", "smart-case": "S", "case-sensitive": "s", "fixed-strings": "F", "word-regexp": "w", "line-regexp": "x", "invert-match": "v",
      "files-with-matches": "l", "files-without-match": "without", count: "c", "only-matching": "o", quiet: "q", "with-filename": "H", "no-filename": "I", "regexp:": "e", "glob:": "g", "iglob:": "iglob", "type:": "t", "type-not:": "T",
      "after-context:": "A", "before-context:": "B", "context:": "C", "max-count:": "m", "max-depth:": "d", files: "files", hidden: ".", "no-ignore": "noignore", "no-ignore-vcs": "novcs", "no-ignore-dot": "nodot", "no-ignore-parent": "noparent", "no-require-git": "anywhere", unrestricted: "u", follow: "L",
      heading: "heading", "no-heading": "noheading", "color:": "color", "colors:": "colors", "no-messages": "nomessages", "sort:": "sort", "sortr:": "sortr", vimgrep: "vimgrep", column: "column", "max-columns:": "M", "threads:": "j", "no-config": "noconfig", "line-buffered": "buffered", null: "0", text: "a", help: "help", "count-matches": "countm", trim: "trim",
      multiline: "U", "multiline-dotall": "dotall", "max-columns-preview": "preview", "sort-files": "sortfiles", pretty: "p", pcre2: "P", "file:": "f", "type-list": "typelist", "include-zero": "zero", "glob-case-insensitive": "globcase",
      "context-separator:": "separator", "no-context-separator": "noseparator", "no-max-columns-preview": "nopreview", mmap: "mmap", "no-mmap": "mmap",
    },
  });
  if (o.help) { out("usage: rg [-niSsFwxvlcoqHINUPpa0uL.] [-e PATTERN] [-f FILE] [-g GLOB] [-t TYPE] [-T TYPE] [-A N] [-B N] [-C N] [-m N] [-M N] [-d N]\n          [--multiline-dotall] [--files] [--hidden] [--follow] [--no-ignore] [--sort path|modified|accessed|created] [--sortr ...]\n          [--count-matches] [--trim] [--vimgrep] [--column] [--type-list] PATTERN [PATH...]\n"); return 0; }
  if (o.typelist) { for (const [name, globs] of Object.entries(TYPES)) out(`${name}: ${globs}\n`); return 0; }
  const [sorting, by] = opts.filter(([k]) => k === "sort" || k === "sortr" || k === "sortfiles").at(-1) ?? ["sort", "none"];
  const order = sorting === "sortfiles" ? "path" : by;
  if (!["none", "path", "modified", "accessed", "created"].includes(order)) throw new Fail(`error parsing flag --${sorting}: choice '${by}' is unrecognized`, 2);
  if (o.p) { o.color ??= "always"; if (!o.N) o.n = true; if (!o.noheading) o.heading = true; }
  if (o.colors !== undefined) note("--colors is ignored");
  // Of these the last one counts.
  const mode = opts.filter(([k]) => ["c", "countm", "l", "without"].includes(k)).at(-1)?.[0];
  for (const k of ["c", "countm", "l", "without"]) if (k !== mode) delete o[k];
  const unrestricted = opts.filter(([k]) => k === "u").length;
  const hidden = o["."] || unrestricted > 1, noignore = o.noignore || unrestricted > 0;
  let patterns = [];
  for (const [k, v] of opts) {
    if (k === "e") patterns.push(v);
    if (k === "f") patterns.push(...((await readAll(v)).toString().match(/.*\n|.+$/g) ?? []).map((l) => l.replace(/\r?\n$/, "")));
  }
  if (!o.files && !patterns.length && o.f === undefined) {
    if (!args.length) throw new Fail("ripgrep requires at least one pattern to execute a search", 2);
    patterns = [args.shift()];
  }
  let matcher = null, over = !!o.x;
  if (!o.files) {
    let ignoreCase = !!o.i;
    if (o.S && !o.i && !patterns.some((p) => /\p{Lu}/u.test(o.F ? p : p.replace(/\\(?:[pP](?:\{[^}]*\}|.)|.)/gs, "")))) ignoreCase = true;
    let sources = patterns.map((p) => {
      if (o.F && (o.U || !p.includes("\n"))) { over ||= p.includes("\n"); return escape(p); }
      const made = rust(o.F ? "\n" : p, { dotall: o.U && o.dotall, lines: !o.U, perl: o.P });
      if (made.ignoreCase) {
        if (patterns.length > 1 && !ignoreCase) throw new Fail("(?i) in one of several patterns is not supported by Harbour's rg; use -i for all of them", 2);
        ignoreCase = true;
      }
      over ||= made.over;
      return made.source;
    });
    if (o.w) sources = sources.map(wholeWord);
    if (o.x) sources = sources.map((s) => `${START}(?:${s})${END}`);
    // With -f and an empty file nothing is found.
    if (!sources.length) sources = ["(?!)"];
    matcher = new Pattern([sources.length > 1 ? sources.map((s) => `(?:${s})`).join("|") : sources[0]], ignoreCase ? "i" : "", "v");
  }
  const types = (name) => name.split(",").flatMap((n) => { if (!Object.hasOwn(TYPES, n)) throw new Fail(`unrecognized file type: ${n}`, 2); return TYPES[n].split(", ").map((g) => glob(g, { path: true })); });
  const include = [], exclude = [], globs = [];
  for (const [k, v] of opts) {
    if (k === "t") include.push(...types(v));
    if (k === "T") exclude.push(...types(v));
    if (k === "g" || k === "iglob") {
      const not = v[0] === "!", body = not ? v.slice(1) : v;
      const clean = body.replace(/^\//, "").replace(/\/$/, "");
      globs.push({ not, whole: /\/./.test(body), folder: body.endsWith("/"), re: glob(clean, { path: true, ignoreCase: k === "iglob" || !!o.globcase }) });
    }
  }
  const depth = o.d === undefined ? Infinity : integer(o.d, "max depth", 2);
  const tty = process.stdout.isTTY;
  const colour = o.color === "always" || o.color === "ansi" || (tty && o.color !== "never" && !process.env.NO_COLOR);
  const context = integer(String(o.C ?? 0), "context", 2);
  const implicit = !args.length;
  let targets = args;
  if (implicit) {
    let piped = false;
    // Not every runtime can say what standard input is, only whether it is a terminal. Where nothing comes at all, it was
    // most likely left out, as coding agents do, and then the folder is meant.
    try { const st = fs.fstatSync(0); piped = st.isFIFO() || st.isFile() || st.isSocket(); } catch { piped = !process.stdin.isTTY && !o.files && await comes(); }
    targets = piped && !o.files ? ["-"] : ["."];
  }
  const several = targets.length > 1 || targets.some((t) => { try { return t !== "-" && fs.statSync(t).isDirectory(); } catch { return false; } });
  const names = o.I ? false : o.H || o.vimgrep || several;
  const heading = names && !o.noheading && !o.vimgrep && (o.heading || tty);
  const numbers = o.N ? false : o.n || o.column || o.vimgrep || (tty && targets[0] !== "-");
  let found = false, broken = false, searched = 0;
  const shown = { any: false };
  const complain = (file, e) => { broken = true; if (!o.nomessages) note(`${file}: ${reason(e)}`); };

  const search = o.U && over ? searchWhole : searchFile;
  // Matches are counted, and not lines, when only they are asked for.
  const countAll = !o.v && (o.countm || (o.c && o.o));
  const later = [];
  /** At once, or when all are known and can be put in order. */
  async function one(file, display, named) {
    searched++;
    if (order === "none" || (order === "path" && sorting !== "sortr") || file === "-") return each(file, display, named);
    const st = order === "path" ? null : fs.statSync(file);
    later.push({ file, display, named, time: st && { modified: st.mtimeMs, accessed: st.atimeMs, created: st.birthtimeMs }[order] });
  }
  async function each(file, display, named) {
    if (o.files) { found = true; out(display + ((o[0]) ? "\0" : "\n")); return; }
    const label = file === "-" ? "<stdin>" : display;
    const printing = !(o.c || o.countm || o.l || o.q || o.without);
    if (heading && printing) {
      // The name goes above the file's lines, and only if there are any.
      let probe;
      try { probe = await search(file, { matcher, invert: o.v, quiet: true, stopAtFirst: true, label: null, skipBinary: !named }, { any: false }); } catch (e) { return complain(display, e); }
      if (!probe.count) return;
      if (shown.any) out("\n");
      out((colour ? `\x1b[0m\x1b[35m${label}\x1b[0m` : label) + "\n");
      shown.any = false;
    }
    let result;
    try {
      result = await search(file, {
        matcher, invert: o.v, max: o.m === undefined ? Infinity : integer(o.m, "max count", 2),
        before: o.B === undefined ? context : integer(o.B, "context", 2), after: o.A === undefined ? context : integer(o.A, "context", 2),
        numbers, column: o.column || o.vimgrep, only: o.o, empty: true, each: o.vimgrep, limit: o.M === undefined ? 0 : integer(o.M, "max columns", 2), preview: o.preview && !o.nopreview, trim: o.trim, countAll,
        separator: o.noseparator ? null : o.separator, label: names && !heading ? label : null, nul: o[0], text: o.a || unrestricted > 2, skipBinary: !named && !o.a && unrestricted < 3,
        colour, paint: colour ? (c, s) => (c === 36 ? s : `\x1b[0m\x1b[${c === "01;31" ? "1m\x1b[31" : c}m${s}\x1b[0m`) : (c, s) => s,
        quiet: !printing, stopAtFirst: o.q || o.l || o.without,
      }, shown);
    } catch (e) {
      if (!e.code || e.fail) throw e;
      return complain(display, e);
    }
    if (heading && printing) shown.any = true;
    const count = countAll ? result.matches : result.count;
    if (o.without ? !count : count) found = true;
    if (o.q) { if (found) throw new Fail("", 0); return; }
    if (o.l || o.without) { if (o.l ? count : !count) out(label + ((o[0]) ? "\0" : "\n")); }
    else if (o.c || o.countm) { if (count || o.zero) out((names ? label + ":" : "") + count + "\n"); }
    else if (result.binary) out((names ? label + ": " : "") + `binary file matches (found "\\0" byte around offset ${result.at})\n`);
  }

  /** What a folder's own files say about the things in it. */
  const saysOf = (dir, repo, judging = (judge) => judge) => IGNORES.flatMap(({ name, git }, rank) => {
    if (git ? !repo || o.novcs : o.nodot) return [];
    const judge = rulesOf(dir, [name]);
    return judge ? [{ rank, git, judge: judging(judge) }] : [];
  });
  /** Whether something is left out: true, false when a rule asks for it, and null when none says anything. */
  const ignored = (rules, r, isDir) => {
    const said = [...IGNORES, null].map(() => null);
    for (const { rank, base, judge } of rules) { const j = judge(base ? r.slice(base.length + 1) : r, isDir); if (j !== null) said[rank] = j; }
    return said.find((x) => x !== null) ?? null;
  };
  const here = process.cwd();
  async function walk(dir, display, rel, rules, level, repo, parents) {
    let entries;
    try { entries = list(dir); } catch (e) { return complain(display || ".", e); }
    let mine = rules;
    if (!noignore) {
      // The rules of the project around this one end here.
      if (entries.includes(".git")) { repo = true; if (!o.anywhere) mine = mine.filter((m) => !m.git); }
      mine = [...mine, ...saysOf(dir, repo).map((m) => ({ ...m, base: rel }))];
    }
    for (const n of entries) {
      const full = join(dir, n), r = rel ? rel + "/" + n : n, d = display ? join(display, n) : n;
      let st;
      try { st = o.L ? fs.statSync(full) : fs.lstatSync(full); } catch (e) { complain(d, e); continue; }
      const isDir = st.isDirectory();
      if (!isDir && !st.isFile()) continue;
      // -g wins over hidden and ignored files, and is about the path from the current folder.
      let said = null;
      if (globs.length) {
        const whole = path.relative(here, path.resolve(full));
        for (const g of globs) if (!(g.folder && !isDir) && g.re.test(g.whole ? whole : n)) said = !g.not;
      }
      if (said === false) continue;
      if (said !== true) {
        if (!isDir && globs.some((g) => !g.not)) continue;
        const left = ignored(mine, r, isDir);
        if (left || (left === null && !hidden && n[0] === ".")) continue;
      }
      if (isDir) {
        if (level >= depth) continue;
        const real = o.L ? fs.realpathSync(full) : null;
        if (o.L && parents.includes(real) && fs.lstatSync(full).isSymbolicLink()) { broken = true; if (!o.nomessages) note(`File system loop found: ${d} points to an ancestor`); continue; }
        await walk(full, d, r, mine, level + 1, repo, o.L ? [...parents, real] : parents);
        continue;
      }
      if (said !== true) {
        if (include.length && !include.some((re) => re.test(n))) continue;
        if (exclude.some((re) => re.test(n))) continue;
      }
      await one(full, d, false);
    }
  }
  /** What the folders above the starting one say. .gitignore counts only inside a project. */
  const above = (dir) => {
    const start = path.resolve(dir), rules = [];
    let repo = !!o.anywhere, inside = false;
    const up = [];
    for (let p = start; p !== path.dirname(p); p = path.dirname(p)) up.push(path.dirname(p));
    const project = [start, ...up].findIndex((p) => fs.existsSync(join(p, ".git")));
    inside = project >= 0;
    if (!o.noparent) {
      for (const [i, p] of up.entries()) {
        const prefix = path.relative(p, start);
        rules.unshift(...saysOf(p, repo || (inside && i < project), (judge) => (rel, isDir) => judge(prefix + "/" + rel, isDir)).map((m) => ({ ...m, base: "" })));
      }
    }
    // What the person never wants in any project comes last of all.
    const always = rulesOf(join(process.env.XDG_CONFIG_HOME || join(process.env.HOME || "/", ".config"), "git"), ["ignore"]);
    if (always && !o.novcs && (inside || repo)) rules.unshift({ rank: IGNORES.length, git: false, base: "", judge: always });
    return { rules, repo: repo || inside };
  };
  for (const t of targets) {
    if (t === "-") { await one("-", "-", true); continue; }
    let st;
    try { st = fs.statSync(t); } catch (e) { complain(t, e); continue; }
    if (st.isDirectory()) {
      const { rules, repo } = noignore ? { rules: [], repo: false } : above(t);
      if (depth > 0) await walk(t, implicit ? "" : t, "", rules, 1, repo, o.L ? [fs.realpathSync(t)] : []);
    }
    else await one(t, t, true);
  }
  const parts = (p) => p.split("/").filter(Boolean);
  const byPath = (a, b) => { const [x, y] = [parts(a.display), parts(b.display)]; for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return x.length - y.length; };
  later.sort((a, b) => (sorting === "sortr" ? -1 : 1) * (order === "path" ? byPath(a, b) : a.time - b.time));
  for (const { file, display, named } of later) await each(file, display, named);
  if (implicit && !o.files && !searched && !broken && !found) note("No files were searched, which means rg probably applied a filter you didn't expect.");
  return found && o.q ? 0 : broken ? 2 : found ? 0 : 1;
}, { failure: 2 });
