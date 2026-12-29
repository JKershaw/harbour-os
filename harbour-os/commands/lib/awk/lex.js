// Page: harbour-os/commands.md. awk's words.
import { Fail } from "../cli.js";

const KEYWORDS = new Set(["BEGIN", "END", "BEGINFILE", "ENDFILE", "if", "else", "while", "for", "do", "break", "continue", "next", "nextfile", "exit", "return", "delete", "function", "func", "in", "getline", "print", "printf"]);
const OPS = ["**=", "&&", "||", "==", "!=", "<=", ">=", "+=", "-=", "*=", "/=", "%=", "^=", "++", "--", ">>", "!~", "**", "|&", "{", "}", "(", ")", "[", "]", ";", ",", "+", "-", "*", "/", "%", "^", "!", ">", "<", "|", "?", ":", "~", "$", "="];
export const ESCAPES = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", a: "\x07", v: "\v", "\\": "\\", '"': '"', "/": "/" };

export function unquote(s) {
  return s.replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|[^])/g, (all, e) => {
    if (e[0] === "x" && e.length > 1) return String.fromCharCode(parseInt(e.slice(1), 16));
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    return ESCAPES[e] ?? all;
  });
}

export function lex(src) {
  const tokens = [];
  let i = 0, line = 1;
  const push = (type, value, start) => tokens.push({ type, value, line, spaced: start > 0 && /\s/.test(src[start - 1]) });
  const bad = (m) => new Fail(`line ${line}: ${m}`, 2);
  // A "/" starts a pattern where a value is wanted, and divides after one.
  const afterValue = () => {
    const t = tokens.at(-1);
    return !!t && (["number", "string", "name"].includes(t.type) || [")", "]", "$", "++", "--"].includes(t.value) && t.type === "op");
  };
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\r") { i++; continue; }
    if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "\\" && src[i + 1] === "\n") { i += 2; line++; continue; }
    if (c === "\n") { push("newline", "\n", i); line++; i++; continue; }
    const start = i;
    if (c === '"') {
      let s = "";
      for (i++; src[i] !== '"'; i++) {
        if (i >= src.length || src[i] === "\n") throw bad("unterminated string");
        if (src[i] === "\\") s += src[i++];
        s += src[i];
      }
      i++;
      push("string", unquote(s), start);
      continue;
    }
    if (c === "/" && !afterValue()) {
      let s = "", inClass = false;
      for (i++; src[i] !== "/" || inClass; i++) {
        if (i >= src.length || src[i] === "\n") throw bad("unterminated regular expression");
        if (src[i] === "\\") { if (src[i + 1] !== "/") s += "\\"; i++; }
        else if (src[i] === "[" && !inClass) { inClass = true; if (src[i + 1] === "]") s += src[i++]; }
        else if (src[i] === "]") inClass = false;
        s += src[i];
      }
      i++;
      push("regex", s, start);
      continue;
    }
    const num = /^(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/.exec(src.slice(i, i + 400));
    if (num) { i += num[0].length; push("number", Number(num[0]), start); continue; }
    const word = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 200));
    if (word) {
      i += word[0].length;
      const w = word[0];
      if (KEYWORDS.has(w)) push("op", w === "func" ? "function" : w, start);
      else if (src[i] === "(") push("call", w, start);
      else push("name", w, start);
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw bad(`unexpected character '${c}'`);
    i += op.length;
    push("op", op === "**" ? "^" : op === "**=" ? "^=" : op, start);
  }
  push("newline", "\n", i);
  push("eof", null, i);
  return tokens;
}
