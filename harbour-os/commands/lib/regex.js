// Page: harbour-os/commands.md. POSIX patterns (basic and extended, with GNU extras) as JavaScript ones.
import { Fail } from "./cli.js";

const CLASSES = {
  alpha: "\\p{L}", digit: "0-9", alnum: "\\p{L}0-9", upper: "\\p{Lu}", lower: "\\p{Ll}",
  space: " \\t\\n\\r\\f\\v", blank: " \\t", punct: "!-\\/:-@\\[-`{-~", xdigit: "0-9A-Fa-f",
  cntrl: "\\x00-\\x1f\\x7f", print: "\\x20-\\x7e\\u00a0-\\u{10ffff}", graph: "\\x21-\\x7e\\u00a1-\\u{10ffff}", word: "\\p{L}0-9_",
};
const lit = (c) => (/[\^$\\.*+?()[\]{}|\/]/.test(c) ? "\\" + c : c);

function bracket(p, i, { escapes }) {
  let j = i + 1, out = "[";
  if (p[j] === "^") { out += "^"; j++; }
  let first = true;
  for (;; first = false) {
    if (j >= p.length) throw new Fail("Unmatched [, [^, [:, [., or [=", 2);
    let c = p[j];
    if (c === "]" && !first) break;
    if (c === "[" && p[j + 1] === ":") {
      const end = p.indexOf(":]", j + 2);
      const cls = end > 0 && CLASSES[p.slice(j + 2, end)];
      if (!cls) throw new Fail("Unknown character class name", 2);
      out += cls; j = end + 2; continue;
    }
    if (c === "[" && (p[j + 1] === "=" || p[j + 1] === ".") && p[j + 3] === p[j + 1] && p[j + 4] === "]") { c = p[j + 2]; j += 4; }
    else if (escapes && c === "\\" && j + 1 < p.length) {
      const n = p[j + 1], map = { n: "\n", t: "\t", r: "\r", "\\": "\\", "]": "]", "-": "-", "^": "^" };
      if (n in map) { c = map[n]; j++; }
    }
    j++;
    const esc = (x) => (/[\\\]\[^\-]/.test(x) ? "\\" + x : x);
    if (p[j] === "-" && j + 1 < p.length && p[j + 1] !== "]") {
      const hi = p[j + 1];
      if (hi < c) throw new Fail("Invalid range end", 2);
      out += esc(c) + "-" + esc(hi); j += 2;
    } else out += esc(c);
  }
  return [out + "]", j];
}

/**
 * @param {string} p the pattern
 * @param {{extended?: boolean, escapes?: boolean, newline?: boolean}} how `escapes` lets \n, \t and
 *   friends work inside brackets too (sed and awk).
 * @returns {string[]} the top-level alternatives, as JavaScript sources
 */
export function translate(p, { extended = false, escapes = false } = {}) {
  const alts = [];
  let out = "", depth = 0, atom = false; // atom: something a repeat can apply to
  const groups = [];
  const repeat = (q) => {
    // a** and the like are allowed by POSIX
    if (/(?:[*+?]|\{\d*,?\d*\})$/.test(out) && !out.endsWith("\\" + out.slice(-1))) out = out.slice(0, atomStart) + "(?:" + out.slice(atomStart) + ")";
    out += q;
  };
  let atomStart = 0;
  const add = (s) => { atomStart = out.length; out += s; atom = true; };
  const open = () => { groups.push(out.length); out += "("; depth++; atom = false; };
  const close = () => {
    if (!depth) throw new Fail("Unmatched ) or \\)", 2);
    depth--; out += ")"; atomStart = groups.pop(); atom = true;
  };
  const alt = () => {
    if (depth) { out += "|"; atom = false; } else { alts.push(out); out = ""; atom = false; }
  };
  const interval = (i, closer) => {
    const end = p.indexOf(closer, i);
    const body = end < 0 ? "" : p.slice(i, end);
    const m = /^(\d*)(,?)(\d*)$/.exec(body);
    if (!m || (!m[1] && !m[3])) return null;
    if (m[3] && Number(m[1]) > Number(m[3])) throw new Fail("Invalid content of \\{\\}", 2);
    repeat(`{${m[1] || 0}${m[2]}${m[3]}}`);
    return end + closer.length - 1;
  };
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "\\") {
      const n = p[++i];
      if (n === undefined) throw new Fail("Trailing backslash", 2);
      if (!extended && n === "(") open();
      else if (!extended && n === ")") close();
      else if (!extended && n === "|") alt();
      else if (!extended && n === "{") {
        if (!atom) { add("\\{"); continue; }
        const end = interval(i + 1, "\\}");
        if (end === null) throw new Fail("Invalid content of \\{\\}", 2);
        i = end;
      } else if (!extended && (n === "+" || n === "?")) { if (atom) repeat(n); else add("\\" + n); }
      else if (/[1-9]/.test(n)) add("\\" + n);
      else if (n === "w") add("[\\p{L}0-9_]");
      else if (n === "W") add("[^\\p{L}0-9_]");
      else if (n === "s") add("[ \\t\\n\\r\\f\\v]");
      else if (n === "S") add("[^ \\t\\n\\r\\f\\v]");
      else if (n === "b") { out += "(?:(?<![\\p{L}0-9_])(?=[\\p{L}0-9_])|(?<=[\\p{L}0-9_])(?![\\p{L}0-9_]))"; atom = false; }
      else if (n === "B") { out += "(?!(?<![\\p{L}0-9_])(?=[\\p{L}0-9_])|(?<=[\\p{L}0-9_])(?![\\p{L}0-9_]))"; atom = false; }
      else if (n === "<") { out += "(?<![\\p{L}0-9_])(?=[\\p{L}0-9_])"; atom = false; }
      else if (n === ">") { out += "(?<=[\\p{L}0-9_])(?![\\p{L}0-9_])"; atom = false; }
      else if (n === "`") { out += "^"; atom = false; }
      else if (n === "'") { out += "$"; atom = false; }
      else if (escapes && (n === "n" || n === "t" || n === "r" || n === "f" || n === "v")) add("\\" + n);
      else add(lit(n));
    } else if (c === "[") {
      const [s, end] = bracket(p, i, { escapes });
      add(s); i = end;
    } else if (c === ".") add("[^]");
    else if (c === "*") { if (atom) repeat("*"); else add("\\*"); }
    else if (extended && (c === "+" || c === "?")) { if (atom) repeat(c); else add("\\" + c); }
    else if (extended && c === "{") {
      const end = atom ? interval(i + 1, "}") : null;
      if (end === null) add("\\{"); else i = end;
    } else if (extended && c === "(") open();
    else if (extended && c === ")") { if (depth) close(); else add("\\)"); }
    else if (extended && c === "|") alt();
    else if (c === "^" && (extended || out === "" || out.endsWith("(") || out.endsWith("|"))) { out += "^"; atom = false; }
    else if (c === "$" && (extended || i === p.length - 1 || p.startsWith("\\)", i + 1) || p.startsWith("\\|", i + 1))) { out += "$"; atom = false; }
    else add(lit(c));
  }
  if (depth) throw new Fail("Unmatched ( or \\(", 2);
  alts.push(out);
  return alts;
}

