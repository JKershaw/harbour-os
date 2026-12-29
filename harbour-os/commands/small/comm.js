// Page: harbour-os/commands.md.
import { run, out, parse, lineBatches, problem, Fail, quote } from "../lib/cli.js";
run("comm", async (argv) => {
  const { o, args } = parse(argv, { short: "123iz", long: { "output-delimiter:": "sep", "nocheck-order": "nocheck", "check-order": "check", total: "total", "zero-terminated": "z" } });
  if (args.length < 2) throw new Fail(args.length ? `missing operand after ${quote(args[0])}` : "missing operand");
  if (args.length > 2) throw new Fail(`extra operand ${quote(args[2])}`);
  const delim = o.z ? 0 : 10, end = o.z ? "\0" : "\n", sep = o.sep ?? "\t";
  async function* singles(f) { for await (const batch of lineBatches(f, delim)) for (const l of batch) yield l.at(-1) === delim ? l.subarray(0, -1) : l; }
  const it = [singles(args[0]), singles(args[1])];
  const cur = [await it[0].next(), await it[1].next()];
  const last = [null, null], unsorted = [false, false], totals = [0, 0, 0];
  let unpaired = false;
  const cmp = (a, b) => (o.i ? Buffer.compare(Buffer.from(a.toString("latin1").toUpperCase(), "latin1"), Buffer.from(b.toString("latin1").toUpperCase(), "latin1")) : Buffer.compare(a, b));
  const emit = async (col, line) => {
    totals[col]++;
    if (o[col + 1]) return;
    let tabs = "";
    for (let c = 0; c < col; c++) if (!o[c + 1]) tabs += sep;
    out(tabs); out(line); await out(end);
  };
  const advance = async (i) => {
    last[i] = cur[i].value;
    cur[i] = await it[i].next();
    if (!cur[i].done && !unsorted[i] && cmp(last[i], cur[i].value) > 0 && !o.nocheck && (o.check || unpaired)) {
      unsorted[i] = true;
      problem(`file ${i + 1} is not in sorted order`);
      if (o.check) throw new Fail("", 1);
    }
  };
  while (!cur[0].done || !cur[1].done) {
    const c = cur[0].done ? 1 : cur[1].done ? -1 : cmp(cur[0].value, cur[1].value);
    if (c === 0) { await emit(2, cur[0].value); await advance(0); await advance(1); }
    else { const i = c < 0 ? 0 : 1; unpaired = true; await emit(i, cur[i].value); await advance(i); }
  }
  if (o.total) out(`${totals[0]}${sep}${totals[1]}${sep}${totals[2]}${sep}total${end}`);
  if (unsorted[0] || unsorted[1]) problem("input is not in sorted order");
});
