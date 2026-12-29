// Page: harbour-os/commands.md. Like the original it works on bytes, not characters.
import { run, out, parse, chunks, Fail, quote } from "../lib/cli.js";
const CLASS = {
  alnum: /[0-9A-Za-z]/, alpha: /[A-Za-z]/, blank: /[\t ]/, cntrl: /[\x00-\x1f\x7f]/, digit: /[0-9]/, graph: /[!-~]/,
  lower: /[a-z]/, print: /[ -~]/, punct: /[!-\/:-@[-`{-~]/, space: /[\t-\r ]/, upper: /[A-Z]/, xdigit: /[0-9A-Fa-f]/,
};
function expand(spec, isSecond, wanted) {
  const s = Buffer.from(spec).toString("latin1");
  let i = 0;
  const one = () => {
    let c = s[i++];
    if (c === "\\" && i < s.length) {
      const m = /^[0-7]{1,3}/.exec(s.slice(i));
      if (m) { i += m[0].length; return parseInt(m[0], 8) & 255; }
      c = s[i++];
      c = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" }[c] ?? c;
    }
    return c.charCodeAt(0);
  };
  const set = [];
  let pad = null;
  while (i < s.length) {
    let m;
    if ((m = /^\[:([a-z]+):\]/.exec(s.slice(i)))) {
      if (!CLASS[m[1]]) throw new Fail(`invalid character class ${quote(m[1])}`);
      for (let b = 0; b < 256; b++) if (CLASS[m[1]].test(String.fromCharCode(b))) set.push(b);
      i += m[0].length;
    } else if ((m = /^\[=([^])=\]/.exec(s.slice(i)))) { set.push(m[1].charCodeAt(0)); i += m[0].length; }
    else if (isSecond && (m = /^\[(\\[0-7]{1,3}|\\[^]|[^])\*(\d*)\]/.exec(s.slice(i)))) {
      const save = i; i++; const c = one(); i = save + m[0].length;
      const n = m[2] ? parseInt(m[2], m[2][0] === "0" ? 8 : 10) : 0;
      if (n) for (let k = 0; k < n; k++) set.push(c); else pad = { at: set.length, c };
    } else {
      const lo = one();
      if (s[i] === "-" && i + 1 < s.length) {
        i++;
        const hi = one();
        if (hi < lo) throw new Fail(`range-endpoints of '${String.fromCharCode(lo)}-${String.fromCharCode(hi)}' are in reverse collating sequence order`);
        for (let b = lo; b <= hi; b++) set.push(b);
      } else set.push(lo);
    }
  }
  if (pad) set.splice(pad.at, 0, ...Array(Math.max(0, wanted - set.length)).fill(pad.c));
  return set;
}
run("tr", async (argv) => {
  const { o, args } = parse(argv, { short: "cCdst", long: { complement: "c", delete: "d", "squeeze-repeats": "s", "truncate-set1": "t" }, stopAtOperand: true });
  const complement = o.c || o.C;
  const two = o.d ? !!o.s : !o.s || args.length > 1;
  if (!args.length) throw new Fail("missing operand");
  if (two && args.length < 2) throw new Fail(`missing operand after ${quote(args[0])}\nTwo strings must be given when ${o.d ? "both deleting and squeezing repeats" : "translating"}.`);
  if (args.length > (two ? 2 : 1)) throw new Fail(`extra operand ${quote(args[two ? 2 : 1])}`);
  let first = expand(args[0], false, 0);
  if (complement) { const has = new Set(first); first = [...Array(256).keys()].filter((b) => !has.has(b)); }
  const second = args[1] === undefined ? null : expand(args[1], true, first.length);
  const table = Uint8Array.from({ length: 256 }, (_, i) => i);
  const remove = new Uint8Array(256), squeeze = new Uint8Array(256);
  if (o.d) for (const b of first) remove[b] = 1;
  else if (second) {
    if (o.t) first = first.slice(0, second.length);
    else if (!second.length && first.length) throw new Fail("when not truncating set1, string2 must be non-empty");
    first.forEach((b, i) => { table[b] = second[Math.min(i, second.length - 1)]; });
  }
  if (o.s) for (const b of second ?? first) squeeze[b] = 1;
  let last = -1;
  for await (const c of chunks("-")) {
    const res = Buffer.allocUnsafe(c.length);
    let n = 0;
    for (let i = 0; i < c.length; i++) {
      if (remove[c[i]]) continue;
      const b = table[c[i]];
      if (b === last && squeeze[b]) continue;
      res[n++] = last = b;
    }
    await out(res.subarray(0, n));
  }
});
