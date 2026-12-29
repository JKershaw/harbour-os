// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, err, parse, chunks, reason, Fail, quote } from "../lib/cli.js";

const amount = (t) => {
  const m = /^(\d+)([KMG]?)(B?)$/.exec(t);
  if (!m) throw new Fail(`invalid --ignore-initial value '${t}'`, 2);
  return Number(m[1]) * (m[2] ? (m[3] ? 1000 : 1024) ** ("KMG".indexOf(m[2]) + 1) : 1);
};
/** The bytes of a file from `skip` on. */
async function* from(file, skip) {
  for await (const c of chunks(file)) {
    if (skip >= c.length) { skip -= c.length; continue; }
    yield skip ? c.subarray(skip) : c;
    skip = 0;
  }
}
const shown = (b) => (b >= 128 ? "M-" : "") + ((b & 127) < 32 ? "^" + String.fromCharCode((b & 127) + 64) : (b & 127) === 127 ? "^?" : String.fromCharCode(b & 127));
run("cmp", async (argv) => {
  const { o, args } = parse(argv, { short: "slbn:i:", long: { silent: "s", quiet: "s", verbose: "l", "print-bytes": "b", "bytes:": "n", "ignore-initial:": "i" }, code: 2 });
  if (o.s && (o.l || o.b)) throw new Fail("options -l and -s are incompatible", 2);
  const [a, b = "-", sa, sb, extra] = args;
  if (a === undefined) throw new Fail("missing operand after 'cmp'", 2);
  if (extra !== undefined) throw new Fail(`extra operand ${quote(extra)}`, 2);
  const [first, second = first] = o.i === undefined ? ["0"] : o.i.split(":");
  const skips = [amount(sa ?? first), amount(sb ?? (o.i === undefined ? "0" : second))];
  const limit = o.n === undefined ? Infinity : amount(o.n);
  // -l says how wide its numbers are from the length of the files.
  let width = 1;
  if (o.l) {
    const sizes = [a, b].map((f, i) => { try { const s = fs.statSync(f); return s.isFile() ? Math.max(0, s.size - skips[i]) : Infinity; } catch { return Infinity; } });
    const most = Math.min(...sizes, limit);
    width = String(Number.isFinite(most) ? most : 1e18).length;
  }
  const its = [a, b].map((f, i) => from(f, skips[i])[Symbol.asyncIterator]());
  const held = [Buffer.alloc(0), Buffer.alloc(0)];
  const more = async (i) => {
    while (!held[i].length) {
      let step;
      try { step = await its[i].next(); } catch (e) { if (o.s) throw new Fail("", 2); throw new Fail(`${[a, b][i]}: ${reason(e)}`, 2); }
      if (step.done) return false;
      held[i] = step.value;
    }
    return true;
  };
  let at = 0, line = 1, last = 0, differ = 0;
  while (at < limit) {
    const has = [await more(0), await more(1)];
    if (!has[0] || !has[1]) {
      if (has[0] !== has[1]) {
        const short = [a, b][has[0] ? 1 : 0];
        if (!o.s) err(`cmp: EOF on ${short}${!at ? " which is empty" : ` after byte ${at}${o.l ? "" : last === 10 ? `, line ${line - 1}` : `, in line ${line}`}`}\n`);
        return 1;
      }
      break;
    }
    const n = Math.min(held[0].length, held[1].length, limit - at);
    for (let k = 0; k < n; k++) {
      const x = held[0][k], y = held[1][k];
      if (x !== y) {
        differ = 1;
        if (o.s) return 1;
        const nr = at + k + 1;
        if (o.l) await out(`${String(nr).padStart(width)} ${x.toString(8).padStart(3)}${o.b ? ` ${shown(x).padEnd(4)}` : ""} ${y.toString(8).padStart(3)}${o.b ? ` ${shown(y)}` : ""}\n`);
        else {
          const word = /^(C|POSIX)?$/.test(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || "") && !o.b ? "char" : "byte";
          await out(`${a} ${b} differ: ${word} ${nr}, line ${line}${o.b ? ` is ${x.toString(8).padStart(3)} ${shown(x)} ${y.toString(8).padStart(3)} ${shown(y)}` : ""}\n`);
          return 1;
        }
      }
      last = x;
      if (x === 10) line++;
    }
    at += n; held[0] = held[0].subarray(n); held[1] = held[1].subarray(n);
  }
  return differ;
}, { failure: 2 });
