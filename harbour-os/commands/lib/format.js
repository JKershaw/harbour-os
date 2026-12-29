// Page: harbour-os/commands.md. printf formatting and backslash escapes, for printf, echo, awk, find, stat.
const SIMPLE = { a: "\x07", b: "\b", e: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\" };
const utf = (code) => Buffer.from(String.fromCodePoint(code), "utf8").toString("latin1");

/**
 * Backslash escapes to bytes. `mode` is "printf" (\NNN is octal), "echo" (\0NNN, and \c stops)
 * or "b" (printf %b: both). Returns [Buffer, stopped].
 */
export function unescape(s, mode = "printf") {
  const src = Buffer.from(s, "utf8").toString("latin1");
  let out = "";
  for (let i = 0; i < src.length; i++) {
    if (src[i] !== "\\" || i + 1 >= src.length) { out += src[i]; continue; }
    const c = src[++i];
    const rest = src.slice(i);
    let m;
    if (c in SIMPLE) out += SIMPLE[c];
    else if (c === "c" && mode !== "printf") return [Buffer.from(out, "latin1"), true];
    else if ((m = /^x([0-9a-fA-F]{1,2})/.exec(rest))) { out += String.fromCharCode(parseInt(m[1], 16)); i += m[1].length; }
    else if ((m = /^u([0-9a-fA-F]{1,4})/.exec(rest) || /^U([0-9a-fA-F]{1,8})/.exec(rest))) { out += utf(parseInt(m[1], 16)); i += m[1].length; }
    else if (mode !== "printf" && c === "0") { m = /^0([0-7]{0,3})/.exec(rest); out += String.fromCharCode(parseInt(m[1] || "0", 8) & 255); i += m[1].length; }
    else if (mode !== "echo" && (m = /^[0-7]{1,3}/.exec(rest))) { out += String.fromCharCode(parseInt(m[0], 8) & 255); i += m[0].length - 1; }
    else if (mode !== "echo" && (c === '"' || c === "'")) out += c;
    else out += "\\" + c;
  }
  return [Buffer.from(out, "latin1"), false];
}

/** One conversion: flags, width, precision and letter, applied to a value already of the right type. */
export function convert(flags, width, precision, type, value) {
  let left = flags.includes("-");
  if (width < 0) { left = true; width = -width; }
  if (precision !== undefined && precision < 0) precision = undefined;
  let body, sign = "", prefix = "", numeric = true;
  if (type === "s" || type === "c") {
    numeric = false;
    body = String(value);
    if (type === "c") body = body === "" ? "" : String.fromCodePoint(body.codePointAt(0));
    else if (precision !== undefined) body = body.slice(0, precision);
  } else if ("diouxX".includes(type)) {
    let n = typeof value === "bigint" ? value : BigInt(Math.trunc(Number.isFinite(value) ? value : 0));
    if (n < 0n && !"di".includes(type)) n += 1n << 64n;
    if (n < 0n) { sign = "-"; n = -n; }
    else if ("di".includes(type)) sign = flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
    body = n.toString(type === "o" ? 8 : "xX".includes(type) ? 16 : 10);
    if (type === "X") body = body.toUpperCase();
    if (precision !== undefined) body = precision === 0 && n === 0n ? "" : body.padStart(precision, "0");
    if (flags.includes("#") && n !== 0n) {
      if (type === "o" && body[0] !== "0") body = "0" + body;
      if (type === "x") prefix = "0x";
      if (type === "X") prefix = "0X";
    }
  } else {
    let n = Number(value);
    sign = n < 0 || Object.is(n, -0) ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
    n = Math.abs(n);
    if (!Number.isFinite(n)) { body = Number.isNaN(n) ? "nan" : "inf"; numeric = false; }
    else {
      const t = type.toLowerCase(), p = precision ?? 6;
      if (t === "f") body = fixed(n, p);
      else if (t === "e") body = exponent(n, p);
      else {
        const P = p || 1;
        const x = n === 0 ? 0 : Number(n.toExponential(Math.min(P - 1, 100)).split("e")[1]);
        body = x < -4 || x >= P ? exponent(n, P - 1) : fixed(n, P - 1 - x);
        if (!flags.includes("#")) body = body.replace(/\.?0+(?=e|$)/, (z) => (body.includes(".") ? "" : z));
      }
      if (flags.includes("#") && !body.includes(".")) body = body.replace(/(?=e|$)/, ".");
    }
    if (type !== type.toLowerCase()) body = body.toUpperCase();
  }
  let len = (sign + prefix).length + [...body].length;
  if (len >= width) return sign + prefix + body;
  const fill = width - len;
  if (left) return sign + prefix + body + " ".repeat(fill);
  if (flags.includes("0") && numeric && !(precision !== undefined && "diouxX".includes(type))) return sign + prefix + "0".repeat(fill) + body;
  return " ".repeat(fill) + sign + prefix + body;
}
// C rounds the exact binary value, halves to even. toFixed rounds halves up, so fix exact ties.
function fixed(n, p) {
  p = Math.min(p, 100);
  if (n >= 1e21) return BigInt(n).toString() + (p ? "." + "0".repeat(p) : "");
  let s = n.toFixed(p);
  if (p < 100) {
    const exact = n.toFixed(100), dot = exact.indexOf(".");
    const tail = exact.slice(dot + 1 + p);
    if (/^50*$/.test(tail)) {
      const down = exact.slice(0, p ? dot + 1 + p : dot);
      if (Number(down[down.length - 1]) % 2 === 0) s = down;
    }
  }
  return s;
}
function exponent(n, p) {
  p = Math.min(p, 99);
  let s = n.toExponential(p);
  const exact = n.toExponential(100);
  const at = exact.indexOf(".") + 1 + p, e = exact.indexOf("e");
  if (/^50*$/.test(exact.slice(at, e))) {
    const down = exact.slice(0, p ? at : at - 1);
    if (Number(down[down.length - 1]) % 2 === 0) s = down + exact.slice(e);
  }
  return s.replace(/e([+-])(\d)$/, "e$10$2");
}

export const SPEC = /%([-+ #0']*)(\*|\d*)(?:\.(\*|\d*))?(?:hh|h|ll|l|L|q|j|z|t)?([diouxXeEfFgGcsbq%])/y;
