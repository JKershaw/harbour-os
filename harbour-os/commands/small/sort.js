// Page: harbour-os/commands.md. Compares in the C locale: by bytes.
import fs from "node:fs";
import { run, out, parse, readAll, holdLines, Fail, quote, problem, reason } from "../lib/cli.js";
const FLAGS = "bdfghiMnrRVsu";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const num = (s) => { const m = /^[ \t]*(-?(?:\d+\.?\d*|\.\d+))/.exec(s); return m ? Number(m[1]) : 0; };
const human = (s) => {
  const m = /^[ \t]*(-?(?:\d+\.?\d*|\.\d+))([KkMGTPEZY]?)/.exec(s);
  if (!m) return [0, 0];
  const v = Number(m[1]);
  return [Math.sign(v) * (v === 0 || !m[2] ? 0 : "KMGTPEZY".indexOf(m[2].toUpperCase()) + 1), v];
};
const general = (s) => { const v = parseFloat(s); return Number.isNaN(v) ? -Infinity : v; };
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
function version(a, b) {
  const rank = (c) => (c === undefined ? 0 : c === "~" ? -1 : /\d/.test(c) ? 0 : /[A-Za-z]/.test(c) ? c.charCodeAt(0) : c.charCodeAt(0) + 256);
  const suffix = /(\.[A-Za-z~][A-Za-z0-9~]*)*$/;
  const strip = (s) => s.replace(suffix, "");
  const compare = (x, y) => {
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      while ((i < x.length && !/\d/.test(x[i])) || (j < y.length && !/\d/.test(y[j]))) {
        const d = rank(x[i]) - rank(y[j]);
        if (d) return Math.sign(d);
        i++; j++;
      }
      const m = /^\d*/.exec(x.slice(i))[0], n = /^\d*/.exec(y.slice(j))[0];
      i += m.length; j += n.length;
      const d = cmp(BigInt(m || 0), BigInt(n || 0));
      if (d) return d;
    }
    return 0;
  };
  return compare(strip(a), strip(b)) || compare(a, b);
}
run("sort", async (argv) => {
  const { o, opts, args } = parse(argv, {
    short: "bdfghiMnrRVsuk:t:o:cCmzS:T:", code: 2,
    long: { "ignore-leading-blanks": "b", "dictionary-order": "d", "ignore-case": "f", "general-numeric-sort": "g", "human-numeric-sort": "h", "ignore-nonprinting": "i", "month-sort": "M", "numeric-sort": "n", reverse: "r", "version-sort": "V", stable: "s", unique: "u", "key:": "k", "field-separator:": "t", "output:": "o", "check::": "c", merge: "m", "zero-terminated": "z", "buffer-size:": "S", "temporary-directory:": "T", "parallel:": "parallel" },
  });
  if (o.R) throw new Fail("random sorting (-R) is not supported", 2);
  if (o.t !== undefined && Buffer.byteLength(String(o.t)) !== 1 && o.t !== "\\0") throw new Fail(`multi-character tab ${quote(o.t)}`, 2);
  const sep = o.t === undefined ? null : o.t === "\\0" ? "\0" : Buffer.from(o.t).toString("latin1");
  const global = new Set(opts.map(([k]) => k).filter((k) => FLAGS.includes(k)));
  const keys = opts.filter(([k]) => k === "k").map(([, v]) => {
    const m = /^(\d+)(?:\.(\d+))?([bdfghiMnrV]*)(?:,(\d+)(?:\.(\d+))?([bdfghiMnrV]*))?$/.exec(v);
    if (!m || Number(m[1]) === 0 || m[2] === "0") throw new Fail(`invalid field specification ${quote(v)}`, 2);
    const own = new Set(m[3] + (m[6] ?? ""));
    return {
      f1: +m[1], c1: +(m[2] ?? 1), f2: m[4] ? +m[4] : null, c2: +(m[5] ?? 0),
      flags: own.size ? own : global,
      b1: own.size ? m[3].includes("b") : global.has("b"), b2: own.size ? !!m[6]?.includes("b") : global.has("b"),
    };
  });
  // Without -k the whole line is the key.
  if (!keys.length && [..."bdfghiMnV"].some((f) => global.has(f))) keys.push({ f1: 1, c1: 1, f2: null, c2: 0, flags: global, b1: global.has("b"), b2: false });
  const starts = (s) => {
    const at = [];
    if (sep !== null) { let p = 0; for (;;) { const e = s.indexOf(sep, p); at.push([p, e < 0 ? s.length : e]); if (e < 0) break; p = e + 1; } }
    else { const re = /[ \t]*[^ \t]*/y; let p = 0; do { re.lastIndex = p; re.exec(s); at.push([p, re.lastIndex]); p = re.lastIndex; } while (p < s.length); }
    return at;
  };
  const skipBlanks = (s, p) => { while (s[p] === " " || s[p] === "\t") p++; return p; };
  const extract = (s, k, fields) => {
    let from = s.length, to = s.length;
    if (k.f1 <= fields.length) {
      from = fields[k.f1 - 1][0];
      if (k.b1) from = skipBlanks(s, from);
      from = Math.min(s.length, from + k.c1 - 1);
    }
    if (k.f2 !== null && k.f2 <= fields.length) {
      to = fields[k.f2 - 1][1];
      if (k.c2) { let p = fields[k.f2 - 1][0]; if (k.b2) p = skipBlanks(s, p); to = Math.min(s.length, p + k.c2); }
    }
    let t = s.slice(from, Math.max(from, to));
    const f = k.flags;
    if (f.has("n")) return num(t);
    if (f.has("g")) return general(t);
    if (f.has("h")) return human(t);
    if (f.has("M")) return MONTHS.indexOf(t.trimStart().slice(0, 3).toUpperCase());
    if (f.has("d")) t = t.replace(/[^A-Za-z0-9 \t]/g, "");
    if (f.has("i") && !f.has("d")) t = t.replace(/[^ -~]/g, "");
    if (f.has("f")) t = t.replace(/[a-z]+/g, (x) => x.toUpperCase());
    return t;
  };
  const record = (s) => {
    if (!keys.length) return { s };
    const fields = starts(s);
    return { s, k: keys.map((k) => extract(s, k, fields)) };
  };
  const byKeys = (a, b) => {
    for (let i = 0; i < keys.length; i++) {
      const f = keys[i].flags, x = a.k[i], y = b.k[i];
      let d = f.has("h") && Array.isArray(x) ? cmp(x[0], y[0]) || cmp(x[1], y[1]) : f.has("V") ? version(x, y) : cmp(x, y);
      if (d) return f.has("r") ? -d : d;
    }
    return 0;
  };
  const last = (a, b) => (global.has("r") ? cmp(b.s, a.s) : cmp(a.s, b.s));
  const primary = keys.length ? byKeys : last;
  const full = keys.length && !o.s && !o.u ? (a, b) => byKeys(a, b) || last(a, b) : primary;
  const delim = o.z ? "\0" : "\n";
  const files = args.length ? args : ["-"];
  const lines = [];
  let weight = 0;
  for (const f of files) {
    let b;
    try { b = await readAll(f); } catch (e) { throw new Fail(`${e.code === "EISDIR" ? "read failed" : "cannot read"}: ${f}: ${reason(e)}`, 2); }
    try { weight = holdLines(weight, b, delim.charCodeAt(0)); } catch (e) { throw new Fail(`cannot read: ${f}: ${e.message}`, 2); }
    const parts = b.toString("latin1").split(delim);
    if (parts.at(-1) === "") parts.pop();
    for (const p of parts) lines.push(record(p));
  }
  if (o.c || o.C) {
    for (let i = 1; i < lines.length; i++) {
      const d = full(lines[i - 1], lines[i]);
      if (d > 0 || (o.u && d === 0)) {
        if (o.c && o.c !== "quiet" && o.c !== "silent") problem(`${files[0]}:${i + 1}: disorder: ${Buffer.from(lines[i].s, "latin1")}`);
        return 1;
      }
    }
    return 0;
  }
  lines.sort(full);
  const kept = o.u ? lines.filter((l, i) => !i || primary(lines[i - 1], l) !== 0) : lines;
  const result = Buffer.from(kept.map((l) => l.s + delim).join(""), "latin1");
  if (o.o !== undefined) {
    try { fs.writeFileSync(o.o, result); } catch (e) { throw new Fail(`open failed: ${o.o}: ${reason(e)}`, 2); }
  } else out(result);
}, { failure: 2 });