/**
 * A matcher that takes the leftmost match and, among the top-level alternatives, the longest,
 * as POSIX does.
 */
export class Pattern {
  /** `mode` is "u", or "v" for the patterns that lib/rust.js makes. */
  constructor(sources, flags = "", mode = "u") {
    const build = (s, f) => {
      try { return new RegExp(s, f + mode); } catch (e) { throw new Fail(`invalid pattern: ${e.message}`, 2); }
    };
    this.search = build(sources.length === 1 ? sources[0] : sources.map((s) => `(?:${s})`).join("|"), flags + "g");
    this.sticky = sources.length > 1 && !sources.some((s) => /\\[1-9]/.test(s)) ? sources.map((s) => build(s, flags + "y")) : null;
    this.single = sources.length > 1 ? sources.map((s) => build(s, flags + "g")) : null;
  }
  test(s) {
    if (this.single) return this.single.some((r) => ((r.lastIndex = 0), r.test(s)));
    this.search.lastIndex = 0;
    return this.search.test(s);
  }
  /** The match at or after `from`, or null. */
  exec(s, from = 0) {
    if (this.single) {
      let best = null;
      for (const r of this.single) {
        r.lastIndex = from;
        const m = r.exec(s);
        if (m && (!best || m.index < best.index || (m.index === best.index && m[0].length > best[0].length))) best = m;
      }
      return best;
    }
    this.search.lastIndex = from;
    return this.search.exec(s);
  }
  /** Every match, left to right. An empty match right after another match doesn't count. */
  *all(s) {
    let at = 0, lastEnd = -1;
    while (at <= s.length) {
      const m = this.exec(s, at);
      if (!m) return;
      const end = m.index + m[0].length;
      if (m[0] === "" && m.index === lastEnd) { at = m.index + (s.codePointAt(m.index) > 0xffff ? 2 : 1); continue; }
      yield m;
      lastEnd = end;
      at = m[0] === "" ? end + (s.codePointAt(end) > 0xffff ? 2 : 1) : end;
      if (m[0] === "") lastEnd = -1;
    }
  }
}
export const compile = (p, how = {}) => new Pattern(translate(p, how), how.flags ?? "");

/** A shell glob as a RegExp over a whole name. */
export function glob(p, { ignoreCase = false, path = false } = {}) {
  let out = "";
  const any = path ? "[^/]" : "[^]";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "*") {
      if (path && p[i + 1] === "*") { i++; if (p[i + 1] === "/") { i++; out += "(?:[^]*/)?"; } else out += "[^]*"; }
      else out += any + "*";
    } else if (c === "?") out += any;
    else if (c === "[") {
      try {
        const q = p[i + 1] === "!" ? "[^" + p.slice(i + 2) : p.slice(i);
        const [s, end] = bracket(q, 0, { escapes: false });
        out += s; i += end;
      } catch { out += "\\["; }
    } else if (c === "{" && path && p.indexOf("}", i) > 0) {
      const end = p.indexOf("}", i);
      out += "(?:" + p.slice(i + 1, end).split(",").map((x) => glob(x, { path }).source.slice(1, -1)).join("|") + ")";
      i = end;
    } else if (c === "\\" && i + 1 < p.length) out += lit(p[++i]);
    else out += lit(c);
  }
  return new RegExp(`^${out}$`, ignoreCase ? "iu" : "u");
}
