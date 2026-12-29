// Page: harbour-os/commands.md.
import fs from "node:fs";
import { randomInt } from "node:crypto";
import { run, out, outForEver, parse, readAll, indexOf, Fail, quote } from "../lib/cli.js";
run("shuf", async (argv) => {
  const { o, args } = parse(argv, { short: "ei:n:o:rz", long: { echo: "e", "input-range:": "i", "head-count:": "n", "output:": "o", repeat: "r", "zero-terminated": "z" } });
  const end = Buffer.from(o.z ? "\0" : "\n");
  let count, item;
  if (o.i !== undefined) {
    if (o.e) throw new Fail("cannot combine -e and -i options");
    if (args.length) throw new Fail(`extra operand ${quote(args[0])}`);
    const m = /^(\d+)-(\d+)$/.exec(o.i);
    if (!m || Number(m[2]) + 1 < Number(m[1]) || !Number.isSafeInteger(Number(m[2]))) throw new Fail(`invalid input range: ${quote(o.i)}`);
    const low = Number(m[1]);
    count = Number(m[2]) - low + 1;
    item = (i) => Buffer.from(String(low + i) + end);
  } else {
    let lines = [];
    if (o.e) lines = args.map((a) => Buffer.concat([Buffer.from(a), end]));
    else {
      if (args.length > 1) throw new Fail(`extra operand ${quote(args[1])}`);
      const all = await readAll(args[0] ?? "-");
      for (let from = 0, at; from < all.length; from = at + 1) {
        at = indexOf(all, end[0], from);
        if (at < 0) { lines.push(Buffer.concat([all.subarray(from), end])); break; }
        lines.push(all.subarray(from, at + 1));
      }
    }
    count = lines.length; item = (i) => lines[i];
  }
  let most = o.n === undefined ? Infinity : /^\d+$/.test(o.n) ? Number(o.n) : -1;
  if (most < 0) throw new Fail(`invalid line count: ${quote(o.n)}`);
  const any = (n) => (n < 2 ** 47 ? randomInt(n) : Math.floor(Math.random() * n));
  const file = o.o === undefined ? null : [];
  const put = (b) => (file ? void file.push(b) : out(b));
  if (o.r) {
    if (!count && most) throw new Fail("no lines to repeat");
    for (let i = 0; i < most;) {
      const block = [];
      for (let k = 0; k < 1024 && i < most; k++, i++) block.push(item(any(count)));
      if (file) file.push(...block); else await outForEver(Buffer.concat(block));
    }
  } else {
    // Only the places that have been swapped are kept, so a great range costs nothing.
    const moved = new Map(), at = (i) => moved.get(i) ?? i;
    most = Math.min(most, count);
    for (let i = 0; i < most; i++) {
      const j = i + any(count - i), chosen = at(j);
      moved.set(j, at(i));
      await put(item(chosen));
    }
  }
  if (file) fs.writeFileSync(o.o, Buffer.concat(file));
  return 0;
});
