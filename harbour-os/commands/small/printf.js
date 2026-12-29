// Page: harbour-os/commands.md.
import { run, out, problem, Fail, quote } from "../lib/cli.js";
import { convert, unescape, SPEC } from "../lib/format.js";
run("printf", async (argv) => {
  if (argv[0] === "--") argv = argv.slice(1);
  if (argv[0] === "-v") throw new Fail("-v is the shell's own, and this printf can't set variables", 2);
  if (!argv.length) throw new Fail("missing operand");
  const [format, ...args] = argv;
  let used = 0, stop = false;
  const next = () => (used < args.length ? args[used++] : undefined);
  const number = (a, whole) => {
    if (a === undefined) return whole ? 0n : 0;
    if (a[0] === "'" || a[0] === '"') { const c = a.codePointAt(1) ?? 0; return whole ? BigInt(c) : c; }
    const t = a.replace(/^\s+/, "");
    const m = whole ? /^([+-]?)(0[xX][0-9a-fA-F]+|0[0-7]+|\d+)/.exec(t)
      : /^([+-]?)(0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|inf(?:inity)?|nan)/i.exec(t);
    if (!m || m[0] !== t) problem(`${quote(a)}: ${m ? "value not completely converted" : "expected a numeric value"}`);
    if (!m) return whole ? 0n : 0;
    let body = m[2];
    if (whole) {
      if (/^0[0-7]+$/.test(body)) body = "0o" + body.slice(1);
      const n = BigInt(body);
      return m[1] === "-" ? -n : n;
    }
    const n = /^inf/i.test(body) ? Infinity : Number(body);
    return m[1] === "-" ? -n : n;
  };
  const whole = Buffer.from(format, "utf8").toString("latin1");
  const literal = (s) => { if (s) out(unescape(Buffer.from(s, "latin1").toString("utf8"))[0]); };
  do {
    const before = used;
    let from = 0;
    for (let at = whole.indexOf("%"); at >= 0 && !stop; at = whole.indexOf("%", from)) {
      literal(whole.slice(from, at));
      SPEC.lastIndex = at;
      const m = SPEC.exec(whole);
      if (!m) throw new Fail(`${whole.slice(at, at + 2)}: invalid conversion specification`);
      from = SPEC.lastIndex;
      const [, flags, w, p, type] = m;
      if (type === "%") { out("%"); continue; }
      const width = w === "*" ? Number(number(next(), true)) : Number(w);
      const precision = p === undefined ? undefined : p === "*" ? Number(number(next(), true)) : Number(p);
      const a = next();
      if (type === "b") {
        const [b, stopped] = unescape(a ?? "", "b");
        out(Buffer.from(convert(flags, width, precision, "s", b.toString("latin1")), "latin1"));
        stop = stopped;
      } else if (type === "q") {
        const s = a ?? "";
        out(/^[\w%+,./:=@^-]+$/.test(s) ? s : s === "" ? "''" : s.includes("'") && !/[\x00-\x1f"$`\\!]/.test(s) ? `"${s}"` : /[\x00-\x1f\x7f]/.test(s) ? "$'" + s.replace(/[\\']/g, "\\$&").replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/[\x00-\x1f\x7f]/g, (c) => "\\" + c.charCodeAt(0).toString(8).padStart(3, "0")) + "'" : "'" + s.replaceAll("'", "'\\''") + "'");
      } else if (type === "s" || type === "c") {
        // Widths count bytes, as C does.
        const bytes = Buffer.from(a ?? "", "utf8").toString("latin1");
        out(Buffer.from(convert(flags, width, precision, type, bytes), "latin1"));
      } else out(convert(flags, width, precision, type, number(a, "diouxX".includes(type))));
    }
    if (!stop) literal(whole.slice(from));
    if (used === before) break;
  } while (used < args.length && !stop);
});
