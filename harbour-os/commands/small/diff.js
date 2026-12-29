// Page: harbour-os/commands.md.
import fs from "node:fs";
import { readAll, run, out, parse, Fail, reason, quote, integer, problem } from "../lib/cli.js";
import { join, list, typeName, base } from "../lib/files.js";
import { compare } from "../lib/myers.js";
import { glob, compile } from "../lib/regex.js";
import { strftime } from "../lib/date.js";

run("diff", async (argv) => {
  const { o, opts, args } = parse(argv, {
    short: "uU:cC:rqsNwbBiyaZEx:I:tdp", code: 2,
    long: { "unified::": "unified", "context::": "context", recursive: "r", brief: "q", "report-identical-files": "s", "new-file": "N", "ignore-all-space": "w", "ignore-space-change": "b", "ignore-blank-lines": "B", "ignore-case": "i", "side-by-side": "y", text: "a", "ignore-trailing-space": "Z", "exclude:": "x", "ignore-matching-lines:": "I", "label:": "label", "color::": "color", "strip-trailing-cr": "cr", minimal: "d", "unidirectional-new-file": "P", "no-dereference": "nd" },
  });
  if (o.nd) throw new Fail("--no-dereference is not supported by Harbour's diff", 2);
  if (o.y) throw new Fail("side by side (-y) is not supported by Harbour's diff", 2);
  if (o.c || o.C !== undefined || o.context !== undefined) throw new Fail("context format (-c) is not supported by Harbour's diff; use -u", 2);
  for (const k of ["E", "p", "t"]) if (o[k]) throw new Fail(`option -${k} is not supported by Harbour's diff`, 2);
  if (args.length !== 2) throw new Fail(args.length < 2 ? `missing operand after '${args[0] ?? "diff"}'` : `extra operand '${args[2]}'`, 2);
  const unified = o.u || o.U !== undefined || o.unified !== undefined;
  const context = o.U !== undefined ? integer(o.U, "context length", 2) : typeof o.unified === "string" ? integer(o.unified, "context length", 2) : 3;
  const labels = opts.filter(([k]) => k === "label").map(([, v]) => v);
  const excluded = opts.filter(([k]) => k === "x").map(([, v]) => glob(v));
  const ignored = opts.filter(([k]) => k === "I").map(([, v]) => compile(v));
  const colour = o.color === "always" || ((o.color === true || o.color === "auto") && process.stdout.isTTY);
  const paint = (c, s) => (colour ? `\x1b[${c}m${s}\x1b[0m` : s);
  // The options as they were typed, for the line above each file of a folder.
  const flags = argv.filter((a) => !args.includes(a)).join(" ");
  let code = 0;

  function lines(buffer) {
    const s = buffer.toString("latin1");
    const list = s.split("\n");
    const complete = list.at(-1) === "";
    if (complete) list.pop();
    return { list, complete };
  }
  function normalise(line) {
    let l = line;
    if (o.cr) l = l.replace(/\r$/, "");
    if (o.w) l = l.replace(/[ \t\r\f\v]+/g, "");
    else if (o.b) l = l.replace(/[ \t\r\f\v]+$/, "").replace(/[ \t\r\f\v]+/g, " ");
    else if (o.Z) l = l.replace(/[ \t\r\f\v]+$/, "");
    if (o.i) l = l.toLowerCase();
    return l;
  }
  function changes(x, y) {
    const ids = new Map();
    const number = (file) => file.list.map((l, i) => {
      // A last line without a newline is not the same as one with it, unless blanks don't count.
      const key = normalise(l) + (!file.complete && i === file.list.length - 1 && !(o.w || o.b || o.Z) ? "\n" : "");
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = ids.size));
      return id;
    });
    const ix = number(x), iy = number(y);
    // As the original: the lines both files start and end with are set aside first (all but the
    // ones that will be shown around a change), so runs of changes can't slide into them.
    const horizon = unified ? context : 0;
    const same = (i, j) => x.list[i] === y.list[j] && (x.complete || i < x.list.length - 1) === (y.complete || j < y.list.length - 1);
    const least = Math.min(x.list.length, y.list.length);
    let head = 0, tail = 0;
    while (head < least && same(head, head)) head++;
    while (tail < least - head && same(x.list.length - 1 - tail, y.list.length - 1 - tail)) tail++;
    head = Math.max(0, head - horizon); tail = Math.max(0, tail - horizon);
    const [some, more] = compare(ix.slice(head, ix.length - tail), iy.slice(head, iy.length - tail));
    const gone = new Uint8Array(ix.length), come = new Uint8Array(iy.length);
    gone.set(some, head); come.set(more, head);
    const result = [];
    for (let i = 0, j = 0; i < x.list.length || j < y.list.length; ) {
      if (!gone[i] && !come[j]) { i++; j++; continue; }
      const c = { i, j, del: 0, add: 0 };
      while (i < x.list.length && gone[i]) { i++; c.del++; }
      while (j < y.list.length && come[j]) { j++; c.add++; }
      const all = [...x.list.slice(c.i, i), ...y.list.slice(c.j, j)];
      c.trivial = (o.B && all.every((l) => (o.w || o.b ? /^\s*$/.test(l) : l === ""))) || (ignored.length && all.every((l) => ignored.some((r) => r.test(l))));
      result.push(c);
    }
    return result;
  }
  const line = async (prefix, file, i, c) => {
    const last = !file.complete && i === file.list.length - 1;
    if (colour && c) await out(`\x1b[${c}m` + prefix + Buffer.from(file.list[i], "latin1").toString() + "\x1b[0m\n");
    else await out(prefix + file.list[i] + "\n", "latin1");
    if (last) await out("\\ No newline at end of file\n");
  };
  const range = (from, count) => (count <= 1 ? String(from + count) : `${from + 1},${from + count}`);
  const header = (name, st, label) => label ?? `${name}\t${st ? strftime("%Y-%m-%d %H:%M:%S.%N %z", st.mtime, false, Math.floor((((st.mtimeMs % 1000) + 1000) % 1000) * 1e6)) : strftime("%Y-%m-%d %H:%M:%S.%N %z", new Date(0), false, 0)}`;

  async function files(p, q, inFolder) {
    // `readFileSync(0)` can fail on a pipe, so standard input is read as the other commands read it.
    // `fstat` fails on a pipe there too, and only the time in a heading comes from it.
    const ofInput = () => { try { return fs.fstatSync(0); } catch { const now = new Date(); return { mtime: now, mtimeMs: now.getTime(), isDirectory: () => false }; } };
    const load = async (name) => {
      if (name === null) return { data: Buffer.alloc(0), st: null };
      if (name === "-") return { data: await readAll("-"), st: ofInput() };
      return { data: fs.readFileSync(name), st: fs.statSync(name) };
    };
    let a, b;
    try { a = await load(p.path); b = await load(q.path); } catch (e) { problem(`${e.path ?? p.name}: ${reason(e)}`, 2); code = 2; return; }
    const same = () => { if (o.s) out(`Files ${p.name} and ${q.name} are identical\n`); };
    if (a.data.equals(b.data)) return same();
    if (!o.a && (a.data.subarray(0, 65536).includes(0) || b.data.subarray(0, 65536).includes(0))) {
      out(`${o.q ? "Files" : "Binary files"} ${p.name} and ${q.name} differ\n`);
      code = Math.max(code, 1);
      return;
    }
    const x = lines(a.data), y = lines(b.data);
    const all = changes(x, y);
    if (all.every((c) => c.trivial)) return same();
    code = Math.max(code, 1);
    if (o.q) return void out(`Files ${p.name} and ${q.name} differ\n`);
    if (inFolder) out(`diff${flags ? " " + flags : ""} ${p.name} ${q.name}\n`);
    if (!unified) {
      for (const c of all) {
        if (c.trivial) continue;
        const op = c.del && c.add ? "c" : c.del ? "d" : "a";
        out(paint(36, `${range(c.i, c.del)}${op}${range(c.j, c.add)}`) + "\n");
        for (let k = 0; k < c.del; k++) await line("< ", x, c.i + k, 31);
        if (op === "c") out("---\n");
        for (let k = 0; k < c.add; k++) await line("> ", y, c.j + k, 32);
      }
      return;
    }
    out(paint(1, `--- ${header(p.name, a.st, labels[0])}`) + "\n" + paint(1, `+++ ${header(q.name, b.st, labels[1])}`) + "\n");
    for (let k = 0; k < all.length; ) {
      // Changes that are close share a hunk.
      let last = k;
      while (last + 1 < all.length && all[last + 1].i - (all[last].i + all[last].del) <= 2 * context) last++;
      const group = all.slice(k, last + 1);
      k = last + 1;
      if (group.every((c) => c.trivial)) continue;
      const before = Math.min(context, group[0].i, group[0].j);
      const end = group.at(-1);
      const after = Math.min(context, x.list.length - end.i - end.del, y.list.length - end.j - end.add);
      const i0 = group[0].i - before, j0 = group[0].j - before;
      const i1 = end.i + end.del + after, j1 = end.j + end.add + after;
      const span = (from, to) => (to - from === 1 ? String(from + 1) : `${to === from ? from : from + 1},${to - from}`);
      out(paint(36, `@@ -${span(i0, i1)} +${span(j0, j1)} @@`) + "\n");
      let i = i0;
      for (const c of group) {
        for (; i < c.i; i++) await line(" ", x, i);
        for (let n = 0; n < c.del; n++) await line("-", x, c.i + n, 31);
        for (let n = 0; n < c.add; n++) await line("+", y, c.j + n, 32);
        i = c.i + c.del;
      }
      for (; i < i1; i++) await line(" ", x, i);
    }
  }

  const info = (p) => { if (p === "-") return { isDirectory: () => false }; try { return fs.statSync(p); } catch { return null; } };
  async function folders(p, q) {
    const read = (d) => (d === null ? [] : list(d));
    let left, right;
    try { left = read(p.path); right = read(q.path); } catch (e) { problem(`${e.path}: ${reason(e)}`, 2); code = 2; return; }
    const have = [new Set(left), new Set(right)];
    for (const n of [...new Set([...left, ...right])].sort()) {
      if (excluded.some((r) => r.test(n))) continue;
      const a = { name: join(p.name, n), path: have[0].has(n) ? join(p.name, n) : null };
      const b = { name: join(q.name, n), path: have[1].has(n) ? join(q.name, n) : null };
      const s = a.path && info(a.path), t = b.path && info(b.path);
      if (!a.path || !b.path) {
        const whole = o.N || (o.P && !a.path);
        if (!whole) { out(`Only in ${(a.path ? p.name : q.name).replace(/\/$/, "")}: ${n}\n`); code = Math.max(code, 1); continue; }
        if ((s || t)?.isDirectory()) { if (o.r) await folders(a, b); continue; }
        await files(a, b, true);
      } else if (!s || !t) { problem(`${!s ? a.name : b.name}: No such file or directory`, 2); code = 2; }
      else if (s.isDirectory() && t.isDirectory()) { if (o.r) await folders(a, b); else out(`Common subdirectories: ${a.name} and ${b.name}\n`); }
      else if (s.isDirectory() !== t.isDirectory()) { out(`File ${a.name} is a ${typeName(s)} while file ${b.name} is a ${typeName(t)}\n`); code = Math.max(code, 1); }
      else await files(a, b, true);
    }
  }

  let [p, q] = args;
  const s = info(p), t = info(q);
  if (!s && !(o.N && t)) problem(`${p}: No such file or directory`, 2);
  if (!t && !(o.N && s)) problem(`${q}: No such file or directory`, 2);
  if ((!s && !(o.N && t)) || (!t && !(o.N && s))) return 2;
  if (s?.isDirectory() && t?.isDirectory()) await folders({ name: p, path: p }, { name: q, path: q });
  else {
    if (s?.isDirectory()) p = join(p, base(q));
    if (t?.isDirectory()) q = join(q, base(p));
    await files({ name: p, path: s ? p : null }, { name: q, path: t ? q : null }, false);
  }
  return code;
}, { failure: 2 });
