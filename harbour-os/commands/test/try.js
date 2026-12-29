// node test/try.js FILE...: runs the cases and prints the differences.
import { pathToFileURL } from "node:url";
import { compare } from "./compare.js";

const show = (s) => JSON.stringify(s.length > 300 ? s.slice(0, 300) + "…" : s);
let cases = [];
for (const f of process.argv.slice(2)) cases.push(...(await import(pathToFileURL(f))).default);
let n = 0, bad = 0;
const queue = [...cases];
await Promise.all(Array.from({ length: 8 }, async () => {
  while (queue.length) {
    const c = queue.shift();
    const r = await compare(...[].concat(c));
    n++;
    if (!r.differs.length) continue;
    bad++;
    console.log(`## ${r.line}  [${r.differs}]`);
    if (r.differs.includes("stdout")) console.log(`  real ${show(r.real.stdout)}\n  ours ${show(r.ours.stdout)}`);
    if (r.differs.includes("exit")) console.log(`  exit real ${r.real.code} ours ${r.ours.code}`);
    if (r.differs.includes("files")) { const a = r.real.files.split("\n"), b = r.ours.files.split("\n"); console.log("  files", show(a.filter((x) => !b.includes(x)).join("; ")), "vs", show(b.filter((x) => !a.includes(x)).join("; "))); }
    if (r.ours.stderr && (r.differs.includes("exit") || r.differs.includes("stdout"))) console.log(`  err ${show(r.ours.stderr)}`);
  }
}));
console.log(`${n} comparisons, ${bad} differ`);
