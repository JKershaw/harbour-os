// Page: harbour-os/commands.md. The patterns of ripgrep, which are Rust's, as JavaScript ones (with the flag `v`).
import { Fail } from "./cli.js";

const WORD = "\\p{Alphabetic}\\p{M}\\p{Nd}\\p{Pc}\\p{Join_Control}";
const PERL = { d: "\\p{Nd}", w: WORD, s: "\\p{White_Space}" };
const POSIX = {
  alnum: "0-9A-Za-z", alpha: "A-Za-z", ascii: "\\x00-\\x7f", blank: "\\t ", cntrl: "\\x00-\\x1f\\x7f", digit: "0-9", graph: "!-~",
  lower: "a-z", print: " -~", punct: "\\!-\\/\\:-\\@\\[-\\`\\{-\\~", space: "\\t\\n\\v\\f\\r ", upper: "A-Z", word: "0-9A-Za-z_", xdigit: "0-9A-Fa-f",
};
const EDGE = {
  b: `(?:(?<![${WORD}])(?=[${WORD}])|(?<=[${WORD}])(?![${WORD}]))`, B: `(?:(?<![${WORD}])(?![${WORD}])|(?<=[${WORD}])(?=[${WORD}]))`,
  "<": `(?<![${WORD}])(?=[${WORD}])`, ">": `(?<=[${WORD}])(?![${WORD}])`, A: "(?<![^])", z: "(?![^])",
};
EDGE["b{start}"] = EDGE["<"];
EDGE["b{end}"] = EDGE[">"];
export const START = "(?<![^\\n])", END = "(?![^\\n])";
export const escape = (s) => s.replace(/[\^$\\.*+?()[\]{}|\/]/g, "\\$&");
const literal = (c) => (/[\^$\\.*+?()[\]{}|\/]/.test(c) ? "\\" + c : c);
const inSet = (c) => (/[\^$\\.*+?()[\]{}|\/&\-!#%,:;<=>@`~]/.test(c) ? "\\" + c : c);
export const wholeWord = (s) => `(?<![${WORD}])(?:${s})(?![${WORD}])`;

const bad = (why) => new Fail(`regex parse error: ${why}`, 2);
const valid = (s) => { try { new RegExp(s, "v"); return true; } catch { return false; } };

/** What follows a backslash that stands for one character: [the character, the next place], or null. */
function character(p, i) {
  const c = p[i];
  const simple = { n: "\n", t: "\t", r: "\r", f: "\f", v: "\v", a: "\x07" }[c];
  if (simple) return [simple, i + 1];
  if ("xuU".includes(c)) {
    const m = /^(?:\{([0-9a-fA-F]+)\}|([0-9a-fA-F]+))/.exec(p.slice(i + 1, i + 1 + (p[i + 1] === "{" ? 12 : { x: 2, u: 4, U: 8 }[c])));
    if (!m || parseInt(m[1] ?? m[2], 16) > 0x10ffff) throw bad("invalid hexadecimal digit");
    return [String.fromCodePoint(parseInt(m[1] ?? m[2], 16)), i + 1 + m[0].length];
  }
  if (c !== undefined && !/[\p{L}\p{N}]/u.test(c)) { const all = String.fromCodePoint(p.codePointAt(i)); return [all, i + all.length]; }
  return null;
}
/** `\d`, `\w`, `\s`, `\p{...}` and their opposites, as something that may stand inside [ ]. */
function several(p, i) {
  const c = p[i];
  if (PERL[c]) return [PERL[c], i + 1];
  if (PERL[c?.toLowerCase()]) return [`[^${PERL[c.toLowerCase()]}]`, i + 1];
  if (c !== "p" && c !== "P") return null;
  const m = /^(?:\{(\^?)([^}]*)\}|(\p{L}))/u.exec(p.slice(i + 1));
  if (!m) throw bad("invalid Unicode character class");
  const name = m[3] ?? m[2].trim().replace(":", "=");
  const big = name.replace(/(^|_)([a-z])/g, (all, a, b) => a + b.toUpperCase());
  const found = [name, big, `Script=${name}`, `Script=${big}`].find((n) => valid(`\\p{${n}}`));
  if (!found) throw bad("Unicode property not found");
  return [`\\${(c === "P") !== (m[1] === "^") ? "P" : "p"}{${found}}`, i + 1 + m[0].length];
}

/** What stands in [ ], from the place of its first bracket. */
function set(p, i, perl) {
  let j = i + 1, not = false;
  if (p[j] === "^") { not = true; j++; }
  const sides = [];
  let side = "", op = "";
  const one = () => {
    if (p[j] !== "\\") { const c = String.fromCodePoint(p.codePointAt(j)); j += c.length; return { c }; }
    const many = several(p, j + 1);
    if (many) { j = many[1]; return { s: many[0] }; }
    const found = character(p, j + 1);
    if (!found) throw bad("unrecognized escape sequence");
    j = found[1];
    return { c: found[0] };
  };
  for (let first = true; ; first = false) {
    if (j >= p.length) throw bad("unclosed character class");
    if (p[j] === "]" && !first) break;
    const posix = /^\[:(\^?)(\w+):\]/.exec(p.slice(j, j + 14));
    if (posix && POSIX[posix[2]]) { side += posix[1] ? `[^${POSIX[posix[2]]}]` : POSIX[posix[2]]; j += posix[0].length; continue; }
    if (p[j] === "[" && !perl) { const [s, end] = set(p, j, perl); side += s; j = end + 1; continue; }
    if (!perl && (p.startsWith("&&", j) || (p.startsWith("--", j) && !first))) {
      if (op && op !== p.slice(j, j + 2)) throw bad("&& and -- in one class are not supported by Harbour's rg");
      op = p.slice(j, j + 2); sides.push(side); side = ""; j += 2; continue;
    }
    if (!perl && p.startsWith("~~", j)) throw bad("~~ in a class is not supported by Harbour's rg");
    const a = one();
    if (a.s) { side += a.s; continue; }
    if (p[j] === "-" && p[j + 1] !== "]" && p[j + 1] !== "-" && j + 1 < p.length) {
      j++;
      const b = one();
      if (b.s || b.c.codePointAt(0) < a.c.codePointAt(0)) throw bad("invalid character class range");
      side += `${inSet(a.c)}-${inSet(b.c)}`;
    } else side += inSet(a.c);
  }
  sides.push(side);
  const body = op ? sides.map((s) => `[${s}]`).join(op) : side;
  return [`[${not ? "^" : ""}${body}]`, j];
}

/**
 * @param {string} p
 * @param {{ dotall?: boolean, lines?: boolean, perl?: boolean }} how `lines`: the text is one line, so no part of the
 *   pattern may ask for its end. `perl`: with -P, which knows more
 * @returns {{ source: string, ignoreCase: boolean, over: boolean }} `over`: a match may reach the end of a line
 */
export function rust(p, { dotall = false, lines = true, perl = false } = {}) {
  let out = "", i = 0, ignoreCase = false, dot = dotall, many = true;
  const groups = [];
  // Whether a match can go over the end of a line, or look at it.
  let over = false;
  const asked = (one) => { over ||= new RegExp(one, "v").test("\n"); return one; };
  const flags = (text) => {
    let on = true;
    for (const f of text) {
      if (f === "-") on = false;
      else if (f === "s") dot = on;
      else if (f === "m") many = on;
      else if (f !== "u" || !on) throw bad(`the flag ${f} here is not supported by Harbour's rg`);
    }
  };
  const newline = () => { if (lines && !perl) throw new Fail("the literal \"\\n\" is not allowed in a regex\n\nConsider enabling multiline mode with the --multiline flag (or -U for short).\nWhen multiline mode is enabled, new line characters can be matched.", 2); };
  while (i < p.length) {
    const c = p[i];
    if (c === "\\") {
      const edge = /^(?:b\{(?:start|end)\}|[bBAz<>])/.exec(p.slice(i + 1, i + 10))?.[0];
      if (edge && !(perl && "<>".includes(edge))) { out += EDGE[edge]; i += 1 + edge.length; continue; }
      const group = several(p, i + 1);
      if (group) { out += asked(/^\\[pP]\{[^}]*\}$|^\[/.test(group[0]) ? group[0] : `[${group[0]}]`); i = group[1]; continue; }
      const found = character(p, i + 1);
      if (found) { if (found[0] === "\n") { newline(); over = true; } out += literal(found[0]); i = found[1]; continue; }
      const n = p[i + 1];
      if (n === undefined) throw bad("incomplete escape sequence, reached end of pattern prematurely");
      if (/[1-9]/.test(n)) { if (!perl) throw bad("backreferences are not supported"); out += "\\" + n; i += 2; continue; }
      if (perl && n === "h") { out += "[\\t \\u00a0]"; i += 2; continue; }
      throw bad("unrecognized escape sequence");
    }
    if (c === "[") { const [s, end] = set(p, i, perl); try { asked(s); } catch { throw bad("this class is not supported by Harbour's rg"); } out += s; i = end + 1; continue; }
    if (c === "(") {
      groups.push([dot, many]);
      if (p[i + 1] !== "?") { out += "("; i++; continue; }
      const rest = p.slice(i);
      const look = /^\(\?<?[=!]/.exec(rest);
      if (look) { if (!perl) throw bad("look-around, including look-ahead and look-behind, is not supported"); out += look[0]; i += look[0].length; continue; }
      const named = /^\(\?P?<(\w+)>/.exec(rest);
      if (named) { out += `(?<${named[1]}>`; i += named[0].length; continue; }
      const set_ = /^\(\?([a-zA-Z-]*)([:)])/.exec(rest);
      if (!set_) throw bad("this kind of group is not supported by Harbour's rg");
      i += set_[0].length;
      let letters = set_[1], open = "(?:";
      if (set_[2] === ")") {
        groups.pop();
        if (letters.includes("i")) {
          if (out || letters.includes("-")) throw bad("(?i) is only supported at the start by Harbour's rg");
          ignoreCase = true; letters = letters.replace("i", "");
        }
        flags(letters);
        continue;
      }
      // JavaScript has this one itself, where it is new enough, and says so where it isn't.
      const at = letters.indexOf("i");
      if (at >= 0) { open = letters.lastIndexOf("-", at) >= 0 ? "(?-i:" : "(?i:"; letters = letters.replace("i", ""); }
      flags(letters);
      out += open;
      continue;
    }
    if (c === ")") { if (!groups.length) throw bad("unopened group"); [dot, many] = groups.pop(); out += ")"; }
    else if (c === ".") { out += dot ? "[^]" : "[^\\n]"; over ||= dot; }
    else if (c === "^") { out += many ? START : EDGE.A; over = true; }
    else if (c === "$") { out += many ? END : EDGE.z; over = true; }
    else if (c === "{") {
      const m = /^\{\s*(\d+)\s*(?:(,)\s*(\d*)\s*)?\}/.exec(p.slice(i));
      if (perl && !m) { out += "\\{"; i++; continue; }
      if (!m || !out) throw bad(!out ? "repetition operator missing expression" : p.indexOf("}", i) < 0 ? "unclosed counted repetition" : "repetition quantifier expects a valid decimal");
      out += `{${m[1]}${m[2] ?? ""}${m[3] ?? ""}}`; i += m[0].length; continue;
    } else if (c === "}" || c === "]" || c === "/") out += "\\" + c;
    else { if (c === "\n") { newline(); over = true; } out += c; }
    i++;
  }
  if (groups.length) throw bad("unclosed group");
  return { source: out, ignoreCase, over };
}
