// Page: harbour-os/commands.md. Running an awk program.
// A value is a number, a string, or a StrNum: text from input that counts as a number if it looks like one.
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { out, flush, readAll, err, Fail, lineBatches, decode, reason, problem } from "../cli.js";
import { translate, Pattern } from "../regex.js";
import { convert, SPEC } from "../format.js";
import { strftime } from "../date.js";

class StrNum { constructor(s) { this.s = s; } }
const NUMERIC = /^[ \t\n]*[+-]?((\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|inf|nan)[ \t\n]*$/i;
const PREFIX = /^[ \t\n]*[+-]?((\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/;
const input = (s) => new StrNum(s);
const BREAK = { b: 1 }, CONTINUE = { c: 1 }, NEXT = { n: 1 }, NEXTFILE = { f: 1 };
class Exit { constructor(code) { this.code = code; } }
class Return { constructor(value) { this.value = value; } }

export async function runAwk(program, { assigns, args, fs: separator }) {
  const globals = new Map();
  const arrays = new Map();
  let record = "", fields = [], split = true, nf = 0, stale = false;
  const num = (v) => {
    if (typeof v === "number") return v;
    if (v === undefined) return 0;
    const s = v instanceof StrNum ? v.s : v;
    const m = PREFIX.exec(s);
    return m ? Number(m[0]) : 0;
  };
  const format = (n, f) => {
    if (Number.isInteger(n)) return Math.abs(n) < 1e16 ? String(n) : BigInt(n).toString();
    if (!Number.isFinite(n)) return Number.isNaN(n) ? "nan" : n < 0 ? "-inf" : "inf";
    return sprintf(f, [n]);
  };
  const str = (v) => (typeof v === "string" ? v : v === undefined ? "" : v instanceof StrNum ? v.s : format(v, str(globals.get("CONVFMT"))));
  const looksNumber = (v) => typeof v === "number" || v === undefined || (v instanceof StrNum && NUMERIC.test(v.s));
  const truth = (v) => (typeof v === "number" ? v !== 0 : v === undefined ? false : v instanceof StrNum ? (NUMERIC.test(v.s) ? Number(v.s) !== 0 : v.s !== "") : v !== "");
  const compare = (a, b) => {
    if (looksNumber(a) && looksNumber(b)) { const x = num(a), y = num(b); return x < y ? -1 : x > y ? 1 : 0; }
    const x = str(a), y = str(b);
    return x < y ? -1 : x > y ? 1 : 0;
  };

  const cache = new Map();
  const regex = (source, flags = "") => {
    const ignore = truth(globals.get("IGNORECASE")) ? "i" : "";
    const key = flags + ignore + "\0" + source;
    let r = cache.get(key);
    if (!r) cache.set(key, (r = new Pattern(translate(source, { extended: true, escapes: true }), flags + ignore)));
    return r;
  };
  const toRegex = (node, env) => regex(node[0] === "regex" ? node[1] : str(value(node, env)));

  // ---- records and fields ----
  function splitText(s, sep) {
    if (s === "") return [];
    if (typeof sep === "string") {
      if (sep === " ") return s.match(/[^ \t\n]+/g) ?? [];
      if (sep === "") return [...s];
      if (sep.length === 1) return s.split(sep);
      sep = regex(sep);
    }
    const parts = [];
    let at = 0;
    for (const m of sep.all(s)) { if (!m[0]) continue; parts.push(s.slice(at, m.index)); at = m.index + m[0].length; }
    parts.push(s.slice(at));
    return parts;
  }
  const paragraph = () => str(globals.get("RS")) === "";
  function ensureSplit() {
    if (split) return;
    split = true;
    let parts;
    const widths = globals.get("FIELDWIDTHS");
    const fpat = globals.get("FPAT");
    if (fpat !== undefined && str(fpat)) parts = [...regex(str(fpat)).all(record)].map((m) => m[0]);
    else if (widths !== undefined && str(widths)) { let at = 0; parts = str(widths).trim().split(/\s+/).map((w) => record.slice(at, (at += Number(w)))); }
    else {
      parts = splitText(record, recordFS);
      if (paragraph() && recordFS !== " ") parts = parts.flatMap((x) => x.split("\n"));
    }
    fields = parts.map(input);
    nf = fields.length;
  }
  function rebuild() {
    if (!stale) return;
    stale = false;
    record = fields.map(str).join(str(globals.get("OFS")));
  }
  let recordFS = " ";
  const setRecord = (s) => { record = s; split = false; stale = false; recordFS = str(globals.get("FS")); };
  const field = (i) => {
    if (i < 0) throw new Fail(`trying to access out of range field ${i}`, 2);
    if (i === 0) { rebuild(); return input(record); }
    ensureSplit();
    return i <= nf ? fields[i - 1] : "";
  };
  const setField = (i, v) => {
    if (i < 0) throw new Fail(`trying to access out of range field ${i}`, 2);
    if (i === 0) return setRecord(str(v));
    ensureSplit();
    for (let k = nf; k < i; k++) fields[k] = "";
    fields[i - 1] = v instanceof StrNum ? v : str(v);
    nf = Math.max(nf, i);
    fields.length = nf;
    stale = true;
    rebuild();
  };
  const setNF = (n) => {
    ensureSplit();
    for (let k = nf; k < n; k++) fields[k] = "";
    nf = fields.length = Math.max(0, n);
    stale = true;
    rebuild();
  };

  // ---- variables and arrays ----
  // env is the current function's parameters: name -> {value, array}.
  const slot = (name, env) => env?.get(name);
  const getVar = (name, env) => {
    const s = slot(name, env);
    if (s) return s.value;
    if (name === "NF") { ensureSplit(); return nf; }
    if (arrays.has(name)) throw new Fail(`attempt to use array '${name}' in a scalar context`, 2);
    return globals.get(name);
  };
  const setVar = (name, env, v) => {
    const s = slot(name, env);
    if (s) return (s.value = v);
    if (name === "NF") return setNF(Math.trunc(num(v)));
    if (name === "$0") return setRecord(str(v));
    globals.set(name, v);
    return v;
  };
  const array = (name, env) => {
    const s = slot(name, env);
    if (s) {
      if (s.value !== undefined && !s.array) throw new Fail(`attempt to use scalar '${name}' as an array`, 2);
      return (s.array ??= new Map());
    }
    let a = arrays.get(name);
    if (!a) {
      if (globals.get(name) !== undefined) throw new Fail(`attempt to use scalar '${name}' as an array`, 2);
      arrays.set(name, (a = new Map()));
    }
    return a;
  };
  const key = (subs, env) => (subs.length === 1 ? str(value(subs[0], env)) : subs.map((x) => str(value(x, env))).join(str(globals.get("SUBSEP"))));
  /** Somewhere to read and write: the subscript or field number is worked out once. */
  function reference(node, env) {
    if (node[0] === "var") return { get: () => getVar(node[1], env), set: (v) => setVar(node[1], env, v) };
    if (node[0] === "field") { const i = Math.trunc(num(value(node[1], env))); return { get: () => field(i), set: (v) => setField(i, v) }; }
    if (node[0] === "index") { const a = array(node[1], env), k = key(node[2], env); return { get: () => { if (!a.has(k)) a.set(k, undefined); return a.get(k); }, set: (v) => a.set(k, v) }; }
    if (node[0] === "group") return reference(node[1], env);
    throw new Fail("cannot assign to that", 2);
  }

  // ---- printf ----
  function sprintf(f, values) {
    let result = "", at = 0, used = 0;
    const next = () => { if (used >= values.length) throw new Fail(`not enough arguments to satisfy format string '${f}'`, 2); return values[used++]; };
    for (let k = f.indexOf("%"); k >= 0; k = f.indexOf("%", at)) {
      result += f.slice(at, k);
      SPEC.lastIndex = k;
      const m = SPEC.exec(f);
      if (!m) { result += "%"; at = k + 1; continue; }
      at = SPEC.lastIndex;
      const [, flags, w, p, type] = m;
      if (type === "%") { result += "%"; continue; }
      const width = w === "*" ? num(next()) : Number(w);
      const precision = p === undefined ? undefined : p === "*" ? num(next()) : Number(p);
      const v = next();
      if (type === "c") result += convert(flags, width, undefined, "c", typeof v === "number" || (v instanceof StrNum && looksNumber(v)) ? String.fromCodePoint(Math.max(0, num(v)) % 0x110000) : str(v));
      else if (type === "s") result += convert(flags, width, precision, "s", str(v));
      else {
        const n = num(v);
        result += !Number.isFinite(n) && "diouxX".includes(type) ? convert(flags, width, undefined, "s", format(n)) : convert(flags, width, precision, type, n);
      }
    }
    return result + f.slice(at);
  }

  // ---- files and commands ----
  const writers = new Map(), readers = new Map();
  function write(redirect, text, env) {
    if (!redirect) return out(text);
    const name = str(value(redirect[1], env));
    if (redirect[0] === "|") {
      let w = writers.get(name);
      if (!w) writers.set(name, (w = { command: name, text: [] }));
      w.text.push(text);
      return;
    }
    if (name === "/dev/stdout" || name === "-") return out(text);
    if (name === "/dev/stderr") return err(text);
    let w = writers.get(name);
    if (!w) {
      try { writers.set(name, (w = { fd: fs.openSync(name, redirect[0] === ">>" ? "a" : "w") })); } catch (e) { throw new Fail(`can't redirect to '${name}' (${reason(e)})`, 2); }
    }
    fs.writeSync(w.fd, text);
  }
  function shell(command, options) {
    flush();
    const r = spawnSync("sh", ["-c", command], { maxBuffer: 1 << 28, ...options });
    if (r.error) throw new Fail(`cannot run '${command}': ${reason(r.error)}`, 2);
    return r;
  }
  function close(name) {
    const w = writers.get(name), r = readers.get(name);
    if (w) {
      writers.delete(name);
      if (w.command !== undefined) return shell(w.command, { input: w.text.join(""), stdio: ["pipe", "inherit", "inherit"] }).status ?? 1;
      fs.closeSync(w.fd);
    }
    if (r) { readers.delete(name); return r.status ?? 0; }
    return w ? 0 : -1;
  }
  function closeAll() { for (const name of [...writers.keys()]) close(name); }
  function lines(text) {
    const l = text.split("\n");
    if (l.at(-1) === "") l.pop();
    return { lines: l, at: 0 };
  }
  let typed = null;
  function getline(node, env) {
    const [, target, from, kind] = node;
    let line;
    if (kind === "main") {
      return take(readMain(), true);
    }
    const name = str(value(from, env));
    let r = readers.get(name);
    if (!r) {
      try {
        if (kind === "file") r = lines(decode(name === "-" || name === "/dev/stdin" ? typed ?? fs.readFileSync(0) : fs.readFileSync(name))[0]);
        else {
          const done = shell(name, { stdio: ["inherit", "pipe", "inherit"] });
          r = lines(decode(done.stdout)[0]); r.status = done.status;
        }
      } catch (e) { if (e.fail) throw e; return -1; }
      readers.set(name, r);
    }
    line = r.at < r.lines.length ? r.lines[r.at++] : null;
    return take(line, false);
    function take(l, main) {
      if (l === null) return 0;
      if (main) { globals.set("NR", num(globals.get("NR")) + 1); globals.set("FNR", num(globals.get("FNR")) + 1); }
      if (target) reference(target, env).set(input(l));
      else setRecord(l);
      return 1;
    }
  }

  // ---- main input ----
  let operand = 0, source = null, opened = false, readingWith = null;
  const assign = (text) => {
    const m = /^([A-Za-z_]\w*)=([^]*)$/.exec(text);
    if (!m) return false;
    setVar(m[1], null, input(unescapeAssign(m[2])));
    return true;
  };
  async function* records(file) {
    const rs = (readingWith = str(globals.get("RS")));
    if (rs === "\n") {
      for await (const batch of lineBatches(file)) yield batch.map((b) => decode(b.at(-1) === 10 ? b.subarray(0, -1) : b)[0]);
      return;
    }
    const all = [];
    for await (const batch of lineBatches(file)) all.push(...batch);
    let s = decode(Buffer.concat(all))[0];
    if (rs === "") {
      s = s.replace(/^\n+/, "").replace(/\n+$/, "");
      yield s ? s.split(/\n\n+/) : [];
    } else {
      const parts = rs.length === 1 ? s.split(rs) : splitText(s, regex(rs));
      if (parts.at(-1) === "") parts.pop();
      yield parts;
    }
  }
  /** The next record of the files named on the line, or null. Synchronous when one is in hand. */
  let batch = [], cursor = 0;
  // A program that uses a plain getline has all its input read at the start, so that it never has to wait.
  let preloaded = null, position = 0;
  async function preload() {
    preloaded = [];
    const argv = arrays.get("ARGV");
    let any = false;
    const load = async (path, name) => {
      preloaded.push({ file: name });
      try { for await (const part of records(path)) for (const line of part) preloaded.push(line); } catch (e) { if (!e.code) throw e; throw new Fail(`can't open file ${name} for reading (${reason(e)})`, 2); }
    };
    for (let i = 1; i < num(globals.get("ARGC")); i++) {
      const a = str(argv.get(String(i)));
      if (a === "") continue;
      if (/^[A-Za-z_]\w*=/.test(a)) preloaded.push({ assign: a });
      else { any = true; await load(a, a); }
    }
    if (!any) await load("-", "-");
  }
  function readPreloaded() {
    while (position < preloaded.length) {
      const item = preloaded[position++];
      if (typeof item === "string") return item;
      if (item.assign) assign(item.assign);
      else { globals.set("FILENAME", input(item.file)); globals.set("FNR", 0); }
    }
    return null;
  }
  function readMain() {
    if (preloaded) return readPreloaded();
    if (cursor < batch.length) return batch[cursor++];
    return more();
  }
  async function more() {
    for (;;) {
      if (cursor < batch.length) return batch[cursor++];
      if (!source && !(await nextFile())) return null;
      let n;
      try { n = await source.next(); } catch (e) { if (!e.code) throw e; problem(`can't open file ${str(globals.get("FILENAME"))}: ${reason(e)}`, 2); source = null; continue; }
      if (n.done) { source = null; await runBlocks(program.endfile); continue; }
      batch = n.value; cursor = 0;
    }
  }
  async function nextFile() {
    const argv = arrays.get("ARGV");
    for (;;) {
      operand++;
      if (operand >= num(globals.get("ARGC"))) break;
      const a = str(argv.get(String(operand)));
      if (a === "" || assign(a)) continue;
      opened = true;
      const piped = a === "-" || a === "/dev/stdin";
      try { if (!piped && fs.statSync(a).isDirectory()) { problem(`can't open file ${a}: Is a directory`, 2); continue; } if (!piped) fs.accessSync(a, fs.constants.R_OK); } catch (e) { throw new Fail(`can't open file ${a} for reading (${reason(e)})`, 2); }
      return startFile(a === "/dev/stdin" ? "-" : a, a);
    }
    if (opened) return false;
    opened = true;
    return startFile("-", "-");
  }
  async function startFile(path, name) {
    globals.set("FILENAME", input(name));
    globals.set("FNR", 0);
    source = records(path);
    batch = []; cursor = 0;
    try { await runBlocks(program.beginfile); } catch (e) { if (e !== NEXTFILE) throw e; source = null; return nextFile(); }
    return true;
  }

  // ---- built-in functions ----
  const builtins = {
    length(a, env) {
      if (!a.length) { rebuild(); return record.length; }
      const x = a[0];
      if (x[0] === "var" && (arrays.has(x[1]) || slot(x[1], env)?.array)) return array(x[1], env).size;
      return [...str(value(x, env))].length;
    },
    substr(a, env) {
      const s = str(value(a[0], env));
      let from = Math.trunc(num(value(a[1], env))), count = a[2] ? num(value(a[2], env)) : Infinity;
      if (from < 1) { from = 1; }
      return count > 0 ? s.substr(from - 1, count) : "";
    },
    index: (a, env) => str(value(a[0], env)).indexOf(str(value(a[1], env))) + 1,
    split(a, env) {
      const s = str(value(a[0], env));
      const target = array(a[1][1], env);
      const sep = a[2] ? (a[2][0] === "regex" ? regex(a[2][1]) : str(value(a[2], env))) : str(globals.get("FS"));
      const parts = splitText(s, sep);
      target.clear();
      parts.forEach((x, i) => target.set(String(i + 1), input(x)));
      return parts.length;
    },
    sub: (a, env) => substitute(a, env, false),
    gsub: (a, env) => substitute(a, env, true),
    gensub(a, env) {
      const re = toRegex(a[0], env), rep = str(value(a[1], env)), how = str(value(a[2], env));
      const s = a[3] ? str(value(a[3], env)) : str(field(0));
      const which = /^[gG]/.test(how) ? 0 : Math.trunc(num(how)) || 1;
      let result = "", at = 0, n = 0;
      for (const m of re.all(s)) {
        n++;
        if (which && n !== which) continue;
        result += s.slice(at, m.index) + rep.replace(/\\(\d)|\\([^])|&/g, (all, d, c) => (d !== undefined ? m[d] ?? "" : c !== undefined ? c : m[0]));
        at = m.index + m[0].length;
      }
      return result + s.slice(at);
    },
    match(a, env) {
      const s = str(value(a[0], env));
      const m = toRegex(a[1], env).exec(s);
      const start = m ? m.index + 1 : 0, len = m ? m[0].length : -1;
      globals.set("RSTART", start); globals.set("RLENGTH", len);
      if (a[2]) {
        const target = array(a[2][1], env);
        target.clear();
        if (m) m.forEach((g, i) => target.set(String(i), input(g ?? "")));
      }
      return start;
    },
    sprintf: (a, env) => { const v = a.map((x) => value(x, env)); return sprintf(str(v[0]), v.slice(1)); },
    toupper: (a, env) => str(value(a[0], env)).toUpperCase(),
    tolower: (a, env) => str(value(a[0], env)).toLowerCase(),
    int: (a, env) => Math.trunc(num(value(a[0], env))),
    sqrt: (a, env) => Math.sqrt(num(value(a[0], env))),
    exp: (a, env) => Math.exp(num(value(a[0], env))),
    log: (a, env) => Math.log(num(value(a[0], env))),
    sin: (a, env) => Math.sin(num(value(a[0], env))),
    cos: (a, env) => Math.cos(num(value(a[0], env))),
    atan2: (a, env) => Math.atan2(num(value(a[0], env)), num(value(a[1], env))),
    rand: () => { seedState = (seedState * 1103515245 + 12345) % 2147483648; return seedState / 2147483648; },
    srand(a, env) { const old = seed; seed = a.length ? num(value(a[0], env)) : Math.floor(Date.now() / 1000); seedState = Math.abs(Math.trunc(seed)) % 2147483648; return old; },
    system(a, env) {
      const command = str(value(a[0], env));
      return shell(command, { stdio: "inherit" }).status ?? 1;
    },
    close: (a, env) => close(str(value(a[0], env))),
    fflush: () => (flush(), 0),
    systime: () => Math.floor(Date.now() / 1000),
    strftime: (a, env) => strftime(a.length ? str(value(a[0], env)) : "%a %b %e %H:%M:%S %Z %Y", new Date(a.length > 1 ? num(value(a[1], env)) * 1000 : Date.now()), a.length > 2 && truth(value(a[2], env))),
    mktime: (a, env) => { const [Y, M, D, h, m, s] = str(value(a[0], env)).trim().split(/\s+/).map(Number); return s === undefined ? -1 : Math.floor(new Date(Y, M - 1, D, h, m, s).getTime() / 1000); },
    strtonum: (a, env) => { const s = str(value(a[0], env)).trim(); return /^0[xX]/.test(s) ? parseInt(s, 16) : /^0[0-7]+$/.test(s) ? parseInt(s, 8) : num(s); },
    asort: (a, env) => sorted(a, env, false),
    asorti: (a, env) => sorted(a, env, true),
  };
  let seed = 0, seedState = 0;
  function sorted(a, env, byKey) {
    const from = array(a[0][1], env), to = a[1] ? array(a[1][1], env) : from;
    const values = (byKey ? [...from.keys()] : [...from.values()]).sort(compare);
    to.clear();
    values.forEach((v, i) => to.set(String(i + 1), v));
    return values.length;
  }
  function substitute(a, env, global) {
    const re = toRegex(a[0], env);
    const rep = str(value(a[1], env));
    const target = reference(a[2] ?? ["field", ["num", 0]], env);
    const s = str(target.get());
    let result = "", at = 0, n = 0;
    for (const m of re.all(s)) {
      n++;
      result += s.slice(at, m.index) + rep.replace(/\\\\|\\&|&/g, (x) => (x === "&" ? m[0] : x === "\\&" ? "&" : "\\"));
      at = m.index + m[0].length;
      if (!global) break;
    }
    if (n) target.set(result + s.slice(at));
    return n;
  }

  // ---- expressions ----
  const arith = (op, a, b) => {
    if (op === "+") return a + b;
    if (op === "-") return a - b;
    if (op === "*") return a * b;
    if (op === "^") return a ** b;
    if (b === 0) throw new Fail(`division by zero attempted${op === "%" ? " in '%'" : ""}`, 2);
    return op === "/" ? a / b : a % b;
  };
  function value(node, env) {
    switch (node[0]) {
      case "num": case "str": return node[1];
      case "var": return getVar(node[1], env);
      case "field": return field(Math.trunc(num(value(node[1], env))));
      case "index": return reference(node, env).get();
      case "group": return value(node[1], env);
      case "regex": rebuild(); return regex(node[1]).test(record) ? 1 : 0;
      case "assign": {
        const [, op, target, right] = node;
        const ref = reference(target, env);
        const v = value(right, env);
        const result = op === "=" ? v : arith(op[0], num(ref.get()), num(v));
        ref.set(result);
        return result;
      }
      case "preinc": case "postinc": {
        const ref = reference(node[2], env);
        const old = num(ref.get());
        ref.set(old + node[1]);
        return node[0] === "preinc" ? old + node[1] : old;
      }
      case "arith": return arith(node[1], num(value(node[2], env)), num(value(node[3], env)));
      case "concat": return str(value(node[1], env)) + str(value(node[2], env));
      case "neg": return -num(value(node[1], env));
      case "pos": return num(value(node[1], env));
      case "not": return truth(value(node[1], env)) ? 0 : 1;
      case "and": return truth(value(node[1], env)) && truth(value(node[2], env)) ? 1 : 0;
      case "or": return truth(value(node[1], env)) || truth(value(node[2], env)) ? 1 : 0;
      case "ternary": return value(truth(value(node[1], env)) ? node[2] : node[3], env);
      case "compare": {
        const c = compare(value(node[2], env), value(node[3], env));
        const op = node[1];
        return (op === "<" ? c < 0 : op === "<=" ? c <= 0 : op === "==" ? c === 0 : op === "!=" ? c !== 0 : op === ">=" ? c >= 0 : c > 0) ? 1 : 0;
      }
      case "match": {
        const s = str(value(node[2], env));
        return toRegex(node[3], env).test(s) !== node[1] ? 1 : 0;
      }
      case "in": return array(node[2], env).has(key(node[1], env)) ? 1 : 0;
      case "getline": return getline(node, env);
      case "call": {
        const own = program.functions.get(node[1]);
        if (own) return call(node, own, env);
        const fn = builtins[node[1]];
        if (!fn) throw new Fail(`calling undefined function ${node[1]}`, 2);
        return fn(node[2], env);
      }
      default: throw new Fail("syntax error", 2);
    }
  }
  let depth = 0;
  function call(node, fn, env) {
    const [, name, args] = node;
    if (args.length > fn.params.length) throw new Fail(`function ${name} called with too many arguments`, 2);
    if (++depth > 2000) throw new Fail("function calls nested too deeply", 2);
    const locals = new Map();
    fn.params.forEach((param, i) => {
      const a = args[i];
      const s = { value: undefined, array: null };
      if (a?.[0] === "var") {
        const outer = slot(a[1], env);
        if (outer?.array) s.array = outer.array;
        else if (!outer && arrays.has(a[1])) s.array = arrays.get(a[1]);
        else {
          s.value = getVar(a[1], env);
          // Not used yet: if the function makes it an array, the caller gets it.
          if (s.value === undefined) { s.array = null; s.lend = () => { if (s.array) { if (outer) outer.array = s.array; else arrays.set(a[1], s.array); } }; }
        }
      } else if (a) s.value = value(a, env);
      locals.set(param, s);
    });
    let result = "";
    try { exec(fn.body, locals); } catch (e) {
      if (!(e instanceof Return)) throw e;
      result = e.value;
    } finally {
      depth--;
      for (const s of locals.values()) s.lend?.();
    }
    return result;
  }

  // ---- statements ----
  function print(node, env) {
    const [kind, args, redirect] = node;
    if (kind === "printf") {
      const v = args.map((a) => value(a, env));
      return write(redirect, sprintf(str(v[0]), v.slice(1)), env);
    }
    let text;
    if (!args.length) { rebuild(); text = record; }
    else {
      const ofmt = str(globals.get("OFMT"));
      text = args.map((a) => { const v = value(a, env); return typeof v === "number" ? format(v, ofmt) : str(v); }).join(str(globals.get("OFS")));
    }
    return write(redirect, text + str(globals.get("ORS")), env);
  }
  let steps = 0;
  function exec(node, env) {
    switch (node[0]) {
      case "expr": value(node[1], env); return;
      case "print": case "printf": print(node, env); return;
      case "block": for (const s of node[1]) exec(s, env); return;
      case "if": if (truth(value(node[1], env))) exec(node[2], env); else if (node[3]) exec(node[3], env); return;
      case "for": {
        const [, init, cond, step, body] = node;
        if (init) exec(init, env);
        while (!cond || truth(value(cond, env))) {
          try { exec(body, env); } catch (e) { if (e === BREAK) break; if (e !== CONTINUE) throw e; }
          if (step) exec(step, env);
          if (++steps % 4096 === 0) flush();
        }
        return;
      }
      case "do": do { try { exec(node[1], env); } catch (e) { if (e === BREAK) break; if (e !== CONTINUE) throw e; } } while (truth(value(node[2], env))); return;
      case "forin": {
        for (const k of [...array(node[2], env).keys()]) {
          setVar(node[1], env, input(k));
          try { exec(node[3], env); } catch (e) { if (e === BREAK) break; if (e !== CONTINUE) throw e; }
        }
        return;
      }
      case "delete": {
        const a = array(node[1], env);
        if (node[2]) a.delete(key(node[2], env)); else a.clear();
        return;
      }
      case "break": throw BREAK;
      case "continue": throw CONTINUE;
      case "next": throw NEXT;
      case "nextfile": throw NEXTFILE;
      case "exit": throw new Exit(node[1] ? Math.trunc(num(value(node[1], env))) : null);
      case "return": throw new Return(node[1] ? value(node[1], env) : "");
    }
  }
  async function runBlocks(blocks) {
    for (const b of blocks) await execTop(b);
  }
  async function execTop(node) {
    exec(node, null);
    const w = out("");
    if (w) await w;
  }

  // ---- the run ----
  for (const [k, v] of Object.entries({ FS: separator ?? " ", OFS: " ", ORS: "\n", RS: "\n", NR: 0, FNR: 0, SUBSEP: "\x1c", CONVFMT: "%.6g", OFMT: "%.6g", RSTART: 0, RLENGTH: -1, FILENAME: "" })) globals.set(k, v);
  arrays.set("ARGV", new Map([["0", "awk"], ...args.map((a, i) => [String(i + 1), input(a)])]));
  arrays.set("ENVIRON", new Map(Object.entries(process.env).map(([k, v]) => [k, input(v)])));
  globals.set("ARGC", args.length + 1);
  for (const a of assigns) if (!assign(a)) throw new Fail(`'${a}' is not a variable assignment`, 2);

  let code = 0;
  const usesTyped = (node) => (Array.isArray(node) ? (node[0] === "getline" && node[3] === "file" && /"(?:-|\/dev\/stdin)"/.test(JSON.stringify(node[2]))) || node.some(usesTyped) : !!node && typeof node === "object" && Object.values(node).some(usesTyped));
  const usesGetline = (node) => (Array.isArray(node) ? (node[0] === "getline" && node[3] === "main") || node.some(usesGetline) : !!node && typeof node === "object" && Object.values(node).some(usesGetline));
  if (usesGetline([program.begin, program.end, program.rules, [...program.functions.values()]])) {
    if (program.beginfile.length || program.endfile.length) throw new Fail("getline together with BEGINFILE or ENDFILE is not supported", 2);
    await preload();
  }
  try {
    await runBlocks(program.begin);
    if (program.rules.length || program.end.length || program.endfile.length || program.beginfile.length) {
      const active = new Set();
      for (;;) {
        let line = readMain();
        if (line !== null && typeof line === "object") line = await line;
        if (line === null) break;
        if (readingWith !== null && str(globals.get("RS")) !== readingWith) throw new Fail("changing RS while a file is being read is not supported; set it in BEGIN", 2);
        setRecord(line);
        globals.set("NR", num(globals.get("NR")) + 1);
        globals.set("FNR", num(globals.get("FNR")) + 1);
        try {
          for (let i = 0; i < program.rules.length; i++) {
            const { pattern, action } = program.rules[i];
            if (pattern) {
              if (pattern[0] === "range") {
                if (!active.has(i)) { if (!truth(value(pattern[1], null))) continue; active.add(i); }
                if (truth(value(pattern[2], null))) active.delete(i);
              } else if (!truth(value(pattern, null))) continue;
            }
            if (action) await execTop(action);
            else { rebuild(); out(record + str(globals.get("ORS"))); }
          }
        } catch (e) {
          if (e === NEXTFILE) { source = null; batch = []; cursor = 0; await runBlocks(program.endfile); }
          else if (e !== NEXT) throw e;
        }
        const w = out("");
        if (w) await w;
      }
    }
  } catch (e) {
    if (!(e instanceof Exit)) { closeAll(); throw e; }
    code = e.code ?? 0;
  }
  try { await runBlocks(program.end); } catch (e) {
    if (!(e instanceof Exit)) throw e;
    code = e.code ?? code;
  }
  closeAll();
  return code;
}

function unescapeAssign(s) {
  return s.replace(/\\([ntr\\])/g, (all, c) => ({ n: "\n", t: "\t", r: "\r", "\\": "\\" })[c]);
}
